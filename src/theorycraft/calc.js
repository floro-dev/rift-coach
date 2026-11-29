// Wertet Riots Formeln aus (mSpellCalculations / mItemCalculations aus CommunityDragon).
// Eine Formel besteht aus Teilen, die addiert werden; "Modified"-Formeln multiplizieren eine andere Formel.
// Unbekannte Bausteine werfen einen Fehler statt still 0 zu liefern: lieber keine Zahl als eine falsche.

// mStat-Codes in Riots Daten (nur die bisher nötigen; weitere folgen bei Bedarf)
const STAT = { 0: 'ap', 1: 'armor', 2: 'ad', 6: 'mr', 11: 'maxHp', 12: 'maxHp', 29: 'lethality' };
// mStatFormula: 0 = Gesamtwert, 1 = Grundwert, 2 = Bonuswert
// ofTarget: Wert des Ziels statt des eigenen Champions (z. B. Zeds Passiv: % max. Leben des Ziels)
const statValue = (stats, code = 0, formula = 0, ofTarget = false) => {
  const key = STAT[code];
  if (!key) throw new Error(`Unsupported stat code ${code}`);
  const src = ofTarget ? stats.target || {} : stats;
  if (formula === 2) return src[`bonus_${key}`] ?? (key === 'ap' ? src.ap ?? 0 : 0);
  if (formula === 1) return src[`base_${key}`] ?? 0;
  return src[key] ?? 0;
};
// Riot markiert "Wert des Ziels" mit einem gehashten Feld
const TARGET_FLAG = '{a8cb9c14}';
// Verweis auf eine andere Formel derselben Fähigkeit (gehashter Typname)
const CALC_REF = '{f3cbe7b2}';
// Formel mit Nahkampf-/Fernkampf-Faktor (gehashter Typname, sonst wie GameCalculation)
const RANGED_CALC = '{e9a3c91d}';

// Wert eines benannten Datenwerts: Fähigkeiten haben Listen pro Rang (Index = Rang), Items Einzelwerte
function named(ctx, name) {
  // Riot schreibt dieselben Namen nicht immer gleich (z. B. "rAPCoefficient" / "RAPCoefficient")
  let key = name in ctx.values ? name : Object.keys(ctx.values).find((k) => k.toLowerCase() === String(name).toLowerCase());
  if (key == null) throw new Error(`Unknown data value ${name}`);
  const v = ctx.values[key];
  if (Array.isArray(v)) return v[ctx.rank ?? 1] ?? v[v.length - 1] ?? 0;
  return v ?? 0;
}

// Wert nach Champion-Level mit Stufen (z. B. Mana pro Treffer: +4 pro Level, ab 7 +6, …)
function byLevelBreakpoints(p, level) {
  let value = p.mLevel1Value ?? 0;
  let perLevel = p.mInitialBonusPerLevel ?? 0;
  const bps = [...(p.mBreakpoints || [])].sort((a, b) => a.mLevel - b.mLevel);
  for (let lv = 2; lv <= level; lv++) {
    for (const bp of bps) {
      if (bp.mLevel === lv) {
        if (bp.mBonusPerLevelAtAndAfter != null) perLevel = bp.mBonusPerLevelAtAndAfter;
        if (bp.mAdditionalBonusAtThisLevel != null) value += bp.mAdditionalBonusAtThisLevel;
      }
    }
    value += perLevel;
  }
  return value;
}

function part(p, ctx) {
  switch (p.__type) {
    case 'NamedDataValueCalculationPart':
      return named(ctx, p.mDataValue);
    case 'NumberCalculationPart':
      return p.mNumber ?? 0;
    case 'StatByCoefficientCalculationPart':
      return (p.mCoefficient ?? 0) * statValue(ctx.stats, p.mStat, p.mStatFormula, p[TARGET_FLAG]);
    case 'StatByNamedDataValueCalculationPart':
      return named(ctx, p.mDataValue) * statValue(ctx.stats, p.mStat, p.mStatFormula, p[TARGET_FLAG]);
    case 'StatBySubPartCalculationPart':
      return part(p.mSubpart, ctx) * statValue(ctx.stats, p.mStat, p.mStatFormula, p[TARGET_FLAG]);
    case 'EffectValueCalculationPart': {
      // ältere Fähigkeiten: Effect Amount Nr. mEffectIndex (ab 1), Liste pro Rang
      const list = ctx.effects?.[(p.mEffectIndex ?? 1) - 1];
      if (!list) throw new Error(`Unknown effect value ${p.mEffectIndex}`);
      return list[ctx.rank ?? 1] ?? list[list.length - 1] ?? 0;
    }
    case 'ByCharLevelFormulaCalculationPart': {
      // Wert pro Level als Liste; manche Listen beginnen mit einem ungenutzten 0-Eintrag (Index = Level)
      const v = p.values || [];
      const lv = Math.max(1, Math.min(18, ctx.level ?? 1));
      return (v[0] === 0 ? v[lv] : v[lv - 1]) ?? v[v.length - 1] ?? 0;
    }
    case CALC_REF:
      return evaluate(ctx.calcs, p.mSpellCalculationKey, ctx, (ctx.depth || 0) + 1);
    case 'ByCharLevelInterpolationCalculationPart': {
      const lv = Math.max(1, Math.min(18, ctx.level ?? 1));
      return (p.mStartValue ?? 0) + ((p.mEndValue ?? 0) - (p.mStartValue ?? 0)) * (lv - 1) / 17;
    }
    case 'ByCharLevelBreakpointsCalculationPart':
      return byLevelBreakpoints(p, ctx.level ?? 1);
    case 'SumOfSubPartsCalculationPart':
      return (p.mSubparts || []).reduce((s, sp) => s + part(sp, ctx), 0);
    case 'ProductOfSubPartsCalculationPart':
      return part(p.mPart1, ctx) * part(p.mPart2, ctx);
    default:
      throw new Error(`Unsupported formula part ${p.__type}`);
  }
}

function evaluate(calcs, name, ctx, depth = 0) {
  if (depth > 8) throw new Error(`Formula loop at ${name}`);
  const c = calcs[name];
  if (!c) throw new Error(`Unknown formula ${name}`);
  ctx = { ...ctx, calcs, depth };
  switch (c.__type) {
    case 'GameCalculation':
    case RANGED_CALC: {
      const sum = (c.mFormulaParts || []).reduce((s, p) => s + part(p, ctx), 0);
      const v = c.mMultiplier ? sum * part(c.mMultiplier, ctx) : sum;
      return c.mRangedMultiplier && ctx.ranged ? v * part(c.mRangedMultiplier, ctx) : v;
    }
    case 'GameCalculationModified':
      return evaluate(calcs, c.mModifiedGameCalculation, ctx, depth + 1) * part(c.mMultiplier, ctx);
    case 'GameCalculationConditional':
      // Bedingung (z. B. "Fernkämpfer") wird über ctx.conditional gewählt, sonst Standardformel
      return evaluate(calcs, ctx.conditional ? c.mConditionalGameCalculation : c.mDefaultGameCalculation, ctx, depth + 1);
    default:
      throw new Error(`Unsupported formula type ${c.__type}`);
  }
}

// Bequemer Zugriff auf eine Fähigkeit: spellValue(kit.Q, 'TotalDamage', { rank, level, stats })
function spellValue(spell, calcName, { rank = 1, level = 1, stats = {}, conditional = false } = {}) {
  if (!spell) throw new Error('Missing spell');
  return evaluate(spell.calcs, calcName, { values: spell.values, effects: spell.effects, rank, level, stats, conditional });
}

function itemValue(item, calcName, { level = 1, stats = {}, conditional = false, ranged = false } = {}) {
  return evaluate(item.calcs, calcName, { values: item.values, rank: 1, level, stats, conditional, ranged });
}

module.exports = { evaluate, spellValue, itemValue, byLevelBreakpoints, statValue };
