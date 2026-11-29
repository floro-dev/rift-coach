// Kampf-Simulation als Zeitachse: Fähigkeiten, Auto-Attacks, Item-Effekte, Runen, Brände und verzögerte Treffer laufen in
// zeitlicher Reihenfolge ab. Rein und ohne Netzwerk, damit testbar.
//
// Szenario:
//   rotations     wie oft der Champion seine bereiten Fähigkeiten nacheinander wirkt (1 = ein voller Combo)
//   breakSeconds  Pause zwischen zwei Rotationen (Poke- und Reset-Kämpfe) zusätzlich zur Wartezeit auf die Hauptfähigkeit
//   targets       Liste von Zielen { hp, mr, armor?, bonusHp? } (alle in Reichweite, wie in klassischen Theorycraft-Tests)
//   ult           R im ersten Combo mitwirken
//   only          nur diese Fähigkeit (für "eine Schadensinstanz")
//   runes         { keystone, secondary: [ids], shards (Anzahl Adaptive Force), data (aus runes.parseRunes), souls, cometDistance }
// Annahmen: jede Fähigkeit trifft, keine Gegenwehr; Auto-Attacks nur, wo das Combo-Skript sie nennt.
//
// Combo-Schritte (combos.js) können zusätzlich angeben:
//   slot: 'auto'      Auto-Attack (100 % AD physisch, löst On-Hit-Effekte wie Spellblade aus); ratio = Anteil der AD
//   spell             Formel aus einer Zusatz-Fähigkeit des Kits (kit.extra, z. B. Akalis Passiv-Ring)
//   from              Formel und Rang einer anderen Taste, Abklingzeit der eigenen (Zeds Schatten werfen Q)
//   hits / hitsFrom   mehrere Treffer (fest oder aus einem Datenwert, z. B. Xerath "NumberOfShots")
//   ramp              Formel, die pro weiterem Treffer dazukommt (Xerath R)
//   ticks / tickGap   Schaden über Zeit; perTick: true = die Formel ist schon der Schaden pro Tick
//   execute           { perMissing, max }: mehr Schaden gegen verletzte Ziele (Veigar R)
//   pctMaxHp          { base, ratio, duration }: % max. Leben pro Sekunde (Malzahar R-Fläche)
//   belowHp           nur gegen Ziele unter diesem Anteil Leben (Zeds Passiv)
//   mark              { amp, duration }: Markierung, platzt nach der Dauer mit der Formel + amp × Schaden in der Zeit (Zed R)
//   soloCalc          Formel, wenn nur ein Ziel im Kampf ist (Kha'Zix Q gegen isolierte Ziele)
//   perExtraTarget    Formel, die pro weiterem getroffenen Champion dazukommt (Diana R)
//   pctMaxHpCalc      Formel liefert einen Anteil der max. Leben des Ziels; flatFrom = Datenwert, der fest dazukommt (Evelynn E)
//   belowCalc         { threshold, calc }: andere Formel gegen Ziele unter der Schwelle (Evelynn R)
//   mrShredPct        { pct, duration }: senkt die Magieresistenz des Ziels prozentual (Evelynn W); noDamage: nur der Effekt
//   damageType        'physical', 'true' oder 'magic' (Standard)
//   sameCast          gehört zur vorigen Wirkung derselben Taste (keine eigene Abklingzeit)
const { spellValue } = require('./calc');
const { casterStats, championBase, cooldownWithHaste, effectiveMr, effectiveArmor, mrMultiplier } = require('./stats');
const { modelFor } = require('./items');
const { runeModel, RUNE } = require('./runes');
const { ranksAt } = require('./combos');

const EPS = 1e-9;
const AD_PER_FORCE = 0.6; // 1 Adaptive Force = 0,6 AD oder 1 AP

function simulate({ kit, combo, level = 11, priority, items = [], bonusAp = 0, targets, rotations = 1, breakSeconds = 0, ult = true, only = null, until = null, runes = null }) {
  const ranks = ranksAt(level, priority || combo.priority);
  const adChamp = combo.profile === 'ad'; // adaptive Werte werden AD statt AP
  const force = runes?.shards && runes.data?.[RUNE.ADAPTIVE] ? runes.shards * runes.data[RUNE.ADAPTIVE].force : 0;
  const base = casterStats(items, {
    bonusAp: bonusAp + (adChamp ? 0 : force),
    bonusAd: adChamp ? force * AD_PER_FORCE : 0,
    baseAd: championBase(kit, level).ad,
  });
  const models = items.map(modelFor);
  for (const id of [runes?.keystone, ...(runes?.secondary || [])].filter(Boolean)) {
    const d = runes.data?.[id];
    const m = d && runeModel(id, d, { level, souls: runes.souls, cometDistance: runes.cometDistance });
    if (m) models.push(m);
  }
  const ultHaste = models.reduce((s, m) => s + (m.ultimateHaste || 0), 0);

  // immortal: Trainingspuppe – zählt Schaden, verliert aber kein Leben (Effekte nach % Leben sehen volles Leben)
  // current: Leben zu Beginn (Standard: voll), z. B. für Exekutionen gegen verletzte Ziele
  const tgts = targets.map((t, i) => ({
    index: i, maxHp: t.hp, hp: t.current ?? t.hp, mr: t.mr, armor: t.armor ?? 0, bonusHp: t.bonusHp ?? 0,
    immortal: Boolean(t.immortal), alive: true, deathTime: null, taken: 0,
  }));
  const queue = []; // { t, seq, fn }
  let seq = 0;
  const states = new Map();
  const bySource = {};
  let now = 0;
  let combatStart = null;
  const sum = (fn) => models.reduce((s, m) => s + (fn(m) || 0), 0);

  const ctx = {
    get t() { return now; },
    level,
    ranged: Boolean(combo.ranged), // Fernkämpfer: manche Item-Effekte schwächer
    targets: tgts,
    alive: () => tgts.filter((x) => x.alive),
    at(t, fn) { queue.push({ t, seq: seq++, fn }); },
    state(id, target = null) {
      const key = target ? `${id}:${target.index}` : String(id);
      if (!states.has(key)) states.set(key, {});
      return states.get(key);
    },
    combatSeconds: () => (combatStart == null ? 0 : now - combatStart),
    ap() {
      const mult = models.reduce((m, x) => m * (x.apMultiplier ? x.apMultiplier(ctx) : 1), 1);
      return base.ap * mult;
    },
    baseAd: () => base.baseAd,
    bonusAd: () => base.bonusAd + sum((m) => m.bonusAd?.(ctx)),
    ad: () => base.baseAd + ctx.bonusAd(),
    lethality: () => base.lethality + sum((m) => m.bonusLethality?.(ctx)),
    // adaptiver Schaden (Runen): physisch bei mehr Bonus-AD als AP
    adaptive: () => (ctx.bonusAd() > ctx.ap() ? 'physical' : 'magic'),
    // Werte für Riots Formeln, mit dem Ziel für "% max. Leben des Ziels"
    stats(target = null) {
      return {
        ap: ctx.ap(), ad: ctx.ad(), base_ad: base.baseAd, bonus_ad: ctx.bonusAd(), lethality: ctx.lethality(),
        target: target ? { maxHp: target.maxHp, hp: target.hp, bonus_maxHp: target.bonusHp } : {},
      };
    },
    // kind: 'ability' | 'auto' | 'item' (für Verstärker, die nur auf Fähigkeiten wirken)
    damage(target, raw, type, source, kind = 'item') {
      if (!target.alive || raw <= 0) return 0;
      if (combatStart == null) combatStart = now;
      const meta = { type, kind };
      // Verstärker (Shadowflame-Krit, Liandry's, Riftmaker, First Strike, Duskblade) getrennt ausweisen
      const amps = models.map((x) => [x, x.damageAmp ? x.damageAmp(ctx, target, meta) : 1]).filter(([, a]) => a !== 1);
      const amp = amps.reduce((m, [, a]) => m * a, 1);
      let mult = 1;
      if (type === 'magic') {
        const shred = sum((x) => x.mrShred?.(ctx, target));
        const pctShred = (target.mrShredUntil ?? -1) > now ? target.mrShredPct : 0;
        mult = mrMultiplier(effectiveMr((target.mr - shred) * (1 - pctShred), base));
      } else if (type === 'physical') {
        const shredPct = Math.min(1, sum((x) => x.armorShredPct?.(ctx, target)));
        mult = mrMultiplier(effectiveArmor(target.armor * (1 - shredPct), { lethality: ctx.lethality(), armorPenPct: base.armorPenPct }));
      }
      let dealt = target.immortal ? raw * mult * amp : Math.min(target.hp, raw * mult * amp); // Überschaden zählt nicht
      if (!target.immortal) target.hp -= dealt;
      target.taken += dealt;
      const ampShare = amp > 1 ? dealt - dealt / amp : 0;
      bySource[source] = (bySource[source] || 0) + dealt - ampShare;
      for (const [m, a] of amps) {
        // Anteil je Verstärker nach seinem Gewicht
        const w = Math.log(a) / Math.log(amp);
        bySource[m.name] = (bySource[m.name] || 0) + ampShare * (Number.isFinite(w) ? w : 1 / amps.length);
      }
      // Exekution unter einer Lebensschwelle (The Collector)
      if (!target.immortal && target.hp > EPS) {
        const ex = models.find((m) => m.executeBelow && target.hp / target.maxHp < m.executeBelow);
        if (ex) {
          bySource[ex.name] = (bySource[ex.name] || 0) + target.hp;
          target.taken += target.hp;
          dealt += target.hp;
          target.hp = 0;
        }
      }
      if (target.hp <= EPS) { target.alive = false; target.deathTime = now; }
      for (const m of models) if (m.onDamage && dealt > 0) m.onDamage(ctx, target, dealt, meta);
      return dealt;
    },
  };

  const rankOf = (slot) => (slot === 'passive' || slot === 'auto' ? 1 : slot === 'R' ? ranks.R : ranks[slot]);
  const dataAt = (spell, name, rank) => {
    const key = Object.keys(spell.values).find((k) => k.toLowerCase() === String(name).toLowerCase());
    const v = key ? spell.values[key] : null;
    return Array.isArray(v) ? v[rank] ?? v[v.length - 1] : v;
  };
  const spellFor = (step) => (step.spell ? kit.extra?.[step.spell] : kit[step.from || step.slot]);
  let castSeq = 0;

  // Auto-Attack: physischer Schaden in Höhe der AD, danach On-Hit-Effekte (Spellblade, Energized, Cleave)
  const attack = (step, castId) => {
    const target = ctx.alive()[0];
    if (!target) return;
    ctx.damage(target, ctx.ad() * (step.ratio ?? 1), 'physical', step.label || 'Attacks', 'auto');
    for (const m of models) if (m.onAttack) m.onAttack(ctx, target, { castId, primary: true });
  };

  // ein Treffer einer Fähigkeit: Schaden auf die Ziele, danach Item- und Runen-Effekte für jedes getroffene Ziel
  const hit = (step, castId, { index = 0, part = 1 } = {}) => {
    if (step.slot === 'auto') return attack(step, castId);
    const spell = spellFor(step);
    const rank = rankOf(step.from || step.slot);
    const alive = ctx.alive();
    if (!alive.length || !rank || !spell) return;
    const primary = alive[0];
    const hitList = step.targets === 'one' ? [primary] : alive;
    const type = step.damageType || 'magic';
    hitList.forEach((target, i) => {
      if (step.belowHp && target.hp / target.maxHp >= step.belowHp) return;
      if (step.mrShredPct) {
        target.mrShredPct = dataAt(spell, step.mrShredPct.pct, rank) || 0;
        target.mrShredUntil = now + (dataAt(spell, step.mrShredPct.duration, rank) || 4);
      }
      if (step.noDamage) return;
      const stats = ctx.stats(target);
      const val = (name) => spellValue(spell, name, { rank, level, stats });
      let raw;
      if (step.pctMaxHp) {
        const pct = (dataAt(spell, step.pctMaxHp.base, rank) + dataAt(spell, step.pctMaxHp.ratio, rank) * stats.ap) / 100;
        raw = pct * target.maxHp * part;
      } else if (step.pctMaxHpCalc) {
        raw = (val(step.pctMaxHpCalc) * target.maxHp + (step.flatFrom ? dataAt(spell, step.flatFrom, rank) || 0 : 0)) * part;
      } else {
        let calc = step.targets === 'first-full' && i > 0 && step.reducedCalc ? step.reducedCalc : step.calc;
        if (step.soloCalc && ctx.alive().length === 1) calc = step.soloCalc;
        if (step.belowCalc) {
          const thr = typeof step.belowCalc.threshold === 'number' ? step.belowCalc.threshold : dataAt(spell, step.belowCalc.threshold, rank);
          if (target.hp / target.maxHp < thr) calc = step.belowCalc.calc;
        }
        raw = val(calc) * part;
        if (step.ramp && index > 0) raw += val(step.ramp) * index * part;
        if (step.perExtraTarget) raw += val(step.perExtraTarget) * (hitList.length - 1) * part;
      }
      if (step.execute) {
        const missing = 1 - target.hp / target.maxHp;
        raw *= 1 + Math.min(step.execute.max ?? 1, missing * (step.execute.perMissing ?? 1));
      }
      if (step.mark) {
        // Markierung: der Schaden kommt erst nach der Dauer, plus ein Anteil des Schadens in der Zwischenzeit
        const takenAtMark = target.taken;
        const amp = dataAt(spell, step.mark.amp, rank) || 0;
        const delay = dataAt(spell, step.mark.duration, rank) || 3;
        const label = step.label || step.slot;
        ctx.at(now + delay, () => ctx.damage(target, raw + amp * (target.taken - takenAtMark), type, label, 'ability'));
      } else {
        ctx.damage(target, raw, type, step.label || step.slot, 'ability');
      }
      for (const m of models) if (m.onAbilityDamage) m.onAbilityDamage(ctx, target, { slot: step.slot, primary: i === 0, castId });
    });
  };

  // Rotationen planen: jede Fähigkeit wird gewirkt, wenn sie bereit ist (Abklingzeit mit Ability Haste)
  const readyAt = { Q: 0, W: 0, E: 0, R: 0 };
  const steps = only ? combo.steps.filter((s) => s.slot === only) : combo.steps.filter((s) => ult || s.slot !== 'R');
  const cdOf = (slot) => {
    // fehlt die Abklingzeit in den Daten, nennt das Combo-Skript den Datenwert (z. B. Veigar W "BaseCooldown")
    const cd = combo.cdFrom?.[slot] ? dataAt(kit[slot], combo.cdFrom[slot], rankOf(slot)) || 0 : kit[slot]?.cooldown?.[rankOf(slot)] ?? 0;
    return cooldownWithHaste(cd, base.haste + (slot === 'R' ? ultHaste : 0));
  };
  const mainCd = cdOf(combo.cycle || combo.main); // Länge einer Rotation: Abklingzeit der Haupt- (oder cycle-)Fähigkeit
  for (const m of models) if (m.onCombatStart) ctx.at(0, () => m.onCombatStart(ctx));
  let start = 0;
  const lastCast = {};
  for (let r = 0; r < rotations; r++) {
    for (const step of steps) {
      const rank = rankOf(step.slot);
      if (!rank) continue;
      const t0 = start + step.delay;
      let castId;
      if (step.slot === 'auto') {
        castId = ++castSeq; // Angriffe brauchen keine Abklingzeit
      } else if (step.slot === 'passive') {
        if (r > 0 && !step.everyRotation) continue; // Passiv-Effekte einmal pro Kampf
        castId = ++castSeq;
      } else if (step.sameCast) {
        if (lastCast[step.slot]?.rotation !== r) continue; // Hauptteil wurde in dieser Rotation nicht gewirkt
        castId = lastCast[step.slot].castId;
      } else {
        if (readyAt[step.slot] > t0 + EPS) continue; // noch nicht bereit: in dieser Rotation ausgelassen
        readyAt[step.slot] = t0 + Math.max(cdOf(step.slot), EPS);
        castId = ++castSeq;
        lastCast[step.slot] = { rotation: r, castId };
      }
      const spell = step.slot === 'auto' ? null : spellFor(step);
      const hits = spell && step.hitsFrom ? Math.max(1, Math.round(dataAt(spell, step.hitsFrom, rank) || 1)) : step.hits || 1;
      const ticks = spell && step.pctMaxHp ? Math.max(1, Math.round(dataAt(spell, step.pctMaxHp.duration, rank) || 1)) : spell && typeof step.ticks === 'string' ? Math.max(1, Math.round(dataAt(spell, step.ticks, rank) || 1)) : step.ticks || 1;
      const gap = step.pctMaxHp ? 1 : step.tickGap || step.hitGap || 0;
      const count = Math.max(hits, ticks);
      const part = step.pctMaxHp || step.perTick || hits > 1 ? 1 : 1 / ticks;
      for (let k = 0; k < count; k++) ctx.at(t0 + k * gap, () => hit(step, castId, { index: k, part }));
    }
    start += Math.max(mainCd, 1) + breakSeconds;
  }

  // Zeitachse abarbeiten
  const limit = until ?? start + 12;
  while (queue.length) {
    queue.sort((a, b) => a.t - b.t || a.seq - b.seq);
    const ev = queue.shift();
    if (ev.t > limit) break;
    now = ev.t;
    ev.fn();
  }

  const total = tgts.reduce((s, x) => s + x.taken, 0);
  return {
    total: Math.round(total),
    targets: tgts.map((x) => ({ damage: Math.round(x.taken), dead: !x.alive, deathTime: x.deathTime, hpLeft: Math.max(0, Math.round(x.hp)) })),
    bySource: Object.fromEntries(Object.entries(bySource).map(([k, n]) => [k, Math.round(n)])),
    stats: { ap: Math.round(base.ap), ad: Math.round(base.ad), bonusAd: Math.round(base.bonusAd), lethality: base.lethality, armorPenPct: base.armorPenPct, flatPen: base.flatPen, pctPen: base.pctPen, haste: base.haste },
    ranks,
    duration: now,
  };
}

module.exports = { simulate };
