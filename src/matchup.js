// Matchup-Analyse: WANN ist ein Champion gegen einen anderen stark, und WIESO?
//
// Grundlage sind die lolalytics-Daten genau dieses Matchups (gewählter Rang und Region, aktueller Patch):
//   – Winrate nach Spiellänge (Spiele, die nach 0–15, 15–20, … 40+ Minuten enden)
//   – wie oft das eigene Team First Blood und den ersten Turm holt
//
// Wichtig für die Deutung: Spiele, die früh enden, gewinnt fast immer das Team, das früh vorne lag.
// Eine hohe Winrate in kurzen Spielen heißt deshalb "gewinnt die frühe Phase", eine steigende Kurve
// heißt "skaliert besser". Jede Aussage wird mit einem einfachen Signifikanztest geprüft. Bei zu
// wenigen Spielen sagt die App "offen" statt eine Richtung zu behaupten.
//
// Die Gründe (Reichweite, Mobilität, Kontrolle, Robustheit) kommen aus Riots eigenen Champion-Werten.
// Ein Grund wird nur genannt, wenn er zur gemessenen Richtung passt. Er ist eine Erklärung der Zahlen,
// kein Ersatz für sie.

const BUCKETS = ['0–15', '15–20', '20–25', '25–30', '30–35', '35–40', '40+'];
const PHASES = [
  { key: 'early', label: 'Early', range: '0–20 min', buckets: [1, 2] },
  { key: 'mid', label: 'Mid', range: '20–30 min', buckets: [3, 4] },
  { key: 'late', label: 'Late', range: '30+ min', buckets: [5, 6, 7] },
];
const LANE_POS = new Set(['top', 'middle', 'bottom', 'utility']);
const MELEE_RANGE = 350;

const round1 = (v) => Math.round(v * 10) / 10;
const de1 = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// z-Wert einer Winrate gegen 50 % (Normalnäherung). |z| ≥ 1,96 entspricht 95 % Sicherheit.
function zScore(wrPct, n) {
  if (!n) return 0;
  return (wrPct - 50) / (50 / Math.sqrt(n));
}

// 'pos' / 'neg' / 'even' plus Sicherheit: 'sicher' (95 %), 'tendenz' (80 %), 'offen'
function verdict(wrPct, n) {
  const z = zScore(wrPct, n);
  const sure = Math.abs(z) >= 1.96 ? 'sicher' : Math.abs(z) >= 1.28 ? 'tendenz' : 'offen';
  const side = sure === 'offen' ? 'even' : z > 0 ? 'pos' : 'neg';
  return { side, sure, z: round1(z) };
}

function phaseStats(vs) {
  const t = vs?.time;
  if (!t) return null;
  const buckets = BUCKETS.map((label, i) => {
    const n = t.time?.[i + 1] || 0;
    const w = t.timeWin?.[i + 1] || 0;
    return { label, n, wr: n ? round1((w / n) * 100) : null };
  });
  const phases = PHASES.map((p) => {
    const n = p.buckets.reduce((s, b) => s + (t.time?.[b] || 0), 0);
    const w = p.buckets.reduce((s, b) => s + (t.timeWin?.[b] || 0), 0);
    const wr = n ? round1((w / n) * 100) : null;
    return { key: p.key, label: p.label, range: p.range, n, wr, ...(n ? verdict(wr, n) : { side: 'even', sure: 'offen', z: 0 }) };
  });
  return { buckets, phases };
}

// [Anteil gesichert %, Winrate wenn gesichert, Anteil verloren %, Winrate wenn verloren]
function objectiveStats(vs) {
  const o = vs?.objective;
  const n = vs?.header?.n || 0;
  const one = (arr, label) => {
    if (!Array.isArray(arr) || arr[0] == null || !n) return null;
    return { label, rate: round1(arr[0]), winWith: round1(arr[1]), ...verdict(arr[0], n) };
  };
  return {
    firstBlood: one(o?.blood1, 'First Blood'),
    firstTower: one(o?.tower1, 'First Tower'),
  };
}

// Frühe Phase: Winrate in kurzen Spielen und First Blood zusammen betrachten.
function earlySide(phases, obj) {
  const early = phases?.find((p) => p.key === 'early');
  const votes = [early, obj?.firstBlood, obj?.firstTower].filter((x) => x && x.sure !== 'offen');
  const score = votes.reduce((s, x) => s + (x.side === 'pos' ? 1 : -1) * (x.sure === 'sicher' ? 2 : 1), 0);
  if (score >= 2) return 'pos';
  if (score <= -2) return 'neg';
  return 'even';
}

function attackType(trait, champ) {
  if (trait?.attackType) return trait.attackType;
  const range = champ?.range;
  return range ? (range <= MELEE_RANGE ? 'melee' : 'ranged') : null;
}

// ---------- Gründe ----------

function reasonsFor({ me, opp, meTrait, oppTrait, early, scaling, overall }) {
  const out = [];
  const add = (key, text, side) => out.push({ key, text, side });
  const mType = attackType(meTrait, me);
  const oType = attackType(oppTrait, opp);
  const mRange = me.range;
  const oRange = opp.range;
  const oAssassin = oppTrait?.roles?.includes('assassin');
  const mAssassin = meTrait?.roles?.includes('assassin');

  if (mType === 'ranged' && oType === 'melee') {
    if (early === 'pos') add('range', `Range: ${me.name} (${mRange}) can hit ${opp.name} (${oRange}) while farming before ${opp.name} gets close.`, 'pos');
    else if (early === 'neg' && (oppTrait?.mobility ?? 0) >= 3) add('mobility', `${opp.name} is very mobile and closes the range gap to ${me.name}. Early all-ins tend to go to ${opp.name}.`, 'neg');
    else if (early === 'neg' && (oppTrait?.durability ?? 0) >= 3) add('durability', `${opp.name} can take the poke and wins longer trades.`, 'neg');
    else if (early !== 'pos') add('range', `More range alone is not enough here: ${me.name} does not measurably win the early game against ${opp.name}.`, 'even');
  } else if (mType === 'melee' && oType === 'ranged') {
    if (early === 'neg') add('range', `Range: ${opp.name} (${oRange}) hits ${me.name} (${mRange}) while farming; ${me.name} has to close the distance first.`, 'neg');
    else if (early === 'pos' && (meTrait?.mobility ?? 0) >= 3) add('mobility', `${me.name} is very mobile and closes the range gap to ${opp.name}. Early all-ins tend to go to ${me.name}.`, 'pos');
    else if (early === 'pos' && (meTrait?.durability ?? 0) >= 3) add('durability', `${me.name} can take ${opp.name}'s poke and wins longer trades.`, 'pos');
  } else if (mType === 'ranged' && oType === 'ranged' && mRange && oRange && Math.abs(mRange - oRange) >= 75) {
    const longer = mRange > oRange ? 'pos' : 'neg';
    if (early === longer) {
      const [a, b] = longer === 'pos' ? [me, opp] : [opp, me];
      add('range', `More range: ${a.name} (${a.range}) can attack ${b.name} (${b.range}) from a safe distance.`, longer);
    }
  }

  if (overall === 'pos' && (meTrait?.control ?? 0) >= 3 && (oAssassin || oType === 'melee')) {
    add('control', `Lots of crowd control: ${me.name} can stop ${opp.name}'s engages.`, 'pos');
  }
  if (overall === 'neg' && (oppTrait?.control ?? 0) >= 3 && (mAssassin || mType === 'melee')) {
    add('control', `Lots of crowd control: ${opp.name} can stop ${me.name}'s engages.`, 'neg');
  }
  if (overall === 'pos' && (meTrait?.durability ?? 0) >= 3 && oAssassin) {
    add('durability', `Durable: ${opp.name}'s burst is rarely enough to kill ${me.name}.`, 'pos');
  }
  if (overall === 'neg' && (oppTrait?.durability ?? 0) >= 3 && mAssassin) {
    add('durability', `Durable: ${me.name}'s burst is rarely enough to kill ${opp.name}.`, 'neg');
  }

  if (scaling === 'up') add('scaling', `${me.name} scales better in this matchup: the advantage grows with items and game time.`, 'pos');
  if (scaling === 'down') add('scaling', `${me.name} is stronger early here and loses pressure later. ${opp.name} catches up over time.`, 'neg');
  return out.filter((r, i, a) => a.findIndex((x) => x.key === r.key) === i).slice(0, 4);
}

// ---------- Spielplan ----------

// laneTips: matchup-genaue Lane-Tipps sind da (lanetips.js) -> allgemeine Trade-Sätze entfallen
function planFor({ pos, me, opp, phases, early, obj, laneOverview, laneTips = false, ganks = false }) {
  const steps = [];
  const mid = phases.find((p) => p.key === 'mid');
  const late = phases.find((p) => p.key === 'late');
  const isJungle = pos === 'jungle';
  const isSupport = pos === 'utility';

  // Früh
  const e = [];
  if (isJungle) {
    if (early === 'pos') e.push(`You are stronger early than ${opp.name}: counter-jungling and river duels pay off.`, 'Gank early while your advantage is largest.');
    else if (early === 'neg') e.push(`${opp.name} is stronger early: avoid 1v1s and invades without help from your lanes.`, `Play on the side of the map where ${opp.name} is not, and ward your camps.`);
    else e.push('Even start: track where the enemy jungler starts and play on the opposite side.');
  } else if (isSupport) {
    if (early === 'pos') e.push('Your lane is stronger early: look for trades and engages from level 2.', 'Keep the enemy laners off the wave so your ADC gets ahead.');
    else if (early === 'neg') e.push('The enemies are stronger early: stay behind your minions and avoid early fights.', 'Ward the river and ask your jungler for help early.');
    else e.push('Even lane: watch the level 2 race and the enemy jungler.');
  } else {
    if (early === 'pos') e.push(...(laneTips ? [] : [`Play aggressively early: trade when ${opp.name} goes for last hits.`]), 'Push the wave and use the pressure for plates, dragons or grubs.');
    else if (early === 'neg') e.push('Farm safely: keep the wave near your tower and do not walk forward without vision.', laneTips ? 'Ask your jungler for help early.' : `Avoid long trades against ${opp.name} until your first item. Ask your jungler for help early.`);
    else e.push("Even lane: wave state and the enemy jungler's position decide it.");
  }
  if (obj?.firstBlood && (obj.firstBlood.sure === 'sicher' || (obj.firstBlood.sure === 'tendenz' && obj.firstBlood.side === early))) {
    e.push(`Your team gets first blood in ${de1(obj.firstBlood.rate)}% of games in this matchup.`);
  }
  steps.push({ phase: 'early', title: 'Early', range: '0–20 min', side: early, tips: e });

  // Mitte
  const m = [];
  if (mid.side === 'pos' && early === 'pos') m.push(isJungle ? 'Your advantage carries into the mid game: force dragons and Herald while you are stronger.' : 'Use your lead: roam to other lanes or push for dragons and Herald.');
  else if (mid.side === 'pos') m.push('The matchup turns in your favor in the mid game: play for dragons and Herald once your first items are done.');
  else if (mid.side === 'neg') m.push(`${opp.name} is stronger in the mid game: stay with your team and only go to side lanes with vision.`);
  else m.push('Mid game open: play for objectives with your team instead of single kills.');
  if (laneOverview?.length && isJungle && !ganks) { // mit Gank-Bewertung (ganks.js) stehen die Lanes dort
    const win = laneOverview.filter((l) => l.early === 'pos' && l.pos !== 'jungle').map((l) => l.ally.name);
    const lose = laneOverview.filter((l) => l.early === 'neg' && l.pos !== 'jungle').map((l) => l.ally.name);
    if (win.length) e.push(`Gank targets: ${win.join(', ')} wins early. A gank there quickly turns into a lead.`);
    if (lose.length) e.push(`Cover: ${lose.join(', ')} is behind early. Expect enemy ganks and dives there.`);
  }
  steps.push({ phase: 'mid', title: 'Mid', range: '20–30 min', side: mid.side, tips: m });

  // Spät
  const l = [];
  if (late.side === 'pos') l.push('Long games favor you: do not force risky fights; teamfights around Baron and Elder tend to go your way.');
  else if (late.side === 'neg') l.push(`${opp.name} gets stronger late: turn your lead into towers and objectives early and end before the game drags on.`);
  else l.push('Late game open: the better team composition decides it.');
  steps.push({ phase: 'late', title: 'Late', range: '30+ min', side: late.side, tips: l });
  return steps;
}

// ---------- Gesamtanalyse eines Matchups ----------

// input: { me, opp, pos, vs, meTrait, oppTrait, laneOverview }
//   vs: undefined = lädt · null = keine Daten · Daten von lolalytics (Matchup aus Sicht von "me")
function analyzeMatchup({ me, opp, pos, vs, meTrait, oppTrait, laneOverview = null, laneTips = false, ganks = false }) {
  if (!me || !opp) return { state: 'none' };
  if (vs === undefined) return { state: 'loading', me, opp };
  const n = vs?.header?.n || 0;
  if (!vs || n < 100) return { state: 'no-data', me, opp, games: n };

  const wr = vs.header.wr;
  const stats = phaseStats(vs);
  const obj = objectiveStats(vs);
  if (!stats) return { state: 'no-data', me, opp, games: n };

  const overall = { wr, n, delta2: vs.header.delta2 ?? null, ...verdict(wr, n) };
  const early = earlySide(stats.phases, obj);
  const ph = Object.fromEntries(stats.phases.map((p) => [p.key, p]));
  // Skalierung: Spät gegen Früh, nur wenn beide Phasen genug Spiele haben und der Unterschied deutlich ist.
  let scaling = null;
  if (ph.early.n >= 60 && ph.late.n >= 60) {
    const diff = ph.late.wr - ph.early.wr;
    const se = Math.sqrt(2500 / ph.early.n + 2500 / ph.late.n);
    if (diff / se >= 1.96 && diff >= 4) scaling = 'up';
    if (diff / se <= -1.96 && diff <= -4) scaling = 'down';
  }

  const reasons = reasonsFor({ me, opp, meTrait, oppTrait, early, scaling, overall: overall.side });
  const plan = planFor({ pos, me, opp, phases: stats.phases, early, obj, laneOverview, laneTips, ganks });
  const lane = LANE_POS.has(pos);

  // Kurzfazit in einem Satz
  const who = (side) => (side === 'pos' ? me.name : opp.name);
  let headline;
  if (early !== 'even' && ph.late.side !== 'even' && early !== ph.late.side) headline = `${who(early)} wins the early game, ${who(ph.late.side)} the late game.`;
  else if (overall.side !== 'even' && early !== 'even' && early !== overall.side) headline = `${who(overall.side)} wins the matchup overall, but ${who(early)} is stronger early.`;
  else if (overall.side !== 'even') headline = `${who(overall.side)} has the edge in this matchup${early !== 'even' && early === overall.side ? ', especially early' : ''}.`;
  else if (early !== 'even') headline = `Even overall, but ${who(early)} is stronger early.`;
  else headline = 'Even matchup: playstyle and team decide it.';

  return {
    state: 'ok', me, opp, pos, lane, overall, early, scaling, phases: stats.phases, buckets: stats.buckets,
    objectives: obj, reasons, plan, headline,
  };
}

// Kurzform für Karten und Lane-Übersicht
function matchupSummary(vs) {
  const n = vs?.header?.n || 0;
  if (!vs || n < 100) return null;
  const stats = phaseStats(vs);
  if (!stats) return null;
  const obj = objectiveStats(vs);
  return { wr: vs.header.wr, n, overall: verdict(vs.header.wr, n), early: earlySide(stats.phases, obj), phases: stats.phases };
}

module.exports = { analyzeMatchup, matchupSummary, phaseStats, objectiveStats, earlySide, verdict, zScore, reasonsFor, BUCKETS, PHASES };
