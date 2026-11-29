// Combo-Skripte: welche Fähigkeit wann trifft, welche Formel zählt und wen sie trifft.
// Eine "Rotation" wirkt jede Fähigkeit, die gerade bereit ist, in der angegebenen Reihenfolge.
//   targets: 'one' (nur Hauptziel) | 'all' (alle Ziele im Szenario) | 'first-full' (Hauptziel voll, andere reduziert)
//   hits:    mehrere Treffer derselben Wirkung (Syndra R: eine Kugel pro Treffer)
//   delay:   Sekunden nach Beginn der Rotation

const COMBOS = {
  Syndra: {
    main: 'Q', // Poke / "eine Schadensinstanz"
    priority: 'QWE',
    steps: [
      { slot: 'Q', calc: 'TotalDamage', targets: 'all', delay: 0 },
      { slot: 'W', calc: 'ThrowDamage', targets: 'all', delay: 0.4 },
      { slot: 'E', calc: 'TotalDamage', targets: 'all', delay: 0.8 },
      // R schleudert alle Kugeln einzeln auf ein Ziel: 3 + liegende Kugeln (Annahme: 5 im vollen Combo)
      { slot: 'R', calc: 'DamageCalc', targets: 'one', delay: 1.2, hits: 5, hitGap: 0.08 },
    ],
    assumptions: ['R with 5 spheres', 'no Transcendent upgrades (stacks)'],
  },
  Orianna: {
    main: 'Q',
    priority: 'QWE',
    steps: [
      { slot: 'Q', calc: 'TotalDamage', reducedCalc: 'ReducedDamage', targets: 'first-full', delay: 0 },
      { slot: 'W', calc: 'TotalDamage', targets: 'all', delay: 0.5 },
      { slot: 'R', calc: 'TotalDamage', targets: 'all', delay: 0.9 },
      { slot: 'E', calc: 'TotalDamageTooltip', targets: 'all', delay: 1.3 },
    ],
    assumptions: ['E passes through all targets'],
  },
  Ahri: {
    main: 'Q',
    priority: 'QWE',
    steps: [
      { slot: 'E', calc: 'TotalDamage', targets: 'one', delay: 0 },
      { slot: 'Q', calc: 'TotalDamage', targets: 'all', delay: 0.3 },
      { slot: 'W', calc: 'SingleFireDamage', targets: 'one', delay: 0.5 },
      { slot: 'W', calc: 'MultiFireDamage', targets: 'one', delay: 0.7, hits: 2, hitGap: 0.15, sameCast: true },
      { slot: 'Q', calc: 'TotalDamage', targets: 'all', delay: 0.9, damageType: 'true', sameCast: true }, // Rückweg: True-Schaden
      { slot: 'R', calc: 'RCalculatedDamage', targets: 'all', delay: 1.2, hits: 3, hitGap: 0.7 },
    ],
    assumptions: ['all three W flames hit the main target', 'all three R dashes hit', 'Q hits on the way out and back'],
  },
  Lux: {
    main: 'E',
    priority: 'EQW',
    steps: [
      { slot: 'Q', calc: 'TotalDamageTT', targets: 'one', delay: 0 },
      { slot: 'E', calc: 'TotalDamageTT', targets: 'all', delay: 0.4 },
      { slot: 'R', calc: 'TotalDamage', targets: 'all', delay: 1.0 },
    ],
    assumptions: ['no Illumination procs (auto attacks)', 'Q roots one target'],
  },
  Viktor: {
    main: 'Q',
    priority: 'QEW',
    steps: [
      { slot: 'Q', calc: 'TotalMissileDamage', targets: 'one', delay: 0 },
      { slot: 'E', calc: 'LaserDamage', targets: 'all', delay: 0.3 },
      { slot: 'Q', calc: 'AttackTotalDMG', targets: 'one', delay: 0.6, sameCast: true }, // verstärkter Angriff nach Q (nur der Magieschaden)
      { slot: 'R', calc: 'InitialBurstDamage', targets: 'all', delay: 0.9 },
      { slot: 'E', calc: 'AftershockDamage', targets: 'all', delay: 1.3, sameCast: true },
      { slot: 'R', calc: 'SubsequentBurstDamage', targets: 'all', delay: 1.9, ticks: 'MaxTicks', tickGap: 1, perTick: true, sameCast: true },
    ],
    assumptions: ['empowered attack after Q counts its magic damage only', 'targets stay in Chaos Storm for all ticks'],
  },
  Veigar: {
    main: 'Q',
    priority: 'QWE',
    cdFrom: { W: 'BaseCooldown' },
    steps: [
      { slot: 'Q', calc: 'TotalDamage', targets: 'one', delay: 0 },
      { slot: 'W', calc: 'TotalDamage', targets: 'all', delay: 1.2 },
      { slot: 'R', calc: 'MinDamage', targets: 'one', delay: 1.6, execute: { perMissing: 1.5, max: 1 } }, // bis doppelt bei 66,7 % fehlendem Leben
    ],
    assumptions: ['no Phenomenal Evil stacks (add them as bonus AP)', 'E cage hits but deals no damage'],
  },
  Annie: {
    main: 'Q',
    priority: 'QWE',
    steps: [
      { slot: 'R', calc: 'InitialBurstDamage', targets: 'all', delay: 0 },
      { slot: 'W', calc: 'TotalDamage', targets: 'all', delay: 0.3 },
      { slot: 'Q', calc: 'TotalDamage', targets: 'one', delay: 0.6 },
      { slot: 'R', calc: 'TibbersAuraDamage', targets: 'all', delay: 1, ticks: 3, tickGap: 1, perTick: true, sameCast: true },
    ],
    assumptions: ['Tibbers: 3 s of burn aura, no Tibbers attacks'],
  },
  Xerath: {
    main: 'Q',
    priority: 'QWE',
    steps: [
      { slot: 'E', calc: 'TooltipTotalDamage', targets: 'one', delay: 0 },
      { slot: 'W', calc: 'SweetSpotTotalDamage', targets: 'all', delay: 0.8 },
      { slot: 'Q', calc: 'TooltipTotalDamage', targets: 'all', delay: 1.2 },
      { slot: 'R', calc: 'TooltipTotalDamage', targets: 'all', delay: 2.0, hitsFrom: 'NumberOfShots', ramp: 'RampDamageCalc', hitGap: 0.8 },
    ],
    assumptions: ['W hits with the center', 'every R shot hits'],
  },
  Vex: {
    main: 'Q',
    priority: 'QEW',
    steps: [
      { slot: 'R', calc: 'RDamageCalc', targets: 'one', delay: 0 },
      { slot: 'passive', label: 'Gloom', calc: 'GloomProcCalc', targets: 'one', delay: 0.3 }, // Gloom von R, verbraucht durch die nächste Fähigkeit
      { slot: 'R', calc: 'RecastDamageCalc', targets: 'one', delay: 0.6, sameCast: true },
      { slot: 'E', calc: 'EDamageCalc', targets: 'all', delay: 0.9 },
      { slot: 'Q', calc: 'QDamageCalc', targets: 'all', delay: 1.2 },
      { slot: 'W', calc: 'WDamageCalc', targets: 'all', delay: 1.5 },
    ],
    assumptions: ['one Gloom proc per fight', 'R recast hits'],
  },
  Malzahar: {
    main: 'Q',
    priority: 'EQW',
    steps: [
      { slot: 'E', calc: 'TotalDamage', targets: 'one', delay: 0, ticks: 8, tickGap: 0.5 },
      { slot: 'Q', calc: 'TotalDamageTooltip', targets: 'all', delay: 0.3 },
      { slot: 'R', calc: 'TotalDamageTooltip', targets: 'one', delay: 0.7, ticks: 'BeamDamageTicks', tickGap: 0.25 },
      { slot: 'R', targets: 'one', delay: 0.7, pctMaxHp: { base: 'MaxHealthDamage', ratio: 'MaxHealthRatio', duration: 'ZoneDuration' }, sameCast: true },
    ],
    assumptions: ['no Voidlings', 'target stays in the R zone for 5 s'],
  },
};

// ---------- Assassinen (Phase 5) ----------
// profile: 'ad' = physischer Schaden, Adaptive Force wird AD; ranged: Fernkämpfer (Item-Effekte schwächer)
// cycle: Fähigkeit, deren Abklingzeit eine Rotation bestimmt, wenn die Poke-Fähigkeit sehr kurz ist
Object.assign(COMBOS, {
  Zed: {
    main: 'Q',
    priority: 'QEW',
    profile: 'ad',
    steps: [
      // R markiert: nach 3 s 100 % AD plus ein Anteil des Schadens in der Zwischenzeit
      { slot: 'R', calc: 'RCalculatedDamage', targets: 'one', delay: 0, damageType: 'physical', mark: { amp: 'RDamageAmp', duration: 'RDeathMarkDuration' }, label: 'R (Death Mark)' },
      { slot: 'E', calc: 'TotalDamage', targets: 'all', delay: 0.5, damageType: 'physical' },
      { slot: 'W', targets: 'one', delay: 0.6, noDamage: true },
      { slot: 'Q', calc: 'TotalDamage', reducedCalc: 'PassThroughDamage', targets: 'first-full', delay: 0.8, damageType: 'physical' },
      // jeder Schatten wirft ein eigenes Q mit 60 %
      { slot: 'W', from: 'Q', calc: 'PassThroughDamage', targets: 'one', delay: 0.85, damageType: 'physical', sameCast: true, label: 'Q (W shadow)' },
      { slot: 'R', from: 'Q', calc: 'PassThroughDamage', targets: 'one', delay: 0.9, damageType: 'physical', sameCast: true, label: 'Q (R shadow)' },
      { slot: 'auto', delay: 1.2 },
      { slot: 'passive', calc: 'TotalDamage', targets: 'one', delay: 1.2, belowHp: 0.5, label: 'Passive' }, // % max. Leben, nur unter 50 %
      { slot: 'auto', delay: 2.0 },
    ],
    assumptions: ['shadow shurikens hit for 60%', 'E hits each target once', '2 auto attacks per rotation'],
  },
  Talon: {
    main: 'W',
    priority: 'WQE',
    profile: 'ad',
    steps: [
      { slot: 'W', calc: 'TotalInitialDamage', targets: 'all', delay: 0, damageType: 'physical' },
      { slot: 'Q', calc: 'LeapDamage', targets: 'one', delay: 0.4, damageType: 'physical' },
      { slot: 'W', calc: 'TotalReturnDamage', targets: 'all', delay: 0.7, damageType: 'physical', sameCast: true, label: 'W (return)' },
      { slot: 'R', calc: 'Damage', targets: 'all', delay: 0.8, damageType: 'physical' },
      { slot: 'auto', delay: 1.0 },
      // Blutung nach drei Fähigkeiten-Treffern und einem Angriff, über 2 s
      { slot: 'passive', calc: 'BleedDamage', targets: 'one', delay: 1.0, ticks: 4, tickGap: 0.5, damageType: 'physical', everyRotation: true, label: 'Passive (bleed)' },
      { slot: 'R', calc: 'Damage', targets: 'all', delay: 1.1, damageType: 'physical', sameCast: true, label: 'R (return)' },
      { slot: 'auto', delay: 1.8 },
    ],
    assumptions: ['Q from range (no crit)', 'R blades return on the next attack', '2 auto attacks per rotation'],
  },
  Khazix: {
    main: 'Q',
    priority: 'QWE',
    profile: 'ad',
    steps: [
      { slot: 'E', calc: 'TotalDamage', targets: 'all', delay: 0, damageType: 'physical' },
      { slot: 'Q', calc: 'BaseDamage', soloCalc: 'IsoDamage', targets: 'one', delay: 0.3, damageType: 'physical' },
      { slot: 'auto', delay: 0.5 },
      { slot: 'passive', calc: 'TotalDamage', targets: 'one', delay: 0.5, damageType: 'physical', label: 'Passive (Unseen Threat)' },
      { slot: 'W', calc: 'BaseDamage', targets: 'all', delay: 0.8, damageType: 'physical' },
      { slot: 'auto', delay: 1.3 },
    ],
    assumptions: ['Q counts as isolated only against a single target', 'no evolutions', 'passive once per fight', '2 auto attacks per rotation'],
  },
  Leblanc: {
    main: 'Q',
    priority: 'QWE',
    ranged: true,
    steps: [
      { slot: 'W', calc: 'TotalDamage', targets: 'all', delay: 0 },
      { slot: 'R', calc: 'RQ1Damage', targets: 'one', delay: 0.3, label: 'R (Mimic Q)' },
      { slot: 'Q', calc: 'Damage', targets: 'one', delay: 0.6 },
      { slot: 'R', calc: 'RQ2Damage', targets: 'one', delay: 0.7, sameCast: true, label: 'R (mark pop)' },
      { slot: 'E', calc: 'InitialDamage', targets: 'one', delay: 0.9 },
      { slot: 'Q', calc: 'MarkDamage', targets: 'one', delay: 1.0, sameCast: true, label: 'Q (mark pop)' },
      { slot: 'auto', delay: 1.3 },
      { slot: 'E', calc: 'DelayedDamage', targets: 'one', delay: 2.4, sameCast: true, label: 'E (root)' },
    ],
    assumptions: ['R mimics Q', 'every mark is popped', 'E chain holds 1.5 s', '1 auto attack per rotation'],
  },
  Diana: {
    main: 'Q',
    priority: 'QWE',
    steps: [
      { slot: 'Q', calc: 'TotalDamage', targets: 'all', delay: 0 },
      { slot: 'E', calc: 'TotalDamage', targets: 'one', delay: 0.6 },
      { slot: 'W', calc: 'TotalMaxDamage', targets: 'one', delay: 0.8 },
      { slot: 'auto', delay: 1.0 },
      { slot: 'auto', delay: 1.6 },
      { slot: 'R', calc: 'RExplosionDamage', perExtraTarget: 'RMultiHitAmplification', targets: 'all', delay: 2.0 },
      { slot: 'auto', delay: 2.2 },
      { slot: 'passive', calc: 'CleaveDamage', targets: 'all', delay: 2.2, everyRotation: true, label: 'Passive (3rd hit)' },
    ],
    assumptions: ['no E reset from Moonlight', 'all three W orbs hit the main target', 'R pulls every target', '3 auto attacks per rotation'],
  },
  Evelynn: {
    main: 'Q',
    priority: 'QEW',
    steps: [
      { slot: 'W', targets: 'one', delay: 0, noDamage: true, mrShredPct: { pct: 'MRShred', duration: 'ShredDuration' } },
      { slot: 'E', pctMaxHpCalc: 'PercentHealthEmpoweredTOOLTIP', flatFrom: 'EmpoweredDamage', targets: 'one', delay: 0.3 },
      { slot: 'Q', calc: 'MissileDamage', targets: 'one', delay: 0.6, hits: 4, hitGap: 0.3 },
      { slot: 'Q', calc: 'TotalBonusDamage', targets: 'one', delay: 0.7, hits: 3, hitGap: 0.4, sameCast: true, label: 'Q (bonus hits)' },
      { slot: 'auto', delay: 1.2 },
      { slot: 'R', calc: 'Damage', belowCalc: { threshold: 'CritTreshold', calc: 'CritDamage' }, targets: 'all', delay: 2.4 },
    ],
    assumptions: ['W charm lands before the combo (MR reduced)', 'E empowered from Demon Shade', 'Q: missile, 3 spikes and 3 bonus hits', '1 auto attack per rotation'],
  },
  Akali: {
    main: 'Q',
    cycle: 'E',
    priority: 'QEW',
    steps: [
      { slot: 'Q', calc: 'Damage', targets: 'all', delay: 0 },
      { slot: 'auto', delay: 0.4 },
      { slot: 'passive', calc: 'Damage', targets: 'one', delay: 0.4, everyRotation: true, label: 'Passive (ring)' },
      { slot: 'E', calc: 'E1Damage', targets: 'one', delay: 0.7 },
      { slot: 'E', calc: 'E2DamageCalc', targets: 'one', delay: 1.2, sameCast: true, label: 'E (recast)' },
      { slot: 'R', calc: 'Cast1Damage', targets: 'all', delay: 1.4 },
      { slot: 'Q', calc: 'Damage', targets: 'all', delay: 1.8 },
      { slot: 'auto', delay: 2.1 },
      // zweiter R-Teil nach 2,5 s: bis zu 3-facher Schaden, voll unter 30 % Leben
      { slot: 'R', calc: 'Cast2DamageMin', execute: { perMissing: 2 / 0.7, max: 2 }, targets: 'all', delay: 3.9, sameCast: true, label: 'R (second cast)' },
    ],
    assumptions: ['two Q casts per rotation (energy allows)', 'passive ring auto once per rotation', '2 auto attacks per rotation'],
  },
});

// Ränge der Fähigkeiten auf einem Level: R auf 6/11/16, die ersten drei Level je einmal Q/W/E,
// danach die Fähigkeit mit der höchsten Priorität zuerst maximieren (höchstens Rang 5, Rang ≤ ceil(level/2)).
function ranksAt(level, priority = 'QWE') {
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  const order = priority.split('');
  for (let lv = 1; lv <= level; lv++) {
    if (lv === 6 || lv === 11 || lv === 16) { ranks.R++; continue; }
    if (lv <= 3) { ranks[order[lv - 1]]++; continue; }
    const cap = Math.min(5, Math.ceil(lv / 2));
    const next = order.find((k) => ranks[k] < cap);
    if (next) ranks[next]++;
  }
  return ranks;
}

module.exports = { COMBOS, ranksAt };
