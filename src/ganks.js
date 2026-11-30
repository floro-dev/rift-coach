// Jungle: wie gut sich ein Gank auf jeder Lane lohnt. Grundlage sind die Fähigkeiten-Fakten (abilities.js) aller
// Champions der Lane und die frühe Lage laut Statistik. Bewertung wie im Design (docs/superpowers/specs/…jungle-ganks…):
//   Flucht des Gegners −1 (Abklingzeit ≤ 6 s auf Rang 1: −2), Kontrolleffekt der eigenen Laner +1 (höchstens 2),
//   eigener Kontrolleffekt +1 (höchstens 1), Lane gewinnt früh +1.  ≥ 1 lohnt sich, ≤ −2 eher nicht, sonst geht so.

const ESCAPE = ['dash', 'untargetable', 'block'];
const FAST_CD = 6;
const LATE_CD = 12; // so lange Abklingzeit: Gank nach der Flucht ist ein echtes Fenster

const cd1 = (a) => a.cd?.[1] || 0;
const label = (a) => `${a.key} (${a.name})`;
const icon = (a) => ({ key: a.key, icon: a.icon, name: a.name, tip: a.tip || null });
// globale Teleports (Reichweite über 3000, z. B. Twisted Fate R) helfen nicht aus einem Gank
// Sprünge nur auf einen Gegner (Darius R) sind keine Flucht – außer sie machen zusätzlich unverwundbar (Zed R)
const isEscape = (a) => {
  const tags = a.tags.filter((t) => ESCAPE.includes(t));
  if (!tags.length) return false;
  if (tags.every((t) => t === 'dash') && (a.tags.includes('targeted') || (a.range == null && a.key === 'R'))) return false;
  return true;
};
const isFast = (a) => cd1(a) > 0 && cd1(a) <= FAST_CD;

function rateLane({ pos, allies = [], enemies = [], early = 'even' }, me) {
  if (!enemies.length) return { pos, verdict: 'unknown', score: null, text: 'Enemy not known yet.', icons: [] };
  let score = 0;
  const parts = [];
  const icons = [];

  // Fluchtmöglichkeiten der Gegner
  const escapes = [];
  for (const e of enemies) {
    const list = e.abilities.filter(isEscape);
    for (const a of list) { score -= isFast(a) ? 2 : 1; escapes.push({ champ: e.champ.name, a }); icons.push(icon(a)); }
    parts.push(list.length
      ? `${e.champ.name}: ${list.map((a) => (isFast(a) ? `${label(a)} every ${cd1(a)} s` : label(a))).join(', ')}`
      : `${e.champ.name}: no escape`);
  }

  // Vorbereitung: Kontrolleffekte der eigenen Laner und des Junglers
  const setup = allies.flatMap((x) => x.abilities.filter((a) => a.cc).map((a) => ({ champ: x.champ.name, a }))).slice(0, 2);
  const own = me?.abilities.find((a) => a.cc && a.key !== 'R') || me?.abilities.find((a) => a.cc);
  score += setup.length + (own ? 1 : 0);
  if (setup.length) {
    parts.push(`${setup.map(({ champ, a }) => `${champ} ${label(a)}`).join(' and ')} set${setup.length === 1 ? 's' : ''} up`);
    icons.push(...setup.map(({ a }) => icon(a)));
  }
  if (own) parts.push(`your ${label(own)}`);
  if (!setup.length && !own) parts.push('no CC on your side');
  if (early === 'pos') score += 1;

  // Zeitpunkt: alle Fluchten mit langer Abklingzeit oder nur über R -> nach der Flucht ganken
  if (escapes.length && escapes.every(({ a }) => a.key === 'R' || cd1(a) >= LATE_CD)) {
    const first = escapes.filter(({ a }) => a.key !== 'R').sort((x, y) => cd1(x.a) - cd1(y.a))[0] || escapes[0];
    if (cd1(first.a)) parts.push(`Gank after ${first.champ} uses ${label(first.a)} (${cd1(first.a)} s at rank 1)`);
  }

  const verdict = score >= 1 ? 'good' : score <= -2 ? 'skip' : 'okay';
  return { pos, verdict, score, text: `${parts.join(' · ')}.`, icons };
}

// me: Fakten des Junglers, lanes: [{ pos, allies, enemies, early }]
function gankRatings({ me, lanes }) {
  return lanes.map((l) => rateLane(l, me));
}

module.exports = { gankRatings };
