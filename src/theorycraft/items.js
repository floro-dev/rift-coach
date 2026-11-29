// Item-Modelle: wie ein Effekt auslöst, steht hier; alle Zahlen kommen aus den Spieldaten des Patches.
// Jedes Modell bekommt Hooks der Kampf-Simulation (sim.js):
//   onAbilityDamage(ctx, target, hit)   eine Fähigkeit hat ein Ziel getroffen (einmal pro Wirkung und Ziel)
//   onDamage(ctx, target, amount, meta) jeder Schaden an einem Champion (für Schwellenwerte wie Stormsurge); meta = { type, kind }
//   onAttack(ctx, target, hit)          eine Auto-Attack hat getroffen (Spellblade, Energized, Cleave)
//   bonusLethality(ctx), bonusAd(ctx)   zeitweise Werte (Voltaic, Opportunity)
//   armorShredPct(ctx, target)          senkt die Rüstung prozentual (Black Cleaver)
//   executeBelow                        Ziele unter diesem Anteil Leben sterben (The Collector)
//   apMultiplier(ctx)                   Faktor auf die gesamte AP (Blackfire)
//   damageAmp(ctx, target, meta)        Faktor auf den Schaden (Shadowflame nur Magie/True, Liandry's, Riftmaker, Duskblade nur Fähigkeiten)
//   mrShred(ctx, target)                senkt die Magieresistenz des Ziels (Malignance)
//   onCombatStart(ctx)                  zu Beginn des ersten Combos (aktive Items wie Rocketbelt)
//   ultimateHaste                       Ability Haste nur für R (Malignance)

const { itemValue } = require('./calc');

const ID = {
  LUDENS: 6655, BLACKFIRE: 2503, STORMSURGE: 4646, SHADOWFLAME: 4645, LIANDRY: 6653, MALIGNANCE: 3118, HARVESTER: 4636, RIFTMAKER: 4633, ROCKETBELT: 3152,
  LICH_BANE: 3100, VOLTAIC: 6699, BASTIONBREAKER: 2520, DOMINIK: 3036, COLLECTOR: 6676, DUSKBLADE: 6691, BLACK_CLEAVER: 3071, PROFANE: 6698, OPPORTUNITY: 6701, PROWLER: 6693,
};

// Brand-Hilfe: Schaden pro Sekunde über eine Dauer, Ticks im festen Takt; erneuter Treffer verlängert nur
function burn(ctx, target, st, { duration, tick, perSecond, source }) {
  const wasBurning = (st.burnEnd ?? -1) > ctx.t;
  st.burnEnd = ctx.t + duration;
  if (wasBurning) return;
  const run = () => {
    if (!target.alive || ctx.t > st.burnEnd + 1e-9) return;
    ctx.damage(target, perSecond() * tick, 'magic', source);
    if (ctx.t + tick <= st.burnEnd + 1e-9) ctx.at(ctx.t + tick, run);
  };
  ctx.at(ctx.t + tick, run);
}
// Verstärkung pro Sekunde im Kampf gegen Champions (Liandry's "Suffering", Riftmaker "Void Corruption")
const combatAmp = (ctx, perSecond, max) => 1 + Math.min(max, perSecond * Math.floor(ctx.combatSeconds()));

const v = (item, name, fallback = 0) => item.values?.[name] ?? fallback;

const MODELS = {
  // Luden's Echo: Fähigkeiten feuern 6 Echos. Jedes getroffene Ziel (Hauptziel + Gegner in der Nähe) bekommt eines mit
  // vollem Schaden, die übrigen Echos treffen das Hauptziel mit 20 %. Abklingzeit 12 s (Item: Ability Haste wirkt nicht).
  [ID.LUDENS]: (item) => ({
    name: "Luden's Echo",
    onAbilityDamage(ctx, target, hit) {
      const st = ctx.state(item.id);
      if (!hit.primary || (st.readyAt ?? 0) > ctx.t) return;
      st.readyAt = ctx.t + v(item, 'Cooldown', 12);
      const charges = v(item, 'MaxCharges', 6);
      const dmg = v(item, 'BaseDamage', 75) + v(item, 'APRatio', 0.05) * ctx.ap();
      const nearby = ctx.alive().filter((x) => x !== target).slice(0, charges - 1);
      const hitTargets = [target, ...nearby];
      for (const x of hitTargets) ctx.damage(x, dmg, 'magic', "Luden's Echo");
      const rest = charges - hitTargets.length;
      if (rest > 0) ctx.damage(target, dmg * v(item, 'RepeatDamageReduction', 0.2) * rest, 'magic', "Luden's Echo");
    },
  }),

  // Blackfire Torch: Fähigkeiten setzen einen Brand für 3 s ((20 + 2 % AP) pro Sekunde, Ticks alle 0,5 s; erneuter
  // Treffer verlängert). Für jeden brennenden Champion +4 % AP.
  [ID.BLACKFIRE]: (item) => ({
    name: 'Blackfire Torch',
    onAbilityDamage(ctx, target) {
      burn(ctx, target, ctx.state(item.id, target), {
        duration: v(item, 'BurnDuration', 3),
        tick: v(item, 'TickFrequency', 0.5),
        perSecond: () => v(item, 'BurnFlatDamagePerSecond', 20) + v(item, 'APRatio', 0.02) * ctx.ap(),
        source: 'Blackfire Torch',
      });
    },
    apMultiplier(ctx) {
      const burning = ctx.targets.filter((x) => x.alive && (ctx.state(item.id, x).burnEnd ?? -1) > ctx.t).length;
      return 1 + v(item, 'APPerStack', 0.04) * burning;
    },
  }),

  // Stormsurge: 25 % der maximalen Lebenspunkte innerhalb von 2,5 s -> nach 2 s Squall (125 + 10 % AP).
  // Stirbt das Ziel vorher, trifft Squall einen Gegner in der Nähe. Pro Ziel 30 s Abklingzeit.
  [ID.STORMSURGE]: (item) => ({
    name: 'Stormsurge',
    onDamage(ctx, target, amount) {
      const st = ctx.state(item.id, target);
      if ((st.readyAt ?? 0) > ctx.t) return;
      const win = v(item, 'WindowDuration', 2.5);
      st.log = (st.log || []).filter((e) => e.t > ctx.t - win);
      st.log.push({ t: ctx.t, amount });
      const sum = st.log.reduce((s, e) => s + e.amount, 0);
      if (sum < v(item, 'DamageThreshold', 0.25) * target.maxHp) return;
      st.readyAt = ctx.t + v(item, 'Cooldown', 30);
      st.log = [];
      ctx.at(ctx.t + v(item, 'DelayDuration', 2), () => {
        const dmg = (v(item, 'BaseDamage', 125) + v(item, 'APRatio', 0.1) * ctx.ap()) * v(item, 'RangedProcDamageMod', 1);
        const victim = target.alive ? target : ctx.alive()[0];
        if (victim) ctx.damage(victim, dmg, 'magic', 'Stormsurge');
      });
    },
  }),

  // Shadowflame: Magie- und True-Schaden gegen Ziele unter 40 % Leben ist ein kritischer Treffer (+20 %).
  [ID.SHADOWFLAME]: (item) => ({
    name: 'Shadowflame',
    damageAmp(ctx, target, meta) {
      if (meta?.type === 'physical') return 1;
      return target.hp / target.maxHp < v(item, 'HealthThreshold', 0.4) ? 1 + v(item, 'SpellItemDamageAmp', 0.2) : 1;
    },
  }),

  // Liandry's Torment: Fähigkeiten brennen 2 % der max. HP pro Sekunde für 3 s; je Sekunde im Kampf +2 % Schaden (max. 6 %).
  [ID.LIANDRY]: (item) => ({
    name: "Liandry's Torment",
    onAbilityDamage(ctx, target) {
      burn(ctx, target, ctx.state(item.id, target), {
        duration: v(item, 'BurnDuration', 3),
        tick: v(item, 'TickFrequency', 0.5),
        perSecond: () => v(item, 'BurnPercentHealthDamage', 0.02) * target.maxHp,
        source: "Liandry's Torment",
      });
    },
    damageAmp: (ctx) => combatAmp(ctx, v(item, 'DamageIncreasePerSecond', 0.02), v(item, 'DamageIncreaseMax', 0.06)),
  }),

  // Riftmaker: je Sekunde im Kampf +2 % Schaden (max. 8 %). AP aus Bonus-Leben rechnet stats.js.
  [ID.RIFTMAKER]: (item) => ({
    name: 'Riftmaker',
    damageAmp: (ctx) => combatAmp(ctx, v(item, 'EternityDamageIncreasePerSecond', 0.02), v(item, 'EternityDamageIncreaseMax', 0.08)),
  }),

  // Malignance: R bekommt 20 Ability Haste. Trifft R einen Champion, brennt der Boden 3 s (60 + 5 % AP pro Sekunde)
  // und senkt die Magieresistenz um 10. Annahme: das Ziel bleibt in der Fläche.
  [ID.MALIGNANCE]: (item) => ({
    name: 'Malignance',
    ultimateHaste: v(item, 'UltimateHaste', 20),
    onAbilityDamage(ctx, target, hit) {
      if (hit.slot !== 'R') return;
      const st = ctx.state(item.id, target);
      st.zoneEnd = ctx.t + v(item, 'GroundDuration', 3);
      burn(ctx, target, st, {
        duration: v(item, 'GroundDuration', 3),
        tick: 0.25,
        perSecond: () => v(item, 'BaseDamage', 60) + v(item, 'APRatio', 0.05) * ctx.ap(),
        source: 'Malignance',
      });
    },
    mrShred(ctx, target) {
      return (ctx.state(item.id, target).zoneEnd ?? -1) > ctx.t ? 10 : 0;
    },
  }),

  // Night Harvester: erster Schaden an einem Champion: 125 + 15 % AP zusätzlich, 30 s pro Champion.
  [ID.HARVESTER]: (item) => ({
    name: 'Night Harvester',
    onAbilityDamage(ctx, target) {
      const st = ctx.state(item.id, target);
      if ((st.readyAt ?? 0) > ctx.t) return;
      st.readyAt = ctx.t + v(item, 'TimerDuration', 30);
      ctx.damage(target, v(item, 'BaseDamage', 125) + v(item, 'APRatio', 0.15) * ctx.ap(), 'magic', 'Night Harvester');
    },
  }),

  // Hextech Rocketbelt: Aktive zu Beginn des Combos auf das Hauptziel (135 + 15 % AP). Zählt nicht als Fähigkeit.
  [ID.ROCKETBELT]: (item) => ({
    name: 'Hextech Rocketbelt',
    onCombatStart(ctx) {
      const t = ctx.alive()[0];
      if (t) ctx.damage(t, v(item, 'BaseDamage', 135) + v(item, 'APRatio', 0.15) * ctx.ap(), 'magic', 'Hextech Rocketbelt');
    },
  }),

  // ---------- Assassinen ----------

  // Lich Bane (Spellblade): nach einer Fähigkeit macht der nächste Angriff 75 % Grund-AD + 45 % AP Magieschaden.
  // 1,5 s Abklingzeit, hält 10 s.
  [ID.LICH_BANE]: (item) => ({
    name: 'Lich Bane',
    onAbilityDamage(ctx, target, hit) {
      const st = ctx.state(item.id);
      if (hit.primary && (st.readyAt ?? 0) <= ctx.t) st.armedUntil = ctx.t + v(item, 'SpellBladeDuration', 10);
    },
    onAttack(ctx, target) {
      const st = ctx.state(item.id);
      if ((st.armedUntil ?? -1) < ctx.t) return;
      st.armedUntil = -1;
      st.readyAt = ctx.t + v(item, 'SpellbladeCooldown', 1.5);
      ctx.damage(target, v(item, 'SpellbladeADRatio', 0.75) * ctx.baseAd() + v(item, 'LichBaneAPValue', 0.45) * ctx.ap(), 'magic', 'Lich Bane');
    },
  }),

  // Voltaic Cyclosword: Fähigkeiten-Schaden lädt Energized auf; der nächste Angriff macht 8 % (Fernkampf 6 %) des aktuellen
  // Lebens als physischen Schaden und gibt 4 s +15 (12) Lethality. Annahme: einmal pro Kampf (Aufladen braucht Laufen).
  [ID.VOLTAIC]: (item) => ({
    name: 'Voltaic Cyclosword',
    onAbilityDamage(ctx) {
      const st = ctx.state(item.id);
      if (!st.used) st.charged = true;
    },
    onAttack(ctx, target) {
      const st = ctx.state(item.id);
      if (!st.charged || st.used) return;
      st.used = true;
      const pct = (ctx.ranged ? v(item, 'PercentCurrentHPRanged', 6) : v(item, 'PercentCurrentHPMelee', 8)) / 100;
      ctx.damage(target, pct * target.hp, 'physical', 'Voltaic Cyclosword');
      st.lethUntil = ctx.t + v(item, 'LethalityBonusDuration', 4);
    },
    bonusLethality(ctx) {
      const st = ctx.state(item.id);
      return (st.lethUntil ?? -1) > ctx.t ? (ctx.ranged ? v(item, 'LethalityBonusModRanged', 12) : v(item, 'LethalityBonusModMelee', 15)) : 0;
    },
  }),

  // Bastionbreaker: Fähigkeiten-Schaden an Champions macht zusätzlich True-Schaden (40 + 1,5 × Lethality, Fernkampf halb), 20 s.
  [ID.BASTIONBREAKER]: (item) => ({
    name: 'Bastionbreaker',
    onAbilityDamage(ctx, target, hit) {
      const st = ctx.state(item.id);
      if (!hit.primary || (st.readyAt ?? 0) > ctx.t) return;
      st.readyAt = ctx.t + v(item, 'Cooldown', 20);
      const dmg = item.calcs?.AbilityDamageCalc ? itemValue(item, 'AbilityDamageCalc', { stats: ctx.stats(), ranged: ctx.ranged }) : 40 + 1.5 * ctx.lethality();
      ctx.damage(target, dmg, 'true', 'Bastionbreaker');
    },
  }),

  // Lord Dominik's Regards (Giant Slayer): bis +15 % Schaden nach Bonus-Leben des Ziels (voll ab 1500).
  [ID.DOMINIK]: (item) => ({
    name: "Lord Dominik's Regards",
    damageAmp(ctx, target) {
      return 1 + v(item, 'MaxBonusDamagePercent', 0.15) * Math.min(1, (target.bonusHp || 0) / v(item, 'MaxBonusHealth', 1500));
    },
  }),

  // The Collector: Ziele unter 5 % Leben sterben sofort.
  [ID.COLLECTOR]: (item) => ({ name: 'The Collector', executeBelow: v(item, 'ExecuteThreshold', 0.05) }),

  // Duskblade of Draktharr: Fähigkeiten machen bis zu 16 % mehr Schaden nach fehlendem Leben des Ziels (voll bei 30 % Leben).
  [ID.DUSKBLADE]: (item) => ({
    name: 'Duskblade of Draktharr',
    damageAmp(ctx, target, meta) {
      if (meta?.kind !== 'ability') return 1;
      const missing = 1 - target.hp / target.maxHp;
      return 1 + v(item, 'SpellMaxAmp', 0.16) * Math.min(1, missing / (1 - v(item, 'MinHealthThreshold', 0.3)));
    },
  }),

  // Black Cleaver: physischer Schaden senkt die Rüstung um 6 % pro Stapel (max. 5) für 6 s.
  [ID.BLACK_CLEAVER]: (item) => ({
    name: 'Black Cleaver',
    onDamage(ctx, target, amount, meta) {
      if (meta?.type !== 'physical') return;
      const st = ctx.state(item.id, target);
      st.stacks = (st.until ?? -1) > ctx.t ? Math.min(v(item, 'MaxStacks', 5), (st.stacks || 0) + 1) : 1;
      st.until = ctx.t + v(item, 'DebuffDuration', 6);
    },
    armorShredPct(ctx, target) {
      const st = ctx.state(item.id, target);
      return (st.until ?? -1) > ctx.t ? (st.stacks || 0) * v(item, 'ShredPerStack', 0.06) : 0;
    },
  }),

  // Profane Hydra: Aktive zu Beginn des Combos (80 % AD physisch an alle in der Nähe), Angriffe treffen Gegner daneben
  // mit 40 % AD (Fernkampf halb).
  [ID.PROFANE]: (item) => ({
    name: 'Profane Hydra',
    onCombatStart(ctx) {
      const dmg = item.calcs?.SlashDamageBase ? itemValue(item, 'SlashDamageBase', { stats: ctx.stats() }) : 0.8 * ctx.ad();
      for (const t of ctx.alive()) ctx.damage(t, dmg, 'physical', 'Profane Hydra');
    },
    onAttack(ctx, target) {
      const dmg = (item.calcs?.CleaveDamage ? itemValue(item, 'CleaveDamage', { stats: ctx.stats(), ranged: ctx.ranged }) : 0.4 * ctx.ad());
      for (const t of ctx.alive()) if (t !== target) ctx.damage(t, dmg, 'physical', 'Profane Hydra');
    },
  }),

  // Opportunity (Preparation): nach 8 s ohne Kampf +11 Lethality, solange man Champions trifft. Annahme: der Kampf beginnt so.
  [ID.OPPORTUNITY]: (item) => ({
    name: 'Opportunity',
    bonusLethality: (ctx) => (item.calcs?.BonusLethalityCalc ? itemValue(item, 'BonusLethalityCalc', { ranged: ctx.ranged }) : 11),
  }),

  // Prowler's Claw: aus dem Busch macht der erste Treffer 10 % des aktuellen Lebens über 4 s. Annahme: Kampfbeginn aus dem Busch.
  [ID.PROWLER]: (item) => ({
    name: "Prowler's Claw",
    onDamage(ctx, target, amount, meta) {
      if (meta?.kind === 'item') return;
      const st = ctx.state(item.id);
      if (st.used) return;
      st.used = true;
      const total = v(item, 'CurrentHPPerc', 0.1) * target.hp;
      const dur = v(item, 'BuffDuration', 4);
      for (let k = 1; k <= dur; k++) ctx.at(ctx.t + k, () => ctx.damage(target, total / dur, 'physical', "Prowler's Claw"));
    },
  }),
};

// Modell zu einem Item (Items ohne Effekt-Modell zählen nur mit ihren Werten)
function modelFor(item) {
  const make = MODELS[item.id];
  return make ? { id: item.id, ...make(item) } : { id: item.id, name: `Item ${item.id}` };
}

const MODELED = Object.keys(MODELS).map(Number);

module.exports = { modelFor, MODELED, ID };
