// Keystones und Runen für die Kampf-Simulation. Die Zahlen stehen nur im Beschreibungstext von CommunityDragons
// perks.json (dieselbe Datei, aus der die App ihre Runen lädt, also immer der aktuelle Patch). Sie werden per Muster
// gelesen; passt der Text nicht mehr, gilt die Rune als nicht modelliert (null) – lieber keine Zahl als eine falsche.
//
// Modelle nutzen dieselben Hooks wie items.js (onAbilityDamage, onAttack, onDamage, damageAmp).
// Adaptiver Schaden ist physisch, wenn der Champion mehr Bonus-AD als AP hat (ctx.adaptive()).

const RUNE = { ELECTROCUTE: 8112, COMET: 8229, HARVEST: 8128, FIRST_STRIKE: 8369, SCORCH: 8237, ADAPTIVE: 5008 };

// Zeilenumbrüche werden Leerzeichen, andere Tags verschwinden ohne Lücke ("<font>Adaptive Damage</font>:" -> "Adaptive Damage:")
const plain = (s) => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const num = (x) => Number(x);
// Werte "von – bis" nach Champion-Level (1–18), linear wie in Riots Rune-Tooltips
const byLevel = (min, max, level) => min + (max - min) * (Math.max(1, Math.min(18, level)) - 1) / 17;
// "+0.1 bonus AD" aus dem Text (fehlt er, skaliert die Rune nicht mit AD)
const adRatioOf = (t) => num((t.match(/([\d.]+)\s*bonus AD/i) || [])[1] || 0);

// Text einer Rune -> Zahlen
const PARSERS = {
  [RUNE.ELECTROCUTE]: (t) => {
    const d = t.match(/Damage:\s*(\d+)\s*-\s*(\d+).*?\+?([\d.]+)\s*AP/i);
    const cd = t.match(/Cooldown:\s*(\d+)\s*s/i);
    const win = t.match(/within\s*(\d+(?:\.\d+)?)\s*s/i);
    const hits = t.match(/with\s*(\d+)\s*separate/i);
    return d && cd ? { min: num(d[1]), max: num(d[2]), apRatio: num(d[3]), adRatio: adRatioOf(t), cooldown: num(cd[1]), window: win ? num(win[1]) : 3, hits: hits ? num(hits[1]) : 3 } : null;
  },
  [RUNE.COMET]: (t) => {
    const d = t.match(/Adaptive Damage:\s*(\d+)\s*-\s*(\d+).*?\(\+\s*([\d.]+)\s*AP/i);
    const cd = t.match(/Cooldown:\s*(\d+)\s*-\s*(\d+)\s*s/i);
    const amp = t.match(/up to\s*(\d+)%\s*at\s*(\d+)\s*range/i);
    return d && cd ? { min: num(d[1]), max: num(d[2]), apRatio: num(d[3]), adRatio: adRatioOf(t), cdMax: num(cd[1]), cdMin: num(cd[2]), maxAmp: amp ? num(amp[1]) / 100 : 0, ampRange: amp ? num(amp[2]) : 750 } : null;
  },
  [RUNE.HARVEST]: (t) => {
    const d = t.match(/damage:\s*(\d+)\s*\(\+\s*(\d+)\s*damage per soul\).*?\(\+\s*([\d.]+)\s*AP\)/i);
    const thr = t.match(/below\s*(\d+)%\s*health/i);
    const cd = t.match(/Cooldown:\s*(\d+)\s*s/i);
    return d && cd ? { base: num(d[1]), perSoul: num(d[2]), apRatio: num(d[3]), adRatio: adRatioOf(t), threshold: thr ? num(thr[1]) / 100 : 0.5, cooldown: num(cd[1]) } : null;
  },
  [RUNE.FIRST_STRIKE]: (t) => {
    const a = t.match(/deal\s*(\d+)%\s*extra/i);
    const dur = t.match(/First Strike for\s*(\d+)\s*seconds/i);
    return a ? { amp: num(a[1]) / 100, duration: dur ? num(dur[1]) : 3 } : null;
  },
  [RUNE.SCORCH]: (t) => {
    const d = t.match(/(\d+)\s*-\s*(\d+)\s*bonus magic damage.*?after\s*(\d+(?:\.\d+)?)\s*s/i);
    const cd = t.match(/Cooldown:\s*(\d+)\s*s/i);
    return d && cd ? { min: num(d[1]), max: num(d[2]), delay: num(d[3]), cooldown: num(cd[1]) } : null;
  },
  [RUNE.ADAPTIVE]: (t) => {
    const a = t.match(/\+\s*(\d+)\s*Adaptive Force/i);
    return a ? { force: num(a[1]) } : null;
  },
};

// perks: [{ id, longDesc|tip }] oder { id: { tip } } -> { runeId: Werte } (nur lesbare Runen)
function parseRunes(perks) {
  const list = Array.isArray(perks) ? perks : Object.values(perks || {});
  const out = {};
  for (const p of list) {
    const parse = PARSERS[p.id];
    if (!parse) continue;
    const data = parse(plain(p.longDesc || p.tip || p.desc));
    if (data) out[p.id] = data;
  }
  return out;
}

// Modelle. opts: { level, souls (Dark Harvest), cometDistance (0–1 der Reichweite für die Comet-Verstärkung) }
function runeModel(id, d, opts = {}) {
  const level = opts.level || 11;
  switch (id) {
    case RUNE.ELECTROCUTE:
    {
      // 3 getrennte Angriffe oder Fähigkeiten innerhalb von 3 s
      const count = (ctx, target, castId) => {
        const st = ctx.state('rune-electrocute', target);
        if ((st.readyAt ?? 0) > ctx.t) return;
        st.casts = (st.casts || []).filter((c) => c.t > ctx.t - d.window);
        if (!st.casts.some((c) => c.id === castId)) st.casts.push({ id: castId, t: ctx.t });
        if (st.casts.length < d.hits) return;
        st.casts = [];
        st.readyAt = ctx.t + d.cooldown;
        ctx.damage(target, byLevel(d.min, d.max, level) + d.apRatio * ctx.ap() + (d.adRatio || 0) * ctx.bonusAd(), ctx.adaptive(), 'Electrocute');
      };
      return {
        name: 'Electrocute',
        onAbilityDamage: (ctx, target, hit) => count(ctx, target, hit.castId),
        onAttack: (ctx, target, hit) => count(ctx, target, hit.castId),
      };
    }
    case RUNE.COMET:
      return {
        name: 'Arcane Comet',
        onAbilityDamage(ctx, target, hit) {
          const st = ctx.state('rune-comet');
          if (!hit.primary || (st.readyAt ?? 0) > ctx.t) return;
          st.readyAt = ctx.t + byLevel(d.cdMax, d.cdMin, level);
          const amp = 1 + d.maxAmp * Math.max(0, Math.min(1, opts.cometDistance ?? 0.5));
          ctx.at(ctx.t + 0.6, () => ctx.damage(target, (byLevel(d.min, d.max, level) + d.apRatio * ctx.ap() + (d.adRatio || 0) * ctx.bonusAd()) * amp, ctx.adaptive(), 'Arcane Comet'));
        },
      };
    case RUNE.HARVEST:
    {
      const proc = (ctx, target) => {
        const st = ctx.state('rune-harvest');
        if ((st.readyAt ?? 0) > ctx.t || target.hp / target.maxHp >= d.threshold) return;
        st.readyAt = ctx.t + d.cooldown;
        ctx.damage(target, d.base + d.perSoul * (opts.souls ?? 5) + d.apRatio * ctx.ap() + (d.adRatio || 0) * ctx.bonusAd(), ctx.adaptive(), 'Dark Harvest');
      };
      return { name: 'Dark Harvest', onAbilityDamage: proc, onAttack: proc };
    }
    case RUNE.FIRST_STRIKE:
      return { name: 'First Strike', damageAmp: (ctx) => (ctx.combatSeconds() <= d.duration ? 1 + d.amp : 1) };
    case RUNE.SCORCH:
      return {
        name: 'Scorch',
        onAbilityDamage(ctx, target) {
          const st = ctx.state('rune-scorch');
          if ((st.readyAt ?? 0) > ctx.t) return;
          st.readyAt = ctx.t + d.cooldown;
          ctx.at(ctx.t + d.delay, () => ctx.damage(target, byLevel(d.min, d.max, level), 'magic', 'Scorch'));
        },
      };
    default:
      return null;
  }
}

module.exports = { parseRunes, runeModel, byLevel, RUNE };
