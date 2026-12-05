// Coach: Stärken und Schwächen über die letzten eigenen Ranked-Spiele (Solo/Duo und Flex), gesamt und pro Lane.
// Jedes Spiel wird einmal aus dem Client geladen (Match + Timeline), auf wenige Werte verdichtet und auf der
// Festplatte gemerkt. Verglichen wird vor allem mit dem direkten Lane-Gegner: Er spielt im selben Rang,
// deshalb braucht es keine fremden Durchschnittswerte.
const fs = require('fs');
const { fromMatch } = require('./recap');

const SUMMARY_VERSION = 1;
const MAX_STORED = 200;
const round1 = (v) => Math.round(v * 10) / 10;

// ---------- ein Spiel verdichten ----------

function summarizeGame(game, timeline, { mePuuid, champs }) {
  const r = fromMatch(game, timeline, { mePuuid, champs, items: null, spells: null });
  if (!r || !r.hasMe) return null;
  const allies = r.teams[0].players;
  const enemies = r.teams[1].players;
  const me = allies.find((p) => p.isMe);
  if (!me) return null;
  const opp = me.pos ? enemies.find((p) => p.pos === me.pos) : null;
  const durMin = Math.max(1, r.duration / 60);
  // Tode vor Minute 15 aus den Ereignissen der Timeline
  let deaths15 = null;
  if (timeline?.frames?.length) {
    const pid = (game.participantIdentities || []).find((x) => x.player?.puuid === mePuuid)?.participantId;
    deaths15 = 0;
    for (const f of timeline.frames) {
      for (const e of f.events || []) {
        if (e.type === 'CHAMPION_KILL' && e.victimId === pid && (e.timestamp || 0) < 15 * 60000) deaths15++;
      }
    }
  }
  const team15 = r.goldCurve?.find((x) => x.t === 15)?.v ?? null;
  return {
    v: SUMMARY_VERSION, puuid: mePuuid || null,
    gameId: r.gameId, at: r.at, queueId: r.queueId, duration: r.duration, win: me.win,
    champId: me.champ?.id ?? null, pos: me.pos || null, oppChampId: opp?.champ?.id ?? null,
    k: me.k, d: me.d, a: me.a, kda: me.kda, csm: me.csm, kp: me.kp, dmgShare: me.dmgShare,
    visionPm: round1(me.vision / durMin),
    visionDiff: opp ? me.vision - opp.vision : null,
    gold10: me.vs?.gold10 ?? null, gold15: me.vs?.gold15 ?? null, cs10: me.vs?.cs10 ?? null,
    team15, deaths15,
  };
}

// ---------- Auswertung ----------

const KP_TARGET = { top: 45, jungle: 60, middle: 55, bottom: 55, utility: 60 };
const DMG_TARGET = { top: 23, jungle: 18, middle: 26, bottom: 26, utility: 10 };
const POS_NAME = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };

// good/bad: Schwellen; higher = höhere Werte sind besser. Ab wie vielen Spielen eine Aussage zählt: minGames
const METRICS = [
  {
    key: 'lane', label: 'Gold vs lane opponent at 15', unit: 'gold', higher: true, good: 250, bad: -250, minGames: 4,
    value: (g) => g.gold15,
    detail: (gs) => `ahead in ${gs.filter((g) => g.gold15 > 0).length} of ${gs.length} games`,
    praise: 'You usually win your lane. Use the lead: push and move to the next objective before the enemy can answer.',
    tip: 'You fall behind in lane by 15 minutes. Trade only when your wave is bigger, ward the river before your opponent\'s jungler can arrive, and recall with enough gold for a component.',
  },
  {
    key: 'cs', label: 'CS vs lane opponent at 10', unit: 'CS', higher: true, good: 5, bad: -5, minGames: 4, skip: (g) => g.pos === 'utility',
    value: (g) => g.cs10,
    detail: (gs) => `${round1(gs.reduce((s, g) => s + g.csm, 0) / gs.length)} CS per minute over the whole game`,
    praise: 'Your early farming is strong: you have more CS at 10 minutes than your lane opponent.',
    tip: 'You miss farm in the first 10 minutes. Focus on last hits under your tower, and do not give up waves for small trades. Around 80 CS at 10 minutes is a good goal.',
  },
  {
    key: 'early', label: 'Deaths before 15 min', unit: '', higher: false, good: 0.8, bad: 1.6, minGames: 4,
    value: (g) => g.deaths15,
    detail: (gs) => `${gs.filter((g) => g.deaths15 >= 2).length} of ${gs.length} games with 2 or more early deaths`,
    praise: 'You rarely die early. Safe laning keeps your gold and experience lead.',
    tip: 'You die often before 15 minutes. Keep track of the enemy jungler, play near your tower when the river is unwarded, and keep your summoner spells for real danger.',
  },
  {
    key: 'deaths', label: 'Deaths per game', unit: '', higher: false, good: 4.5, bad: 7, minGames: 4,
    value: (g) => g.d,
    detail: (gs) => `KDA ${round1(gs.reduce((s, g) => s + g.kda, 0) / gs.length)}`,
    praise: 'You die little over the whole game. That keeps your team in fights and stops the enemy from snowballing.',
    tip: 'You die a lot over the whole game. Before you walk into the fog, check where the enemy carries are, and stop farming side lanes alone when they are missing from the map.',
  },
  {
    key: 'kp', label: 'Kill participation', unit: '%', higher: true, good: 5, bad: -8, minGames: 4, relative: (g) => KP_TARGET[g.pos] ?? 55,
    value: (g) => g.kp,
    detail: (gs) => `target for your roles: about ${Math.round(gs.reduce((s, g) => s + (KP_TARGET[g.pos] ?? 55), 0) / gs.length)}%`,
    praise: 'You are part of most kills. You show up where your team fights.',
    tip: 'You join few of your team\'s kills. Watch the minimap and move when your team fights over dragon, Herald or a tower, especially after you push your wave.',
  },
  {
    key: 'dmg', label: 'Damage share', unit: '%', higher: true, good: 3, bad: -4, minGames: 4, relative: (g) => DMG_TARGET[g.pos] ?? 22, skip: (g) => g.pos === 'utility',
    value: (g) => g.dmgShare,
    detail: (gs) => `target for your roles: about ${Math.round(gs.reduce((s, g) => s + (DMG_TARGET[g.pos] ?? 22), 0) / gs.length)}%`,
    praise: 'You deal a big share of your team\'s damage to champions.',
    tip: 'Your share of the team\'s damage is low for your role. In fights, look for safe damage on whoever is in range instead of waiting for the perfect target.',
  },
  {
    key: 'vision', label: 'Vision vs lane opponent', unit: '', higher: true, good: 4, bad: -4, minGames: 4,
    value: (g) => g.visionDiff,
    detail: (gs) => `${round1(gs.reduce((s, g) => s + g.visionPm, 0) / gs.length)} vision score per minute`,
    praise: 'You have more vision than your lane opponent. That makes ganks and objectives safer for your team.',
    tip: 'Your vision score is lower than your lane opponent\'s. Buy a Control Ward on every recall, use your trinket on cooldown, and clear wards before dragon and Baron.',
  },
];

function rateMetric(m, games) {
  const gs = games.filter((g) => !m.skip?.(g) && m.value(g) != null);
  if (gs.length < m.minGames) return { key: m.key, label: m.label, rating: null, games: gs.length };
  const avg = gs.reduce((s, g) => s + m.value(g), 0) / gs.length;
  const diff = m.relative ? gs.reduce((s, g) => s + (m.value(g) - m.relative(g)), 0) / gs.length : avg;
  const good = m.higher ? diff >= m.good : diff <= m.good;
  const bad = m.higher ? diff <= m.bad : diff >= m.bad;
  // wie weit über die Schwelle hinaus (für die Reihenfolge der Stärken und Schwächen)
  const span = Math.abs(m.good - m.bad) || 1;
  const strength = m.higher ? (diff - m.good) / span : (m.good - diff) / span;
  const weakness = m.higher ? (m.bad - diff) / span : (diff - m.bad) / span;
  return {
    key: m.key, label: m.label, unit: m.unit, value: round1(avg), signed: ['lane', 'cs', 'vision'].includes(m.key), // Differenz zum Lane-Gegner
    rating: good ? 'good' : bad ? 'bad' : 'ok', games: gs.length, detail: m.detail(gs),
    text: good ? m.praise : bad ? m.tip : null, order: good ? strength : bad ? weakness : 0,
  };
}

// Leads in Siege umwandeln: Team mit ≥ 1500 Gold vorne bei 15 min
function closing(games) {
  const ahead = games.filter((g) => g.team15 != null && g.team15 >= 1500);
  const behind = games.filter((g) => g.team15 != null && g.team15 <= -1500);
  const out = [];
  if (ahead.length >= 3) {
    const wr = Math.round((ahead.filter((g) => g.win).length / ahead.length) * 100);
    out.push({
      key: 'closing', label: 'Wins when your team is ahead at 15', unit: '%', value: wr, games: ahead.length,
      detail: `${ahead.filter((g) => g.win).length} of ${ahead.length} games with 1.5k+ gold lead`,
      rating: wr >= 80 ? 'good' : wr <= 60 ? 'bad' : 'ok',
      text: wr >= 80 ? 'You close out games well once your team is ahead.' : wr <= 60 ? 'Your team loses too many games it leads at 15 minutes. After a lead, group for dragon, Herald and towers instead of splitting up, and do not chase kills into the fog.' : null,
      order: wr >= 80 ? (wr - 80) / 20 : (60 - wr) / 20,
    });
  }
  if (behind.length >= 3) {
    const wr = Math.round((behind.filter((g) => g.win).length / behind.length) * 100);
    out.push({
      key: 'comeback', label: 'Wins when your team is behind at 15', unit: '%', value: wr, games: behind.length,
      detail: `${behind.filter((g) => g.win).length} of ${behind.length} games with 1.5k+ gold deficit`,
      rating: wr >= 35 ? 'good' : 'ok',
      text: wr >= 35 ? 'You often turn around games your team was losing. Patience pays off: you wait for the enemy\'s mistakes.' : null,
      order: (wr - 35) / 30,
    });
  }
  return out;
}

function coachView(summaries, { champs, role = null }) {
  const games = summaries.filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
  const n = games.length;
  if (!n) return { state: 'empty', games: 0 };
  const wins = games.filter((g) => g.win).length;
  const avg = (f) => {
    const v = games.map(f).filter((x) => x != null);
    return v.length ? round1(v.reduce((s, x) => s + x, 0) / v.length) : null;
  };
  const roleCount = {};
  for (const g of games) if (g.pos) roleCount[g.pos] = (roleCount[g.pos] || 0) + 1;
  const mainRole = Object.entries(roleCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  const metrics = [...METRICS.map((m) => rateMetric(m, games)), ...closing(games)].filter((m) => m.rating);
  const strengths = metrics.filter((m) => m.rating === 'good').sort((a, b) => b.order - a.order);
  const weaknesses = metrics.filter((m) => m.rating === 'bad').sort((a, b) => b.order - a.order);

  const byChamp = new Map();
  for (const g of games) {
    if (!g.champId) continue;
    const e = byChamp.get(g.champId) || { champ: champs[g.champId] || null, games: 0, wins: 0, kda: 0, gold15: [], d: 0 };
    e.games++;
    if (g.win) e.wins++;
    e.kda += g.kda;
    e.d += g.d;
    if (g.gold15 != null) e.gold15.push(g.gold15);
    byChamp.set(g.champId, e);
  }
  const champions = [...byChamp.values()].filter((e) => e.champ).map((e) => ({
    champ: e.champ, games: e.games, wins: e.wins, wr: Math.round((e.wins / e.games) * 100), kda: round1(e.kda / e.games),
    gold15: e.gold15.length ? Math.round(e.gold15.reduce((s, x) => s + x, 0) / e.gold15.length) : null,
  })).sort((a, b) => b.games - a.games || b.wr - a.wr);

  return {
    state: 'ok',
    role, roleName: POS_NAME[role] || null,
    games: n, wins, wr: Math.round((wins / n) * 100),
    mainRole, mainRoleName: POS_NAME[mainRole] || null, roles: Object.entries(roleCount).map(([pos, c]) => ({ pos, name: POS_NAME[pos], games: c })).sort((a, b) => b.games - a.games),
    tiles: { kda: avg((g) => g.kda), csm: avg((g) => (g.pos === 'utility' ? null : g.csm)), gold15: avg((g) => g.gold15), deaths15: avg((g) => g.deaths15), kp: avg((g) => g.kp) },
    metrics, strengths, weaknesses, champions,
    recent: games.slice(0, 20).map((g) => ({ gameId: g.gameId, at: g.at, win: g.win, champ: champs[g.champId] || null, opp: champs[g.oppChampId] || null, pos: g.pos, k: g.k, d: g.d, a: g.a, gold15: g.gold15, deaths15: g.deaths15 })),
  };
}

// ---------- Laden und Merken ----------

class CoachService {
  constructor({ lcu, file = null }) {
    this.lcu = lcu;
    this.file = file;
    this.store = {};      // gameId -> Zusammenfassung (null = nicht auswertbar)
    this.pending = new Set();
    this.queue = [];
    this.active = 0;
    this.onUpdate = null;
    if (file) {
      try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const [id, sm] of Object.entries(raw || {})) if (sm === null || sm?.v === SUMMARY_VERSION) this.store[id] = sm;
      } catch {}
    }
  }

  // Zusammenfassungen der Spiele; fehlende werden im Hintergrund geladen
  get(gameIds, ctx) {
    this.ctx = ctx;
    const out = [];
    let missing = 0;
    for (const id of gameIds) {
      if (id in this.store) out.push(this.store[id]);
      else { missing++; this.enqueue(id); }
    }
    return { summaries: out.filter(Boolean), missing, total: gameIds.length };
  }

  enqueue(id) {
    if (this.pending.has(id)) return;
    this.pending.add(id);
    this.queue.push(id);
    this.pump();
  }

  pump() {
    while (this.active < 2 && this.queue.length) {
      const id = this.queue.shift();
      this.active++;
      this.load(id).finally(() => {
        this.active--;
        this.pending.delete(id);
        this.pump();
        if (!this.active && !this.queue.length) this.save();
      });
    }
  }

  async load(id) {
    const get = (p) => this.lcu.get(p, { timeout: 15000 }).catch(() => undefined);
    const [game, timeline] = await Promise.all([get(`/lol-match-history/v1/games/${id}`), get(`/lol-match-history/v1/game-timelines/${id}`)]);
    if (game === undefined) return; // Client antwortet nicht: beim nächsten Öffnen erneut
    let sm = null;
    try { sm = game ? summarizeGame(game, timeline?.frames?.length ? timeline : null, this.ctx) : null; } catch {}
    this.store[id] = sm;
    this.onUpdate?.();
  }

  save() {
    if (!this.file) return;
    const ids = Object.keys(this.store);
    if (ids.length > MAX_STORED) {
      ids.sort((a, b) => (this.store[a]?.at || 0) - (this.store[b]?.at || 0));
      for (const id of ids.slice(0, ids.length - MAX_STORED)) delete this.store[id];
    }
    try { fs.writeFileSync(this.file, JSON.stringify(this.store)); } catch {}
  }
}

module.exports = { summarizeGame, coachView, rateMetric, CoachService, METRICS };
