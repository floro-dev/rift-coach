// Fähigkeiten eines Champions als Fakten für die Gank-Bewertung (ganks.js): Abklingzeit pro Rang, Reichweite und Art (Sprung,
// Kontrolleffekt, Schild …). Quelle: Data-Dragon-Detail (championDetail in static-data.js), für jeden Champion vorhanden.
// Die Art kommt aus Schlüsselwörtern der offiziellen Beschreibung; bekannte Fehlgriffe korrigiert OVERRIDES.

const MELEE_MAX = 350; // Angriffsreichweite bis hier = Nahkämpfer

// Kontrolleffekte, spezifische zuerst (der erste Treffer bestimmt die Art)
const CC = [
  ['charm', /\bcharm(s|ed|ing)?\b/i],
  ['pull', /\bpull(s|ed|ing)?\b(?! back)/i], // "pulls back her orb" ist kein Pull
  ['suppress', /\bsuppress(es|ed|ing)?\b/i],
  ['stun', /\bstun(s|ned|ning)?\b/i],
  ['root', /\broot(s|ed|ing)?\b/i],
  ['airborne', /\bairborne\b|\bknock(s|ed)? up\b|\blaunch(es|ed|ing)?\b/i],
  ['fear', /\bfear(s|ed)?\b|\bterrif(y|ies|ied)\b/i],
  ['taunt', /\btaunt(s|ed)?\b/i],
  ['sleep', /\bsleep\b|\bdrowsy\b/i],
  ['knockback', /\bknock(s|ed)?\b[^.]*\bback\b/i],
];
const TAGS = {
  dash: /\bdash(es|ed|ing)?\b|\bleap(s|ed|ing)?\b|\bblink(s|ed)?\b|\bteleport(s|ed|ing)?\b|\blunge(s|d)?\b|\bjump(s|ed)?\b/i,
  slow: /\bslow(s|ed|ing)?\b|\breduc\w*[^.]*\bmove speed\b/i,
  shield: /\bshield(s|ed|ing)?\b/i,
  heal: /\bheal(s|ed|ing)?\b|\b(steals|siphons) life\b|\blife ?steal\b/i,
  untargetable: /\buntargetable\b|\binvulnerable\b|\bspell shield\b/i,
  unstoppable: /\bimmune to (disables|crowd control)\b|\bunstoppable\b/i,
  block: /\bblocks\b/i,
};
const DAMAGE = /\bdamag(e|es|ed|ing)\b/i;
const TARGETED = /\b(leaps?|dash(es)?|blinks?|lunges?|jumps?)\s+(to|at|onto)\s+(an?|the|target(ed)?)\s+enem/i;
const POKE_RANGE = 800;

// Korrekturen, wo die Beschreibung täuscht: { 'Champion:Taste': { add: [...], remove: [...] } }
const OVERRIDES = {
  'Sion:R': { add: ['dash'] }, // "charges in a direction"
  'Zed:W': { add: ['dash'] }, // Tausch mit dem Schatten
};

// "26/23.5/21" -> [0, 26, 23.5, 21] (Index = Rang); ohne Abklingzeit -> []
function parseCd(str) {
  if (str == null) return [];
  const list = String(str).split('/').map(Number);
  if (!list.length || list.some((x) => !Number.isFinite(x)) || list.every((x) => x <= 0)) return [];
  return [0, ...list];
}

// Reichweite 1 (um sich selbst), Platzhalter wie 10000 oder 25000 (global) -> null
function parseRange(str) {
  const n = Number(String(str ?? '').split('/')[0]);
  return Number.isFinite(n) && n > 25 && n <= 3000 ? n : null;
}

function classify(text) {
  const t = String(text || '');
  const tags = Object.entries(TAGS).filter(([, re]) => re.test(t)).map(([k]) => k);
  const cc = CC.find(([, re]) => re.test(t))?.[0] || null;
  if (cc) tags.push('cc');
  // Sprung nur auf einen Gegner ("leaps to an enemy champion"): Angriff, keine Flucht
  if (tags.includes('dash') && TARGETED.test(t)) tags.push('targeted');
  return { tags, cc };
}

// detail: { spells: [{ key, name, icon, desc, tip: { cd, range } }] }, champ: { id, name, range }
function abilityFacts(detail, champ) {
  const abilities = (detail?.spells || []).map((s) => {
    const { tags, cc } = classify(s.desc);
    const range = parseRange(s.tip?.range);
    if (range != null && range >= POKE_RANGE && DAMAGE.test(s.desc || '')) tags.push('poke');
    const o = OVERRIDES[`${champ.name}:${s.key}`];
    const final = [...new Set([...tags, ...(o?.add || [])])].filter((x) => !(o?.remove || []).includes(x));
    return { key: s.key, name: s.name, icon: s.icon, tip: s.tip || null, cd: parseCd(s.tip?.cd), range, tags: final, cc: final.includes('cc') ? cc : null };
  });
  return { champ: { id: champ.id, name: champ.name, range: champ.range ?? null, ranged: (champ.range ?? 0) > MELEE_MAX }, abilities };
}

module.exports = { abilityFacts, classify, parseCd, parseRange, MELEE_MAX, OVERRIDES };
