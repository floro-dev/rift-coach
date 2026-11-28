// Rückblick nach dem Spiel: Goldverlauf, KDA und Werte gegen den direkten Gegner für alle zehn Spieler.
// Quelle ist der lokale League-Client:
//   /lol-match-history/v1/games/{id}           – Endwerte aller Spieler
//   /lol-match-history/v1/game-timelines/{id}  – Gold und CS pro Minute (für Verlauf und Werte bei 10/15 min)
// Direkt nach dem Spiel ist das Match oft noch nicht abrufbar. Bis dahin dienen die Werte des
// End-of-Game-Bildschirms als Ersatz (ohne Verlauf), danach wird erneut versucht.

const RETRY_MS = 20 * 1000;
const RETRY_FAST_MS = 5 * 1000; // die ersten Versuche direkt nach dem Spiel
const POS_ORDER = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const SMITE = 11;

const QUEUES = { 420: 'Ranked Solo/Duo', 440: 'Ranked Flex', 400: 'Normal Draft', 430: 'Normal Blind', 490: 'Quickplay', 450: 'ARAM', 700: 'Clash', 1700: 'Arena', 1900: 'URF', 900: 'ARURF', 0: 'Custom' };
const queueName = (id) => QUEUES[id] || (id ? `Queue ${id}` : 'Game');

const round1 = (v) => Math.round(v * 10) / 10;
const POS_ALIAS = { top: 'top', jungle: 'jungle', middle: 'middle', mid: 'middle', bottom: 'bottom', bot: 'bottom', adc: 'bottom', carry: 'bottom', utility: 'utility', support: 'utility' };
const normPos = (s) => POS_ALIAS[String(s || '').toLowerCase()] || null;

// Position je Spieler aus Lane/Rolle der Match-Daten, Smite und CS (Bot gegen Support).
function rawPos(p) {
  if (p.spell1Id === SMITE || p.spell2Id === SMITE) return 'jungle';
  const lane = String(p.timeline?.lane || p.lane || '').toUpperCase();
  const role = String(p.timeline?.role || p.role || '').toUpperCase();
  if (lane === 'TOP') return 'top';
  if (lane === 'JUNGLE') return 'jungle';
  if (lane === 'MIDDLE' || lane === 'MID') return 'middle';
  if (lane === 'BOTTOM' || lane === 'BOT') return role === 'DUO_SUPPORT' || role === 'SUPPORT' ? 'utility' : 'bottom';
  return null;
}

// Eine Position pro Spieler und Team, Doppelte und Lücken werden sinnvoll aufgelöst.
function assignPositions(team) {
  const out = new Map();
  const taken = new Set();
  const byRaw = new Map();
  for (const p of team) {
    const r = p.hint || rawPos(p);
    if (!r) continue;
    if (!byRaw.has(r)) byRaw.set(r, []);
    byRaw.get(r).push(p);
  }
  // Zwei Spieler unten ohne klare Rolle: mehr CS = Bot, weniger = Support
  const bot = byRaw.get('bottom') || [];
  if (bot.length === 2 && !byRaw.has('utility')) {
    bot.sort((a, b) => (b.cs || 0) - (a.cs || 0));
    byRaw.set('bottom', [bot[0]]);
    byRaw.set('utility', [bot[1]]);
  }
  for (const pos of POS_ORDER) {
    const list = byRaw.get(pos) || [];
    if (list.length === 1 && !out.has(list[0].participantId)) {
      out.set(list[0].participantId, pos);
      taken.add(pos);
    }
  }
  const free = POS_ORDER.filter((p) => !taken.has(p));
  for (const p of team) if (!out.has(p.participantId)) out.set(p.participantId, free.shift() || null);
  return out;
}

// Wert eines Spielers zu einer Minute aus der Timeline
function frameAt(timeline, participantId, minute) {
  const frames = timeline?.frames || [];
  if (!frames.length) return null;
  const f = frames.find((x) => Math.round((x.timestamp || 0) / 60000) === minute);
  if (!f) return null;
  const pf = f.participantFrames?.[participantId] || f.participantFrames?.[String(participantId)];
  if (!pf) return null;
  return { gold: pf.totalGold ?? null, cs: (pf.minionsKilled || 0) + (pf.jungleMinionsKilled || 0), level: pf.level ?? null };
}

// Goldvorsprung des eigenen Teams pro Minute
function goldCurve(timeline, allyIds, enemyIds) {
  const frames = timeline?.frames || [];
  if (frames.length < 2) return null;
  const sum = (f, ids) => ids.reduce((s, id) => s + (f.participantFrames?.[id]?.totalGold ?? f.participantFrames?.[String(id)]?.totalGold ?? 0), 0);
  return frames.map((f) => ({ t: Math.round((f.timestamp || 0) / 60000), v: sum(f, allyIds) - sum(f, enemyIds) }));
}

// Kernaussagen aus dem Goldverlauf
function highlights(curve, win) {
  if (!curve || curve.length < 3) return [];
  const out = [];
  let max = curve[0];
  let min = curve[0];
  for (const p of curve) {
    if (p.v > max.v) max = p;
    if (p.v < min.v) min = p;
  }
  const k = (v) => `${(Math.abs(v) / 1000).toFixed(1)}k`;
  if (max.v >= 1000) out.push({ tone: 'pos', text: `Biggest lead: +${k(max.v)} gold at ${max.t} min` });
  if (min.v <= -1000) out.push({ tone: 'neg', text: `Biggest deficit: −${k(min.v)} gold at ${min.t} min` });
  if (win && min.v <= -2500) out.push({ tone: 'pos', text: `Comeback from ${k(min.v)} gold behind` });
  if (!win && max.v >= 2500) out.push({ tone: 'neg', text: `Lost despite a ${k(max.v)} gold lead` });
  const at15 = curve.find((p) => p.t === 15);
  if (at15) out.push({ tone: at15.v > 0 ? 'pos' : at15.v < 0 ? 'neg' : '', text: `Gold at 15 min: ${at15.v >= 0 ? '+' : '−'}${k(at15.v)}` });
  return out;
}

// ---------- Aus den Match-Daten ----------

function fromMatch(game, timeline, { mePuuid, champs, items, spells }) {
  if (!game?.participants?.length) return null;
  const ident = new Map((game.participantIdentities || []).map((x) => [x.participantId, x.player || {}]));
  const durMin = Math.max(1, (game.gameDuration || 0) / 60);
  const base = game.participants.map((p) => {
    const s = p.stats || {};
    const who = ident.get(p.participantId) || {};
    const name = who.gameName || who.riotIdGameName || who.summonerName || null;
    const tag = who.tagLine || who.riotIdTagline || who.riotIdTagLine || null;
    return {
      participantId: p.participantId,
      teamId: p.teamId,
      puuid: who.puuid || null,
      riotId: name ? `${name}${tag ? `#${tag}` : ''}` : null,
      champ: champs[p.championId] || null,
      spell1Id: p.spell1Id,
      spell2Id: p.spell2Id,
      timeline: p.timeline,
      hint: normPos(p.teamPosition),
      k: s.kills || 0, d: s.deaths || 0, a: s.assists || 0,
      cs: (s.totalMinionsKilled || 0) + (s.neutralMinionsKilled || 0),
      gold: s.goldEarned || 0,
      dmg: s.totalDamageDealtToChampions || 0,
      taken: s.totalDamageTaken || 0,
      vision: s.visionScore || 0,
      level: s.champLevel || null,
      win: Boolean(s.win),
      items: [0, 1, 2, 3, 4, 5, 6].map((i) => s[`item${i}`]).filter((id) => id && items?.[id]).map((id) => ({ id, name: items[id].name, icon: items[id].icon })),
      spells: [p.spell1Id, p.spell2Id].filter((id) => spells?.[id]).map((id) => ({ id, name: spells[id].name, icon: spells[id].icon })),
    };
  });
  const me = base.find((p) => mePuuid && p.puuid === mePuuid) || null;
  const myTeamId = me ? me.teamId : base[0].teamId;
  for (const t of [100, 200]) {
    const pos = assignPositions(base.filter((p) => p.teamId === t));
    for (const p of base) if (p.teamId === t) p.pos = pos.get(p.participantId) || null;
  }
  const allies = base.filter((p) => p.teamId === myTeamId);
  const enemies = base.filter((p) => p.teamId !== myTeamId);
  const teamInfo = (game.teams || []).reduce((m, t) => m.set(t.teamId, t), new Map());

  const finish = (p, opp, team) => {
    const kills = team.reduce((s, x) => s + x.k, 0);
    const dmg = team.reduce((s, x) => s + x.dmg, 0);
    const at = (pp, m) => frameAt(timeline, pp.participantId, m);
    const diff = (m, key) => {
      const a = opp && at(p, m);
      const b = opp && at(opp, m);
      return a && b && a[key] != null && b[key] != null ? a[key] - b[key] : null;
    };
    return {
      ...p,
      isMe: Boolean(me && p.participantId === me.participantId),
      kda: round1((p.k + p.a) / Math.max(1, p.d)),
      csm: round1(p.cs / durMin),
      kp: kills ? Math.round(((p.k + p.a) / kills) * 100) : 0,
      dmgShare: dmg ? Math.round((p.dmg / dmg) * 100) : 0,
      vs: opp ? {
        champ: opp.champ,
        riotId: opp.riotId,
        gold10: diff(10, 'gold'), gold15: diff(15, 'gold'), cs10: diff(10, 'cs'),
        goldEnd: p.gold - opp.gold, dmgEnd: p.dmg - opp.dmg, csEnd: p.cs - opp.cs,
        kills: `${p.k}/${p.d}/${p.a} vs ${opp.k}/${opp.d}/${opp.a}`,
      } : null,
    };
  };
  const oppOf = (p, other) => (p.pos ? other.find((x) => x.pos === p.pos) : null) || null;
  const strip = ({ timeline: _t, spell1Id: _a, spell2Id: _b, hint: _h, ...rest }) => rest;
  const sortPos = (a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos);
  const team = (list, other, side) => {
    const t = teamInfo.get(list[0]?.teamId) || {};
    return {
      side,
      teamId: list[0]?.teamId,
      win: list[0]?.win ?? false,
      kills: list.reduce((s, x) => s + x.k, 0),
      gold: list.reduce((s, x) => s + x.gold, 0),
      towers: t.towerKills ?? null,
      dragons: t.dragonKills ?? null,
      barons: t.baronKills ?? null,
      heralds: t.riftHeraldKills ?? null,
      players: list.map((p) => strip(finish(p, oppOf(p, other), list))).sort(sortPos),
    };
  };
  const curve = goldCurve(timeline, allies.map((p) => p.participantId), enemies.map((p) => p.participantId));
  const win = allies[0]?.win ?? false;
  return {
    source: 'match',
    gameId: game.gameId,
    at: game.gameCreation || null,
    duration: game.gameDuration || 0,
    queue: queueName(game.queueId),
    queueId: game.queueId,
    hasMe: Boolean(me),
    win,
    teams: [team(allies, enemies, 'ally'), team(enemies, allies, 'enemy')],
    goldCurve: curve,
    highlights: highlights(curve, win),
    timelinePending: !timeline,
  };
}

// ---------- Ersatz: End-of-Game-Bildschirm (sofort nach dem Spiel verfügbar, ohne Verlauf) ----------

function fromEog(eog, { mePuuid, champs, items }) {
  const teams = eog?.teams || [];
  if (!teams.length) return null;
  let pid = 0;
  const conv = (t) => (t.players || []).map((p) => {
    const s = p.stats || {};
    const name = p.riotIdGameName || p.gameName || p.summonerName || null;
    const tag = p.riotIdTagLine || p.tagLine || null;
    return {
      participantId: ++pid,
      teamId: t.teamId,
      puuid: p.puuid || null,
      riotId: name ? `${name}${tag ? `#${tag}` : ''}` : null,
      champ: champs[p.championId] || null,
      hint: normPos(p.detectedTeamPosition || p.selectedPosition),
      spell1Id: p.spell1Id, spell2Id: p.spell2Id,
      k: s.CHAMPIONS_KILLED || 0, d: s.NUM_DEATHS || 0, a: s.ASSISTS || 0,
      cs: (s.MINIONS_KILLED || 0) + (s.NEUTRAL_MINIONS_KILLED || 0),
      gold: s.GOLD_EARNED || 0,
      dmg: s.TOTAL_DAMAGE_DEALT_TO_CHAMPIONS || 0,
      taken: s.TOTAL_DAMAGE_TAKEN || 0,
      vision: s.VISION_SCORE || 0,
      level: s.LEVEL || p.championLevel || null,
      win: Boolean(t.isWinningTeam),
      items: (p.items || []).filter((id) => id && items?.[id]).map((id) => ({ id, name: items[id].name, icon: items[id].icon })),
      spells: [],
    };
  });
  const game = {
    gameId: eog.gameId,
    gameDuration: eog.gameLength || 0,
    queueId: eog.queueId || eog.queue?.id || null,
    participants: [],
    participantIdentities: [],
    teams: teams.map((t) => ({ teamId: t.teamId, towerKills: t.stats?.TURRETS_KILLED ?? null, dragonKills: null, baronKills: t.stats?.BARON_KILLS ?? null })),
  };
  // gleiche Weiterverarbeitung wie bei den Match-Daten
  const list = teams.flatMap(conv);
  for (const p of list) {
    game.participants.push({
      participantId: p.participantId, teamId: p.teamId, championId: p.champ?.id, spell1Id: p.spell1Id, spell2Id: p.spell2Id, teamPosition: p.hint,
      stats: { kills: p.k, deaths: p.d, assists: p.a, totalMinionsKilled: p.cs, neutralMinionsKilled: 0, goldEarned: p.gold, totalDamageDealtToChampions: p.dmg, totalDamageTaken: p.taken, visionScore: p.vision, champLevel: p.level, win: p.win, ...Object.fromEntries(p.items.map((x, i) => [`item${i}`, x.id])) },
    });
    const [gn, tl] = (p.riotId || '').split('#');
    game.participantIdentities.push({ participantId: p.participantId, player: { puuid: p.puuid, gameName: gn || null, tagLine: tl || null } });
  }
  const r = fromMatch(game, null, { mePuuid, champs, items, spells: null });
  return r && { ...r, source: 'eog', timelinePending: false, at: Date.now() };
}

// ---------- Laden ----------

class RecapService {
  constructor({ lcu, now = Date.now }) {
    this.lcu = lcu;
    this.now = now;
    this.cache = new Map(); // gameId -> { at, game, timeline, eog, final }
    this.pending = new Set();
    this.onUpdate = null;
  }

  // undefined = lädt · null = nicht verfügbar · { game, timeline, eog }
  get(gameId) {
    if (!gameId) return null;
    const e = this.cache.get(gameId);
    if (!e || (!e.final && this.now() - e.at > (e.tries < 4 ? RETRY_FAST_MS : RETRY_MS))) this.load(gameId);
    if (!e) return undefined;
    return e.game || e.eog ? e : e.final ? null : undefined;
  }

  async load(gameId) {
    if (this.pending.has(gameId)) return;
    this.pending.add(gameId);
    try {
      const get = (p) => this.lcu.get(p).catch(() => null);
      const prev = this.cache.get(gameId);
      const [game, timeline] = await Promise.all([
        get(`/lol-match-history/v1/games/${gameId}`),
        get(`/lol-match-history/v1/game-timelines/${gameId}`),
      ]);
      const ok = game?.participants?.length ? game : null;
      let eog = prev?.eog || null;
      if (!ok && !eog) {
        const block = await get('/lol-end-of-game/v1/eog-stats-block');
        if (block && String(block.gameId) === String(gameId)) eog = block;
      }
      const tries = (prev?.tries || 0) + 1;
      const final = Boolean(ok && timeline?.frames?.length) || tries >= 15; // nach ca. 5 Minuten aufgeben
      this.cache.set(gameId, { at: this.now(), game: ok, timeline: timeline?.frames?.length ? timeline : null, eog, final, tries });
      this.onUpdate?.();
    } finally {
      this.pending.delete(gameId);
    }
  }
}

function recapView(entry, ctx) {
  if (entry === undefined) return { state: 'loading' };
  if (!entry) return { state: 'no-data' };
  const r = entry.game ? fromMatch(entry.game, entry.timeline, ctx) : fromEog(entry.eog, ctx);
  if (!r) return { state: 'no-data' };
  return { state: 'ok', ...r, timelinePending: entry.game ? !entry.timeline && !entry.final : r.source === 'eog' && !entry.final };
}

module.exports = { RecapService, recapView, fromMatch, fromEog, assignPositions, goldCurve, highlights, queueName, rawPos };
