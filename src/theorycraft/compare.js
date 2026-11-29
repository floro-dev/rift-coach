// Deeper Item Thinking – vergleicht zwei Items in festen Kampf-Szenarien und liefert ein JSON-Objekt
// (Schema: docs/DETAILS.de.md, Abschnitt "Deeper Item Thinking"). Alle Zahlen kommen aus sim.js.
const { simulate } = require('./sim');
const { PROFILES } = require('./stats');

const SCHEMA_VERSION = 1;
const TIE_PCT = 1; // unter 1 % Unterschied gilt als Gleichstand

// Szenarien wie in klassischen Theorycraft-Vergleichen
function scenarioList(combo) {
  const dummy = (n, mr = 30) => Array.from({ length: n }, () => ({ hp: PROFILES.dummy.hp, mr, armor: PROFILES.dummy.armor, bonusHp: PROFILES.dummy.bonusHp, immortal: true }));
  const one = (p) => [{ hp: p.hp, mr: p.mr, armor: p.armor, bonusHp: p.bonusHp }];
  return [
    { key: 'poke', label: `Poke (${combo.main} only)`, type: 'poke', targets: one(PROFILES.bruiser), profile: 'bruiser', opts: { only: combo.main } },
    { key: 'instance_r', label: 'Ultimate alone', type: 'poke', targets: one(PROFILES.bruiser), profile: 'bruiser', opts: { only: 'R' } },
    { key: 'combo_1t', label: 'Full combo, 1 target', type: 'combo', targets: one(PROFILES.bruiser), profile: 'bruiser', opts: {} },
    { key: 'rot1_2t', label: '1 rotation, 2 targets', type: 'rotations', rotations: 1, breakSeconds: 0, targets: dummy(2), profile: 'dummy', opts: {} },
    { key: 'rot3_2t_break0', label: '3 rotations, 2 targets, no break', type: 'rotations', rotations: 3, breakSeconds: 0, targets: dummy(2), profile: 'dummy', opts: {} },
    { key: 'rot3_2t_break6', label: '3 rotations, 2 targets, 6 s break', type: 'rotations', rotations: 3, breakSeconds: 6, targets: dummy(2), profile: 'dummy', opts: {} },
    { key: 'rot3_2t_break12', label: '3 rotations, 2 targets, 12 s break', type: 'rotations', rotations: 3, breakSeconds: 12, targets: dummy(2), profile: 'dummy', opts: {} },
    { key: 'rot1_4t', label: '1 rotation, 4 targets', type: 'rotations', rotations: 1, breakSeconds: 0, targets: dummy(4), profile: 'dummy', opts: {} },
    { key: 'rot2_4t', label: '2 rotations, 4 targets', type: 'rotations', rotations: 2, breakSeconds: 0, targets: dummy(4), profile: 'dummy', opts: {} },
  ];
}

const round1 = (v) => Math.round(v * 10) / 10;

// input:
//   kit, combo, level, champion { id, name }, position
//   baseItems: Item-Daten, die schon gekauft sind (z. B. Stiefel)
//   a, b: { item (Spieldaten), name, gold, spikeMinute? }
//   enemies: Zielprofile der echten Gegner (enemies.js), optional – nur in der Champ Select
function compareItems({ kit, combo, level = 11, champion = null, position = null, patch = null, baseItems = [], a, b, bonusAp = 0, runes = null, enemies = null }) {
  const run = (cand, sc) => simulate({
    kit, combo, level, bonusAp, runes,
    items: [cand.item, ...baseItems],
    targets: sc.targets,
    rotations: sc.rotations || 1,
    breakSeconds: sc.breakSeconds || 0,
    ...sc.opts,
  });

  const scenarios = scenarioList(combo).map((sc) => {
    const ra = run(a, sc);
    const rb = run(b, sc);
    const diff = ra.total - rb.total;
    const base = Math.max(1, Math.min(ra.total, rb.total));
    const diffPct = round1((Math.abs(diff) / base) * 100);
    const finite = sc.profile !== 'dummy';
    const itemShare = (r, cand) => Math.round(r.bySource[cand.name] || 0);
    return {
      key: sc.key,
      label: sc.label,
      type: sc.type,
      rotations: sc.rotations || 1,
      targets: sc.targets.length,
      breakSeconds: sc.breakSeconds || 0,
      target: { profile: sc.profile, hp: finite ? sc.targets[0].hp : null, mr: sc.targets[0].mr, armor: sc.targets[0].armor },
      damage: { a: ra.total, b: rb.total, diff, diffPct },
      itemDamage: { a: itemShare(ra, a), b: itemShare(rb, b) },
      kill: finite ? { a: ra.targets[0].dead, b: rb.targets[0].dead, hpLeftA: ra.targets[0].hpLeft, hpLeftB: rb.targets[0].hpLeft } : null,
      winner: diffPct < TIE_PCT ? 'tie' : diff > 0 ? 'a' : 'b',
      ranks: ra.ranks,
    };
  });

  // Kill-Schwellen: reicht der volle Combo gegen die Zielprofile?
  const breakpoints = ['squishy', 'bruiser', 'tank'].map((key) => {
    const p = PROFILES[key];
    const sc = { targets: [{ hp: p.hp, mr: p.mr, armor: p.armor, bonusHp: p.bonusHp }], opts: {} };
    const ra = run(a, sc);
    const rb = run(b, sc);
    return {
      profile: key, label: p.label, hp: p.hp, mr: p.mr, armor: p.armor,
      comboKillsA: ra.targets[0].dead, comboKillsB: rb.targets[0].dead,
      hpLeftA: ra.targets[0].hpLeft, hpLeftB: rb.targets[0].hpLeft,
    };
  });

  // Gegen die echten Gegner: voller Combo gegen jeden einzeln, Teamfight (2 Rotationen) gegen alle zusammen
  let vsEnemies = null;
  let teamfight = null;
  if (enemies?.length) {
    vsEnemies = enemies.map((e) => {
      const sc = { targets: [{ hp: e.hp, mr: e.mr, armor: e.armor, bonusHp: e.bonusHp }], opts: {} };
      const ra = run(a, sc);
      const rb = run(b, sc);
      return {
        champId: e.champId, label: e.label, group: e.group, hp: e.hp, mr: e.mr, armor: e.armor,
        comboKillsA: ra.targets[0].dead, comboKillsB: rb.targets[0].dead,
        hpLeftA: ra.targets[0].hpLeft, hpLeftB: rb.targets[0].hpLeft,
      };
    });
    const sc = { targets: enemies.map((e) => ({ hp: e.hp, mr: e.mr, armor: e.armor, bonusHp: e.bonusHp })), rotations: 2, breakSeconds: 0, opts: {} };
    const ra = run(a, sc);
    const rb = run(b, sc);
    const diff = ra.total - rb.total;
    const diffPct = round1((Math.abs(diff) / Math.max(1, Math.min(ra.total, rb.total))) * 100);
    teamfight = {
      label: `2 rotations vs all ${enemies.length} enemies`,
      targets: enemies.length,
      damage: { a: ra.total, b: rb.total, diff, diffPct },
      kills: { a: ra.targets.filter((t) => t.dead).length, b: rb.targets.filter((t) => t.dead).length },
      winner: diffPct < TIE_PCT ? 'tie' : diff > 0 ? 'a' : 'b',
    };
  }

  // Gold: Schaden pro 1000 Gold im vollen Combo (Trainingspuppe, damit der Tod des Ziels nicht deckelt)
  const comboDummy = { targets: [{ hp: PROFILES.dummy.hp, mr: PROFILES.bruiser.mr, armor: PROFILES.bruiser.armor, bonusHp: PROFILES.bruiser.bonusHp, immortal: true }], opts: {} };
  const da = run(a, comboDummy).total;
  const db = run(b, comboDummy).total;
  const gold = {
    a: a.gold ?? null,
    b: b.gold ?? null,
    diff: a.gold != null && b.gold != null ? a.gold - b.gold : null,
    damagePer1000: { a: a.gold ? Math.round((da / a.gold) * 1000) : null, b: b.gold ? Math.round((db / b.gold) * 1000) : null },
    spikeMinute: { a: a.spikeMinute ?? null, b: b.spikeMinute ?? null },
  };

  const winsWhen = {
    a: scenarios.filter((s) => s.winner === 'a').map((s) => ({ scenarioKey: s.key, text: s.label, diffPct: s.damage.diffPct })),
    b: scenarios.filter((s) => s.winner === 'b').map((s) => ({ scenarioKey: s.key, text: s.label, diffPct: s.damage.diffPct })),
  };

  const warnings = [];
  for (const [side, cand] of [['a', a], ['b', b]]) {
    if (cand.item.id === 4645) {
      const crit = scenarios.find((s) => s.key === 'combo_1t').itemDamage[side];
      if (crit < 60) warnings.push({ code: 'crit_low', item: side, text: `${cand.name} crit adds only ${crit} damage in the full combo: the target is rarely below 40% before your spells end.` });
    }
  }

  return {
    version: SCHEMA_VERSION,
    patch: patch || kit.patch || null,
    champion: champion || { name: kit.champion },
    damageProfile: combo.profile === 'ad' ? 'physical' : 'magic', // welche Resistenz zählt hauptsächlich
    position,
    context: {
      level, ranks: scenarios[0].ranks, enemyItems: enemies?.length ? enemies[0].items : null, items: baseItems.map((x) => x.id),
      runes: runes ? { keystone: runes.keystone || null, secondary: runes.secondary || [], shards: runes.shards || 0 } : null,
      assumptions: ['every spell hits', runes?.keystone ? 'keystone procs as soon as possible' : 'no runes or keystones', ...(combo.steps.some((st) => st.slot === 'auto') ? [] : ['no auto attacks']), ...(combo.profile === 'ad' ? ['1 Lethality = 1 armor penetration'] : []), ...(combo.assumptions || [])],
    },
    items: [
      { side: 'a', id: a.item.id, name: a.name, gold: a.gold ?? null, spikeMinute: a.spikeMinute ?? null },
      { side: 'b', id: b.item.id, name: b.name, gold: b.gold ?? null, spikeMinute: b.spikeMinute ?? null },
    ],
    scenarios: scenarios.map(({ ranks: _r, ...s }) => s),
    breakpoints,
    vsEnemies,
    teamfight,
    gold,
    winsWhen,
    warnings,
  };
}

module.exports = { compareItems, scenarioList, SCHEMA_VERSION };
