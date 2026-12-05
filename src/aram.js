// ARAM (Queue 450): Erkennung, Tierliste und Bank-Helfer. Reine Logik, Zahlen von lolalytics.
const { GRADES } = require('./tierlist');

const round1 = (x) => Math.round(x * 10) / 10;
const MIN_PREV_GAMES = 300; // wie auf Summoner's Rift: darunter ist der Vorpatch-Wert Zufall
const MIN_BENCH_GAMES = 300; // Bank-Vergleich nur mit genug ARAM-Spielen im Patch

// Nur normales ARAM; ARAM: Mayhem hat eigene Regeln und keine Daten bei lolalytics
function isAram(flow) {
  const q = flow?.gameData?.queue;
  if (!q) return false;
  return q.id === 450 || (q.gameMode === 'ARAM' && ![2400].includes(q.id));
}

// list/prev: lolalytics-Listen (TRANSFORM.list), pool: Set mit Champion-IDs aus dem Pool
function aramTierView(list, prev, champs, pool = new Set()) {
  if (!list?.champs) return null;
  const rows = [];
  for (const [id, c] of Object.entries(list.champs)) {
    const champ = champs[id];
    if (!champ || !(c.rank > 0) || c.wr == null) continue;
    const p = prev?.champs?.[id];
    rows.push({
      champ, pos: null, posName: 'ARAM',
      rank: c.rank, grade: c.grade || 0, gradeLabel: GRADES[c.grade] || null,
      wr: c.wr, pr: c.pr, games: c.games,
      trend: p && p.games >= MIN_PREV_GAMES && p.wr != null ? round1(c.wr - p.wr) : null,
      inPool: pool.has(Number(id)),
    });
  }
  rows.sort((a, b) => a.rank - b.rank);
  return { rows, avgWr: list.avgWr ?? null, analysed: list.analysed ?? null };
}

// Eigener Champion und Bank-Champions der ARAM-Champ-Select, nach ARAM-Winrate (ohne Daten: Reihenfolge der Bank)
function aramBench(session, list, champs) {
  const me = (session?.myTeam || []).find((m) => m.cellId === session.localPlayerCellId);
  const mine = me?.championId || 0;
  if (!mine || !champs[mine]) return null;
  const bench = [...new Set((session.benchChampions || []).map((b) => b.championId).concat(session.benchChampionIds || []))]; // ältere Clients schicken evtl. beide Felder
  const ids = [mine, ...bench.filter((id) => id !== mine)].filter((id) => champs[id]);
  const rows = ids.map((id) => {
    const raw = list?.champs?.[id];
    const c = raw && raw.rank > 0 && raw.games >= MIN_BENCH_GAMES ? raw : null; // sonst keine Zahl: lieber nichts als Zufall
    return { champ: champs[id], mine: id === mine, grade: c?.grade || 0, gradeLabel: GRADES[c?.grade] || null, wr: c?.wr ?? null, games: c?.games ?? null, best: false };
  });
  rows.sort((a, b) => (b.wr ?? -1) - (a.wr ?? -1));
  if (rows[0]?.wr != null) rows[0].best = true;
  return { mine, rows };
}

module.exports = { isAram, aramTierView, aramBench };
