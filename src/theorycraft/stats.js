// Werte des eigenen Champions (aus Items und Grundwerten) und Schadensminderung durch Rüstung und Magieresistenz.

// Riots Wachstumsformel für Grundwerte pro Level
const growth = (base, perLevel, level) => base + perLevel * (level - 1) * (0.7025 + 0.0175 * (level - 1));

// Werte aus den gekauften Items. items: [{ stats: { ap, flatPen, pctPen, haste, … }, values }]
// Rabadon (APAmp) erhöht die gesamte AP prozentual, nach allen anderen Quellen.
// Bonus-Mana und Bonus-Leben zählen nur aus Items (nicht aus dem Level-Wachstum des Champions).
function casterStats(items, { bonusAp = 0, bonusAd = 0, bonusFlatPen = 0, bonusHaste = 0, baseAd = 0 } = {}) {
  let ap = bonusAp;
  let ad = bonusAd; // Bonus-AD (Items, Splitter)
  let lethality = 0;
  let armorPenPct = 0;
  let flatPen = bonusFlatPen;
  let haste = bonusHaste;
  let pctPen = 0;
  let amp = 0;
  let bonusMana = 0;
  let bonusHp = 0;
  for (const it of items) {
    ap += it.stats.ap || 0;
    ad += it.stats.ad || 0;
    lethality += it.stats.lethality || 0;
    armorPenPct = 1 - (1 - armorPenPct) * (1 - (it.stats.armorPenPct || 0));
    flatPen += it.stats.flatPen || 0;
    haste += it.stats.haste || 0;
    bonusMana += it.stats.mana || 0;
    bonusHp += it.stats.hp || 0;
    // mehrere %-Durchdringungen verrechnen sich multiplikativ
    pctPen = 1 - (1 - pctPen) * (1 - (it.stats.pctPen || 0));
    amp += it.values?.APAmp || 0;
  }
  // AP aus Mana (Archangel's 1 %, Seraph's 2 % des Bonus-Manas) und aus Leben (Riftmaker 2 % des Bonus-Lebens)
  for (const it of items) {
    ap += (it.values?.APFromMana || 0) * bonusMana;
    ap += (it.values?.HealthToAPConversionPercent || 0) * bonusHp;
  }
  return { ap: ap * (1 + amp), flatPen, pctPen, haste, bonusMana, bonusHp, baseAd, bonusAd: ad, ad: baseAd + ad, lethality, armorPenPct };
}

// Abklingzeit mit Ability Haste
const cooldownWithHaste = (cd, haste) => cd / (1 + (haste || 0) / 100);

// Effektive Magieresistenz nach Durchdringung: erst %-Durchdringung, dann Flat (nie unter 0 durch Durchdringung)
function effectiveMr(mr, { flatPen = 0, pctPen = 0 } = {}) {
  if (mr <= 0) return mr;
  return Math.max(0, mr * (1 - pctPen) - flatPen);
}

// Effektive Rüstung: erst %-Rüstungsdurchdringung, dann Lethality als feste Durchdringung (Annahme: 1 Lethality = 1 Rüstung)
function effectiveArmor(armor, { lethality = 0, armorPenPct = 0 } = {}) {
  if (armor <= 0) return armor;
  return Math.max(0, armor * (1 - armorPenPct) - lethality);
}

// Faktor für Magieschaden (gleiche Formel für Rüstung und physischen Schaden)
const mrMultiplier = (mr) => (mr >= 0 ? 100 / (100 + mr) : 2 - 100 / (100 - mr));

// Zielprofile wie in klassischen Theorycraft-Tests: feste Lebenspunkte und Magieresistenz
// Rüstung und Bonus-Leben (für Lord Dominik's) dazu, damit physischer Schaden vergleichbar ist
const PROFILES = {
  squishy: { key: 'squishy', label: 'Squishy', hp: 1500, mr: 30, armor: 60, bonusHp: 300 },
  bruiser: { key: 'bruiser', label: 'Bruiser', hp: 1700, mr: 50, armor: 90, bonusHp: 700 },
  tank: { key: 'tank', label: 'Tank', hp: 2500, mr: 90, armor: 150, bonusHp: 1300 },
  // nur Schaden: stirbt nie, 1700 max. HP für Effekte nach % Leben (Liandry's, Malzahar R)
  dummy: { key: 'dummy', label: 'Training dummy', hp: 1700, mr: 50, armor: 60, bonusHp: 300, immortal: true },
};

// Grundwerte des Champions auf einem Level (AD für Auto-Attacks und AD-Formeln)
function championBase(kit, level) {
  const b = kit?.base;
  if (!b || b.ad == null) return { ad: 0 };
  return { ad: growth(b.ad, b.adPerLevel || 0, level) };
}

module.exports = { growth, casterStats, championBase, cooldownWithHaste, effectiveMr, effectiveArmor, mrMultiplier, PROFILES };
