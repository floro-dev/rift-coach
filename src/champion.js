// Champion-Seite: alle aktuellen Infos zu einem Champion auf einer Lane, unabhängig von der Champ Select.
// Rein und ohne Netzwerk, damit testbar. Grundlage sind die lolalytics-Build-Daten des gewählten Rangs,
// Riots eigene Tipps (Data Dragon) und die Item-Rezepte (Einzelteile) aus Data Dragon.

const { phaseStats } = require('./matchup');

const POS_NAME = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };
const MIN_ITEM_GAMES = 100;
const MIN_COUNTER_GAMES = 300;

// Der Verlaufsgraph von lolalytics hat feste Rang-Gruppen. Welche passt zum gewählten Rang?
const GRAPH_GROUP = {
  all: 'all', iron: 'iron', bronze: 'bronze', silver: 'silver', gold: 'gold', gold_plus: 'gold',
  platinum: 'platinum', platinum_plus: 'platinum', emerald: 'emerald', emerald_plus: 'emerald',
};
const GRAPH_LABEL = { all: 'all ranks', iron: 'Iron', bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum', emerald: 'Emerald', diamond_plus: 'Diamond+' };

const round1 = (v) => Math.round(v * 10) / 10;
const de1 = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function itemRef(id, items) {
  const it = items?.[id];
  return it ? { id, name: it.name, icon: it.icon, gold: it.gold } : null;
}

// Einzelteile eines Items, eine Ebene tief, mit deren eigenen Einzelteilen (z. B. Verlorenes Kapitel).
function components(id, items) {
  const it = items?.[id];
  if (!it?.from?.length) return [];
  return it.from.map((cid) => {
    const c = itemRef(cid, items);
    if (!c) return null;
    return { ...c, parts: (items[cid]?.from || []).map((x) => itemRef(x, items)).filter(Boolean) };
  }).filter(Boolean);
}

function buildOrder(order, items) {
  if (!order) return null;
  const opts = (list) => (list || []).filter((x) => x.n >= MIN_ITEM_GAMES && items?.[x.id]).map((x) => ({ ...itemRef(x.id, items), wr: x.wr, pr: x.pr, n: x.n, min: x.min }));
  const steps = [
    { key: 'item1', label: '1st item', options: opts(order.item1).slice(0, 3) },
    { key: 'item2', label: '2nd item', options: opts(order.item2).slice(0, 3) },
    { key: 'item3', label: '3rd item', options: opts(order.item3).slice(0, 3) },
  ].filter((s) => s.options.length);
  // Beim ersten Item zusätzlich: welche Einzelteile zuerst kaufen
  if (steps[0]) steps[0].options = steps[0].options.map((o, i) => (i === 0 ? { ...o, components: components(o.id, items) } : o));
  return {
    start: (order.start || []).filter((s) => s.n >= MIN_ITEM_GAMES).map((s) => {
      // gleiche Items zusammenfassen: 1056_2003_2003 -> Ring, Trank ×2
      const counts = new Map();
      for (const id of s.ids) counts.set(id, (counts.get(id) || 0) + 1);
      return { items: [...counts].map(([id, count]) => ({ ...itemRef(id, items), count })).filter((x) => x.id), wr: s.wr, pr: s.pr, n: s.n };
    }).slice(0, 2),
    // Frühe Käufe bis 10 min, nach Häufigkeit (pr kann über 100 % liegen: mehrfach gekauft)
    early: opts(order.early).filter((x) => !items[x.id]?.from?.length || (items[x.id]?.gold ?? 9999) < 1400).slice(0, 6),
    steps,
    boots: opts(order.boots).filter((x) => x.id !== 1001).slice(0, 2),
  };
}

function skillView(skills, priorityList, detail) {
  if (!skills?.order) return null;
  const keys = skills.order.split('').map((d) => 'QWER'[Number(d) - 1]).filter(Boolean);
  const spell = (k) => detail?.spells?.find((s) => s.key === k) || { key: k, name: k, icon: null };
  return {
    order: keys, // Skill je Level ab Level 1
    orderWr: skills.orderWr,
    orderN: skills.orderN,
    priority: (skills.priority || '').split('').map(spell),
    priorityWr: skills.priorityWr,
    priorityN: skills.priorityN,
    spells: ['Q', 'W', 'E', 'R'].map(spell),
    alternatives: (priorityList || []).slice(1, 3).filter((p) => p.n >= MIN_ITEM_GAMES),
  };
}

function counterView(rows, champs) {
  const list = (rows || [])
    .filter((r) => r[5] >= MIN_COUNTER_GAMES && champs[r[0]])
    .map((r) => ({ champ: champs[r[0]], wr: round1(r[1]), d2: round1(r[3]), n: r[5] }));
  return {
    strong: [...list].sort((a, b) => b.d2 - a.d2).filter((x) => x.d2 > 0.5).slice(0, 5),
    weak: [...list].sort((a, b) => a.d2 - b.d2).filter((x) => x.d2 < -0.5).slice(0, 5),
  };
}

// ---------- Fortgeschrittene Tipps aus den Zahlen ----------
// Keine Grundlagen, sondern das, was die Statistik über diesen Champion verrät: wie stark er vom frühen
// Vorsprung abhängt, welche weniger gespielten Runen/Items/Zauber messbar besser abschneiden, welche frühen
// Käufe mit Siegen einhergehen. Jede Vergleichsaussage wird auf Signifikanz geprüft (95 %).

const fmtN = (n) => Math.round(n).toLocaleString('en-US');
const pts = (d) => `${d > 0 ? '+' : ''}${de1(d)} pts`;

// Unterschied zweier Winrates (in Prozentpunkten) mit z-Wert
function compare(a, b) {
  const d = a.wr - b.wr;
  const se = Math.sqrt(2500 / a.n + 2500 / b.n);
  return { d, z: d / se };
}
const better = (alt, base, minN) => {
  if (!alt || !base || alt.n < minN || base.n < minN) return null;
  const c = compare(alt, base);
  return c.z >= 1.96 && c.d >= 0.8 ? c : null;
};

function advancedTips(build, champ, { items, runeData, spells }) {
  const tips = [];
  const add = (cat, text, weight) => tips.push({ cat, text, weight });
  const name = champ.name;
  const wr = build.header?.wr;
  const o = build.order || {};
  const itemName = (id) => items?.[id]?.name || `Item ${id}`;
  const known = (x) => !items || Boolean(items[x.id]); // unbekannte IDs (z. B. ARAM-Sonderitems) nie in einem Tipp

  // Schneeball-Abhängigkeit: Winrate mit und ohne First Blood / ersten Turm
  const fb = build.objective?.blood1;
  if (fb && fb[1] != null && fb[3] != null) {
    const swing = fb[1] - fb[3];
    if (swing >= 18) add('Snowball', `${name} is very snowball-dependent: ${de1(fb[1])}% win rate when your team draws first blood, ${de1(fb[3])}% when it doesn't (${pts(swing)}; most champions sit around 15). Prioritise lane priority and early skirmishes with your jungler, and don't give up early kills for free.`, 3);
    else if (swing <= 11) add('Snowball', `${name} barely depends on first blood: ${de1(fb[1])}% with it, ${de1(fb[3])}% without (${pts(swing)}; most champions sit around 15). Losing an early fight is not decisive – avoid coin-flip all-ins and play for your scaling.`, 3);
  }
  const ft = build.objective?.tower1;
  if (ft && ft[1] != null && ft[3] != null) {
    const swing = ft[1] - ft[3];
    if (swing >= 42) add('Objectives', `First tower decides a lot for ${name}: ${de1(ft[1])}% with it vs ${de1(ft[3])}% without (${pts(swing)}). Rotate to take the first plate gold and tower instead of farming side waves.`, 2);
  }

  // Schlüsselrunen: weniger gespielte, aber messbar bessere Alternativen
  const keystones = new Set((runeData?.styles || []).flatMap((s) => s.slots.filter((x) => x.type === 'kKeyStone').flatMap((x) => x.perks)));
  const ks = Object.entries(build.perks || {})
    .filter(([id, p]) => keystones.has(Number(id)) && p.pr >= 2 && p.n >= 300)
    .map(([id, p]) => ({ id: Number(id), ...p }))
    .sort((a, b) => b.pr - a.pr);
  if (ks.length >= 2) {
    const top = ks[0];
    for (const alt of ks.slice(1)) {
      const c = better(alt, top, 500);
      if (c) {
        add('Runes', `Underrated keystone: ${runeData.perks[alt.id]?.name} wins ${de1(alt.wr)}% in ${fmtN(alt.n)} games (${de1(alt.pr)}% pick) vs ${de1(top.wr)}% for the standard ${runeData.perks[top.id]?.name} (${pts(c.d)}).`, 2 + c.z / 4);
        break;
      }
    }
  }

  // Erstes Item: bessere Alternative zum Standard?
  const first = (o.item1 || []).filter((x) => x.n >= 1000 && known(x));
  if (first.length >= 2) {
    const c = better(first[1], first[0], 1000) || (first[2] && better(first[2], first[0], 1000));
    const alt = c && (better(first[1], first[0], 1000) ? first[1] : first[2]);
    if (c) add('Items', `First item: ${itemName(alt.id)} wins ${de1(alt.wr)}% (${de1(alt.pr)}% rush it) vs ${de1(first[0].wr)}% for the standard ${itemName(first[0].id)} (${pts(c.d)}).${alt.min && first[0].min ? ` It completes around minute ${Math.round(alt.min)} vs ${Math.round(first[0].min)}.` : ''}`, 2 + c.z / 4);
  }

  // Frühe Käufe, die deutlich mit Siegen oder Niederlagen einhergehen
  if (wr != null) {
    // Tränke, Wards und Start-Items sagen nichts aus: die kauft fast jeder.
    const starters = new Set((o.start || []).flatMap((s) => s.ids));
    const consumable = new Set([2003, 2031, 2033, 2055, 2010, 2138, 2139, 2140, 3340, 3363, 3364]);
    const early = (o.early || [])
      .filter((x) => x.pr >= 10 && x.n >= 2000 && !starters.has(x.id) && !consumable.has(x.id) && known(x))
      .map((x) => ({ ...x, d: x.wr - wr }));
    const good = early.filter((x) => x.d >= 1.5).sort((a, b) => b.d - a.d)[0];
    const bad = early.filter((x) => x.d <= -1.5).sort((a, b) => a.d - b.d)[0];
    if (good) add('Early game', `Players who buy ${itemName(good.id)} before minute 10 win ${de1(good.wr)}% (overall ${de1(wr)}%, ${pts(good.d)}; bought in ${Math.round(Math.min(good.pr, 100))}% of games).`, 1.5);
    if (bad) add('Early game', `Buying ${itemName(bad.id)} before minute 10 goes with only ${de1(bad.wr)}% (${pts(bad.d)}). Usually it is a sign of a bad start – try not to need it.`, 1.2);
  }

  // Beschwörerzauber
  const sp = (o.spells || []).filter((x) => x.n >= 500);
  if (sp.length >= 2) {
    const c = better(sp[1], sp[0], 500);
    const nm = (s) => s.ids.map((id) => spells?.[id]?.name || id).join(' + ');
    if (c) add('Spells', `${nm(sp[1])} wins ${de1(sp[1].wr)}% (${de1(sp[1].pr)}% pick) vs ${de1(sp[0].wr)}% for ${nm(sp[0])} (${pts(c.d)}).`, 1.5 + c.z / 4);
  }

  // Skill-Reihenfolge
  const pr = (o.skillPriority || []).filter((x) => x.n >= 500);
  if (pr.length >= 2) {
    const c = better(pr[1], pr[0], 500);
    if (c) add('Skills', `Maxing ${pr[1].id.split('').join(' > ')} wins ${de1(pr[1].wr)}% (${de1(pr[1].pr)}% do it) vs ${de1(pr[0].wr)}% for the usual ${pr[0].id.split('').join(' > ')} (${pts(c.d)}).`, 1.5 + c.z / 4);
  }

  // Schuhe
  const bt = (o.boots || []).filter((x) => x.n >= 1000 && x.id !== 1001 && known(x));
  if (bt.length >= 2) {
    const c = better(bt[1], bt[0], 1000);
    if (c) add('Items', `Boots: ${itemName(bt[1].id)} wins ${de1(bt[1].wr)}% vs ${de1(bt[0].wr)}% for ${itemName(bt[0].id)} (${pts(c.d)}).`, 1.2 + c.z / 4);
  }

  return tips.sort((a, b) => b.weight - a.weight).slice(0, 7).map(({ weight, ...t }) => t);
}

// Tipps aus den Zahlen: Stärke nach Spiellänge, Schadensart.
function dataTips(build, champ) {
  const tips = [];
  const ph = build?.time ? phaseStats(build).phases : null;
  const push = tips.push.bind(tips);
  tips.push = (text) => push({ cat: /damage/i.test(text) ? 'Itemization' : 'Power curve', text });
  if (ph) {
    const early = ph.find((p) => p.key === 'early');
    const late = ph.find((p) => p.key === 'late');
    if (early.sure !== 'offen' && late.sure !== 'offen' && early.side !== late.side) {
      tips.push(early.side === 'pos'
        ? `${champ.name} wins short games more often (${de1(early.wr)}% under 20 min) than long ones (${de1(late.wr)}% after 30 min): apply early pressure and close the game.`
        : `${champ.name} gets stronger over time (${de1(early.wr)}% under 20 min, ${de1(late.wr)}% after 30 min): play safe early, the advantage is in the late game.`);
    } else if (late.side === 'pos' && late.sure === 'sicher') {
      tips.push(`${champ.name} is especially strong in long games (${de1(late.wr)}% after 30 min).`);
    } else if (early.side === 'pos' && early.sure === 'sicher') {
      tips.push(`${champ.name} is especially strong in short games (${de1(early.wr)}% under 20 min).`);
    }
  }
  const d = build?.header?.damage;
  if (d) {
    if (d.magic >= 0.7) tips.push(`Almost all magic damage (${Math.round(d.magic * 100)}%): enemies build magic resist against ${champ.name}.`);
    else if (d.physical >= 0.7) tips.push(`Almost all physical damage (${Math.round(d.physical * 100)}%): enemies build armor against ${champ.name}.`);
    if (d.true >= 0.2) tips.push(`Lots of true damage (${Math.round(d.true * 100)}%): armor and magic resist help little against it.`);
  }
  return { tips, phases: ph };
}

function graphView(graph, tier) {
  if (!graph?.dates?.length) return null;
  const want = GRAPH_GROUP[tier] || 'diamond_plus';
  const key = graph.wr[want] ? want : graph.wr.all ? 'all' : Object.keys(graph.wr)[0];
  const wr = graph.wr[key] || [];
  if (wr.length < 3) return null;
  return {
    dates: graph.dates,
    wr,
    pr: graph.pr?.[key] || [],
    group: key,
    label: GRAPH_LABEL[key] || key,
    exact: key === want && !!GRAPH_GROUP[tier],
  };
}

// input: { champ, pos, lanes, build, detail, runes, items, champs, tier }
//   build: undefined = lädt · null = keine Daten
function championView({ champ, pos, lanes, build, detail, runes, items, champs, tier, runeData = null, spells = null }) {
  if (!champ) return { state: 'none' };
  const base = { champ, pos, posName: POS_NAME[pos] || '', lanes, runes, detail: detail || null };
  if (build === undefined) return { ...base, state: 'loading' };
  if (!build || !build.header?.n) return { ...base, state: 'no-data' };
  const h = build.header;
  const dt = dataTips(build, champ);
  return {
    ...base,
    state: 'ok',
    stats: { wr: h.wr, pr: h.pr, br: h.br, n: h.n, avgWr: build.avgWr, rank: build.rank, rankTotal: build.rankTotal, grade: build.tierGrade },
    graph: graphView(build.graph, tier),
    order: buildOrder(build.order, items),
    skills: skillView(build.skills, build.order?.skillPriority, detail),
    spells: (build.order?.spells || []).filter((s) => s.n >= MIN_ITEM_GAMES).slice(0, 2),
    counters: counterView(build.enemy?.[pos], champs),
    phases: dt.phases,
    dataTips: [...advancedTips(build, champ, { items, runeData, spells }), ...dt.tips],
    damage: h.damage,
  };
}

module.exports = { championView, buildOrder, components, skillView, counterView, graphView, dataTips, advancedTips };
