// LP-Gewinn und -Verlust pro Ranked-Spiel. Der Client speichert das nicht im Match-Verlauf:
// die App merkt sich den eigenen Rang vor dem Spiel und vergleicht ihn danach.
// Funktioniert nur für eigene Spiele, die mit laufender App gespielt wurden.
const fs = require('fs');

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);
const DIV = { IV: 0, III: 1, II: 2, I: 3 };
const QUEUE_TYPE = { 420: 'RANKED_SOLO_5x5', 440: 'RANKED_FLEX_SR' };
const MAX_ENTRIES = 300;

// Rang als eine Zahl, damit Auf- und Abstiege mitgerechnet werden (eine Division = 100 LP)
function score(e) {
  const tier = String(e?.tier || '').toUpperCase();
  const lp = e?.leaguePoints ?? e?.lp ?? 0;
  if (APEX.has(tier)) return TIERS.length * 400 + lp;
  const t = TIERS.indexOf(tier);
  if (t < 0) return null;
  return t * 400 + (DIV[String(e.division || '').toUpperCase()] ?? 0) * 100 + lp;
}

function entriesOf(stats) {
  const queues = stats?.queues || Object.values(stats?.queueMap || {});
  const out = {};
  for (const q of queues) {
    if (!Object.values(QUEUE_TYPE).includes(q.queueType)) continue;
    out[q.queueType] = { tier: q.tier, division: q.division, lp: q.leaguePoints ?? 0, games: (q.wins || 0) + (q.losses || 0) };
  }
  return out;
}

class LpTracker {
  constructor({ file = null } = {}) {
    this.file = file;
    this.before = null; // { gameId, queueId, entry }
    this.history = {};
    if (file) {
      try { this.history = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {}
    }
  }

  // Vor dem Spiel (Champ Select oder Spielbeginn): Rang in der Queue des Spiels merken
  start(gameId, queueId, stats) {
    const type = QUEUE_TYPE[queueId];
    if (!gameId || !type) return;
    if (this.before?.gameId === gameId) return;
    const entry = entriesOf(stats)[type];
    if (entry) this.before = { gameId, queueId, entry };
  }

  pending() {
    return Boolean(this.before) && !this.history[this.before.gameId];
  }

  // Nach dem Spiel: erst wenn die Zahl der Spiele gestiegen ist, ist der neue Rang da. true = erledigt
  settle(stats) {
    const b = this.before;
    if (!b || this.history[b.gameId]) return true;
    const after = entriesOf(stats)[QUEUE_TYPE[b.queueId]];
    if (!after || after.games <= b.entry.games) return false;
    const s0 = score(b.entry);
    const s1 = score({ ...after, leaguePoints: after.lp });
    if (s0 == null || s1 == null) return true;
    this.history[b.gameId] = {
      delta: s1 - s0, queueId: b.queueId, at: Date.now(),
      after: { tier: after.tier, division: after.division, lp: after.lp },
      promo: after.tier !== b.entry.tier || after.division !== b.entry.division ? (s1 > s0 ? 'up' : 'down') : null,
    };
    const ids = Object.keys(this.history);
    if (ids.length > MAX_ENTRIES) {
      ids.sort((x, y) => this.history[x].at - this.history[y].at);
      for (const id of ids.slice(0, ids.length - MAX_ENTRIES)) delete this.history[id];
    }
    if (this.file) {
      try { fs.writeFileSync(this.file, JSON.stringify(this.history)); } catch {}
    }
    this.before = null;
    return true;
  }

  get(gameId) {
    return this.history[gameId] || null;
  }
}

module.exports = { LpTracker, score, entriesOf, QUEUE_TYPE };
