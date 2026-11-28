// Spieler-Analyse: Rang, Peak, Winrate, Mains, One-Trick/First Time, heutige Bilanz.
// Alle Daten kommen aus dem lokalen League-Client (dieselben Infos, die der Client im Profil zeigt).
//
// Anonymität: In Ranked ist die Champ Select anonym. Die App zeigt dort nur Spieler, deren Name der Client
// selbst sichtbar macht (eigener Account, Normals, sichtbare Verbündete). Gegner erst ab Spielstart,
// wenn die Namen ohnehin im Ladebildschirm stehen.

const TTL = 10 * 60 * 1000;          // Profil-Daten so lange wiederverwenden
const RETRY = 15 * 1000;              // fehlgeschlagener Match-Verlauf: so bald erneut versuchen
const MAX_TRIES = 8;
const HISTORY = 50;                   // so viele letzte Spiele auswerten
const SR_MODES = new Set(['CLASSIC']);
const RANKED_QUEUES = new Set([420, 440]);

const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const DIV = { I: 4, II: 3, III: 2, IV: 1 };
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);
const cap = (s) => (s ? s[0] + s.slice(1).toLowerCase() : s);

function rankLabel(tier, division, lp) {
  if (!tier || tier === 'NONE' || tier === '') return null;
  const t = cap(tier);
  if (APEX.has(tier)) return lp != null ? `${t} ${lp} LP` : t;
  return `${t} ${division || ''}${lp != null ? ` · ${lp} LP` : ''}`.trim();
}
function rankValue(tier, division) {
  const i = TIER_ORDER.indexOf(tier);
  if (i < 0) return -1;
  return i * 10 + (APEX.has(tier) ? 0 : DIV[division] || 0);
}

// ---------- reine Auswertung (testbar) ----------

function summarizeRank(stats) {
  const queues = stats?.queues || Object.values(stats?.queueMap || {});
  const solo = queues.find((q) => q.queueType === 'RANKED_SOLO_5x5') || null;
  if (!solo) return { current: null, peak: null, flex: null };
  const games = (solo.wins || 0) + (solo.losses || 0);
  // Bei fremden Spielern meldet der Client 0 Niederlagen (verborgen). Dann keine Winrate statt 100 %.
  const hidden = (q) => (q.losses || 0) === 0 && (q.wins || 0) > 0;
  const current = solo.tier && solo.tier !== 'NONE'
    ? { tier: solo.tier, division: solo.division, lp: solo.leaguePoints ?? null, label: rankLabel(solo.tier, solo.division, solo.leaguePoints), wins: solo.wins || 0, losses: hidden(solo) ? null : solo.losses || 0, wr: games && !hidden(solo) ? Math.round((solo.wins / games) * 1000) / 10 : null, games }
    : null;
  const candidates = [
    { tier: solo.highestTier, division: solo.highestDivision, when: 'this season' },
    { tier: solo.previousSeasonHighestTier, division: solo.previousSeasonHighestDivision, when: 'last season' },
    { tier: solo.previousSeasonEndTier, division: solo.previousSeasonEndDivision, when: 'last season (end)' },
    current && { tier: current.tier, division: current.division, when: 'this season' },
  ].filter((c) => c && c.tier && c.tier !== 'NONE' && rankValue(c.tier, c.division) >= 0);
  candidates.sort((a, b) => rankValue(b.tier, b.division) - rankValue(a.tier, a.division));
  const best = candidates[0];
  const peak = best ? { label: rankLabel(best.tier, best.division), when: best.when, tier: best.tier } : null;
  const flexQ = queues.find((q) => q.queueType === 'RANKED_FLEX_SR');
  const flexGames = flexQ ? (flexQ.wins || 0) + (flexQ.losses || 0) : 0;
  const flex = flexQ && flexQ.tier && flexQ.tier !== 'NONE'
    ? { label: rankLabel(flexQ.tier, flexQ.division, flexQ.leaguePoints), wins: flexQ.wins || 0, losses: hidden(flexQ) ? null : flexQ.losses || 0, wr: flexGames && !hidden(flexQ) ? Math.round((flexQ.wins / flexGames) * 1000) / 10 : null, tier: flexQ.tier, division: flexQ.division }
    : null;
  return { current, peak, flex };
}

// games: [{ championId, win, queueId, mode, at (ms), duration }]
const isRemake = (g) => g.duration != null && g.duration < 300;
const isSr = (g) => SR_MODES.has(g.mode);

// keep: welche Spiele zählen (Standard: Summoner's Rift). Remakes zählen nie.
function summarizeHistory(games, championId, now = Date.now(), keep = isSr) {
  const sr = games.filter((g) => keep(g) && !isRemake(g));
  const n = sr.length;
  const wins = sr.filter((g) => g.win).length;
  const byChamp = new Map();
  for (const g of sr) {
    const e = byChamp.get(g.championId) || { championId: g.championId, games: 0, wins: 0 };
    e.games++;
    if (g.win) e.wins++;
    byChamp.set(g.championId, e);
  }
  const mains = [...byChamp.values()].sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 3)
    .map((e) => ({ ...e, wr: Math.round((e.wins / e.games) * 100), share: n ? Math.round((e.games / n) * 100) : 0 }));

  // heute = seit Mitternacht (lokale Zeit)
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const today = sr.filter((g) => g.at >= midnight.getTime());
  const sorted = [...sr].sort((a, b) => b.at - a.at);
  let streak = 0;
  for (const g of sorted) {
    if (streak === 0) streak = g.win ? 1 : -1;
    else if ((streak > 0) === g.win) streak += g.win ? 1 : -1;
    else break;
  }
  const onChamp = championId ? byChamp.get(championId) || { games: 0, wins: 0 } : null;
  return {
    games: n,
    wins,
    wr: n ? Math.round((wins / n) * 100) : null,
    ranked: sr.filter((g) => RANKED_QUEUES.has(g.queueId)).length,
    mains,
    today: { wins: today.filter((g) => g.win).length, losses: today.filter((g) => !g.win).length },
    streak,
    onChamp: onChamp ? { games: onChamp.games, wins: onChamp.wins, wr: onChamp.games ? Math.round((onChamp.wins / onChamp.games) * 100) : null } : null,
    lastAt: sorted[0]?.at || null,
  };
}

// Einordnung mit dem aktuellen Champion: One-Trick, Main, First Time …
function champTags(history, mastery, championId) {
  const tags = [];
  if (!championId || !history) return tags;
  const share = history.games ? (history.onChamp?.games || 0) / history.games : 0;
  const pts = mastery?.points ?? null;
  if (history.games >= 10 && share >= 0.7) tags.push({ key: 'otp', text: 'One-trick', tone: 'warn' });
  else if (history.mains[0]?.championId === championId && share >= 0.25) tags.push({ key: 'main', text: 'Main', tone: 'info' });
  if (pts != null && pts < 2000) tags.push({ key: 'first', text: 'First time', tone: 'good' });
  else if (pts == null && history.games >= 15 && (history.onChamp?.games || 0) === 0) tags.push({ key: 'rare', text: `Not in last ${history.games} games`, tone: 'good' });
  if (history.streak >= 3) tags.push({ key: 'hot', text: `${history.streak} wins in a row`, tone: 'warn' });
  if (history.streak <= -3) tags.push({ key: 'cold', text: `${-history.streak} losses in a row`, tone: 'good' });
  return tags;
}

// ---------- Abruf aus dem Client ----------

// Sieg aus Spielerwerten oder (falls dort nicht eindeutig) aus dem Team-Ergebnis
function didWin(p, g) {
  const w = p.stats?.win;
  if (w === true || w === false) return w;
  if (typeof w === 'string') return /^(win|true|victory)$/i.test(w);
  const team = (g.teams || []).find((t) => t.teamId === p.teamId);
  if (team && team.win != null) return team.win === true || /^(win|true)$/i.test(String(team.win));
  return null;
}

// Der Spieler selbst im Spiel: über die Identitäten (puuid), sonst der einzige bzw. erste Teilnehmer.
function ownParticipant(g, puuid) {
  const parts = g.participants || [];
  if (puuid) {
    const ident = (g.participantIdentities || []).find((x) => x.player?.puuid === puuid);
    const byIdent = ident && parts.find((p) => p.participantId === ident.participantId);
    if (byIdent) return byIdent;
    const direct = parts.find((p) => p.puuid === puuid);
    if (direct) return direct;
  }
  return parts.length === 1 || !puuid ? parts[0] || null : (g.participantIdentities?.length ? null : parts[0] || null);
}

function parseHistory(raw, puuid = null) {
  const list = raw?.games?.games || [];
  const seen = new Set();
  const out = [];
  for (const g of list) {
    if (seen.has(g.gameId)) continue; // doppelte Einträge nicht doppelt zählen
    seen.add(g.gameId);
    const p = ownParticipant(g, puuid);
    if (!p) continue;
    const win = didWin(p, g);
    if (win == null) continue; // Ergebnis unbekannt: lieber weglassen als falsch zählen
    out.push(parseGame(g, p, win));
  }
  return out;
}

function parseGame(g, p, win) {
  {
    const st = p.stats || {};
    return {
      gameId: g.gameId,
      championId: p.championId,
      win,
      queueId: g.queueId,
      mode: g.gameMode,
      at: g.gameCreation,
      duration: g.gameDuration,
      k: st.kills ?? null,
      d: st.deaths ?? null,
      a: st.assists ?? null,
      cs: st.totalMinionsKilled != null ? st.totalMinionsKilled + (st.neutralMinionsKilled || 0) : null,
      gold: st.goldEarned ?? null,
      items: [0, 1, 2, 3, 4, 5, 6].map((i) => st[`item${i}`]).filter(Boolean),
      lane: p.timeline?.lane || null,
      role: p.timeline?.role || null,
      smite: p.spell1Id === 11 || p.spell2Id === 11,
    };
  }
}

// op.gg ergänzt den Client: echte Bilanz (wenn der Client die Niederlagen verbirgt) und Peak aller Saisons.
// Die Bilanz wird nur übernommen, wenn op.gg denselben aktuellen Rang kennt (sonst ist op.gg veraltet).
function applyOpgg(rank, og, peak) {
  if (!og || !rank) return rank;
  const out = { ...rank };
  const fill = (cur, q) => {
    if (!cur || !q || q.wins == null || q.losses == null || cur.losses != null) return cur;
    if (q.current && q.current.tier !== cur.tier) return cur;
    const games = q.wins + q.losses;
    return { ...cur, wins: q.wins, losses: q.losses, wr: games ? Math.round((q.wins / games) * 1000) / 10 : null, games, source: 'op.gg' };
  };
  out.current = fill(rank.current, og.solo);
  out.flex = fill(rank.flex, og.flex);
  return peak ? mergePeak(out, peak) : out;
}

// Rang nur aus op.gg (Spieler auf einem anderen Server)
function rankFromOpgg(og, peak) {
  const conv = (q) => {
    if (!q?.current) return null;
    const games = (q.wins || 0) + (q.losses || 0);
    return { tier: q.current.tier, division: q.current.division, lp: q.current.lp, label: rankLabel(q.current.tier, q.current.division, q.current.lp), wins: q.wins, losses: q.losses, wr: games ? Math.round((q.wins / games) * 1000) / 10 : null, games };
  };
  const base = { current: conv(og?.solo), flex: conv(og?.flex), peak: null };
  return peak ? mergePeak(base, peak) : base;
}

// Peak aus lolpros (alle erfassten Saisons) mit dem Peak aus dem Client zusammenführen: der höhere gewinnt.
function mergePeak(rank, proPeak) {
  if (!proPeak?.tier || !rank) return rank;
  const cur = rank.peak;
  const pv = rankValue(proPeak.tier, proPeak.division);
  const cv = cur ? rankValue(cur.tier, cur.division) : -1;
  if (pv < 0 || pv < cv) return rank;
  return { ...rank, peak: { label: rankLabel(proPeak.tier, proPeak.division, APEX.has(proPeak.tier) ? proPeak.lp : null), tier: proPeak.tier, when: proPeak.when, allTime: true } };
}

class PlayerService {
  constructor({ lcu, now = Date.now }) {
    this.lcu = lcu;
    this.now = now;
    this.cache = new Map();   // puuid -> { at, data }
    this.pending = new Set();
    this.queue = [];
    this.active = 0;
    this.onUpdate = null;
  }

  // undefined = lädt · null = nicht verfügbar · { … } Daten
  get(puuid) {
    if (!puuid) return null;
    const e = this.cache.get(puuid);
    if (!e || this.now() - e.at > (e.data?.historyFailed && (e.tries || 0) < MAX_TRIES ? RETRY : TTL)) this.enqueue(puuid);
    return e ? e.data : undefined;
  }

  enqueue(puuid) {
    if (this.pending.has(puuid)) return;
    this.pending.add(puuid);
    this.queue.push(puuid);
    this.pump();
  }

  pump() {
    while (this.active < 2 && this.queue.length) {
      const puuid = this.queue.shift();
      this.active++;
      this.load(puuid).finally(() => {
        this.active--;
        this.pending.delete(puuid);
        this.pump();
      });
    }
  }

  async load(puuid) {
    // Im Ladebildschirm ist der Client stark ausgelastet: der Match-Verlauf braucht dann oft länger als 4 s.
    // Ein Fehler heißt nicht "privat" (den gibt es in LoL nicht), sondern: später erneut versuchen.
    const get = (p, opts) => this.lcu.get(p, opts).catch(() => undefined);
    const prev = this.cache.get(puuid);
    const [summoner, ranked, history, mastery] = await Promise.all([
      get(`/lol-summoner/v2/summoners/puuid/${puuid}`),
      get(`/lol-ranked/v1/ranked-stats/${puuid}`),
      get(`/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=0&endIndex=${HISTORY - 1}`, { timeout: 15000 }),
      get(`/lol-champion-mastery/v1/${puuid}/champion-mastery`),
    ]);
    const old = prev?.data;
    const masteryMap = {};
    for (const m of Array.isArray(mastery) ? mastery : []) masteryMap[m.championId] = { level: m.championLevel, points: m.championPoints };
    const failed = history === undefined;
    const data = {
      gameName: summoner?.gameName || old?.gameName || null,
      tagLine: summoner?.tagLine || old?.tagLine || null,
      level: summoner?.summonerLevel ?? old?.level ?? null,
      icon: summoner?.profileIconId ?? old?.icon ?? null,
      rank: ranked !== undefined ? summarizeRank(ranked) : old?.rank ?? summarizeRank(null),
      games: history ? parseHistory(history, puuid) : failed ? old?.games ?? null : null,
      mastery: mastery ? masteryMap : old?.mastery ?? null,
      historyFailed: failed && !old?.games,
      historyHidden: false,
    };
    data.historyHidden = !data.games && !data.historyFailed;
    const tries = data.historyFailed ? (prev?.tries || 0) + 1 : 0;
    this.cache.set(puuid, { at: this.now(), data, tries });
    this.onUpdate?.();
  }
}

// Fertige Ansicht für einen Spieler
function playerView({ puuid, gameName, tagLine, championId, team, pos, isMe }, data, champs) {
  const base = { puuid, isMe, team, pos, champ: championId ? champs[championId] || null : null, riotId: gameName ? `${gameName}${tagLine ? `#${tagLine}` : ''}` : null };
  if (data === undefined) return { ...base, state: 'loading' };
  if (!data) return { ...base, state: 'no-data' };
  const riotId = data.gameName ? `${data.gameName}#${data.tagLine}` : base.riotId;
  const history = data.games ? summarizeHistory(data.games, championId) : null;
  // Winrate auf der Karte: nur Ranked Solo/Duo (Mains, Serie, heute: alle Spiele auf Summoner's Rift)
  const solo = data.games ? summarizeHistory(data.games, null, Date.now(), (g) => g.queueId === 420) : null;
  if (history) history.solo = solo ? { games: solo.games, wins: solo.wins, wr: solo.wr } : null;
  const m = championId && data.mastery ? data.mastery[championId] || { level: 0, points: 0 } : null;
  return {
    ...base,
    state: 'ok',
    riotId,
    level: data.level,
    rank: data.rank,
    history: history && {
      ...history,
      mains: history.mains.map((x) => ({ ...x, champ: champs[x.championId] || null })).filter((x) => x.champ),
    },
    mastery: m,
    tags: champTags(history, m, championId),
    historyHidden: data.historyHidden,
    historyFailed: data.historyFailed,
  };
}

// ---------- Profil (Spielersuche) ----------

function laneOf(g) {
  if (g.smite) return 'jungle';
  const lane = String(g.lane || '').toUpperCase();
  const role = String(g.role || '').toUpperCase();
  if (lane === 'TOP') return 'top';
  if (lane === 'JUNGLE') return 'jungle';
  if (lane === 'MIDDLE' || lane === 'MID') return 'middle';
  if (lane === 'BOTTOM' || lane === 'BOT') return role === 'DUO_SUPPORT' || role === 'SUPPORT' ? 'utility' : 'bottom';
  return null;
}

const QUEUE_SHORT = { 420: 'Solo/Duo', 440: 'Flex', 400: 'Draft', 430: 'Blind', 490: 'Quickplay', 450: 'ARAM', 700: 'Clash', 1700: 'Arena', 1900: 'URF', 0: 'Custom' };

// Filter der Profilseite: alle Werte (Winrate, KDA, beste Champions …) beziehen sich auf die gewählte Queue
const QUEUE_FILTERS = [
  { key: 'solo', label: 'Solo/Duo', test: (g) => g.queueId === 420 },
  { key: 'flex', label: 'Flex', test: (g) => g.queueId === 440 },
  { key: 'normal', label: 'Normals', test: (g) => [400, 430, 480, 490].includes(g.queueId) },
  { key: 'aram', label: 'ARAM', test: (g) => g.queueId === 450 || g.mode === 'ARAM' },
  { key: 'arena', label: 'Arena', test: (g) => g.mode === 'CHERRY' || [1700, 1710].includes(g.queueId) },
  { key: 'all', label: 'All', test: () => true },
];

// Ausführliche Auswertung für die Spielersuche
function profileStats(allGames, now = Date.now(), keep = isSr) {
  const pool = allGames.filter((g) => keep(g) && !isRemake(g));
  const sr = pool.filter(isSr);
  const base = summarizeHistory(pool, null, now, () => true);
  const withK = pool.filter((g) => g.k != null);
  const sum = (list, f) => list.reduce((s, g) => s + (f(g) || 0), 0);
  const kda = (list) => {
    const d = sum(list, (g) => g.d);
    return list.length ? Math.round(((sum(list, (g) => g.k) + sum(list, (g) => g.a)) / Math.max(1, d)) * 100) / 100 : null;
  };
  const avg = (list, f) => (list.length ? Math.round((sum(list, f) / list.length) * 10) / 10 : null);
  const csmOf = (list) => {
    const mins = sum(list, (g) => (g.cs != null ? g.duration / 60 : 0));
    return mins ? Math.round((sum(list, (g) => g.cs) / mins) * 10) / 10 : null;
  };
  const byChamp = new Map();
  for (const g of withK) {
    if (!byChamp.has(g.championId)) byChamp.set(g.championId, []);
    byChamp.get(g.championId).push(g);
  }
  const best = [...byChamp.entries()]
    .map(([championId, list]) => {
      const wins = list.filter((g) => g.win).length;
      return { championId, games: list.length, wins, wr: Math.round((wins / list.length) * 100), kda: kda(list), csm: list.some(isSr) ? csmOf(list.filter(isSr)) : null, k: avg(list, (g) => g.k), d: avg(list, (g) => g.d), a: avg(list, (g) => g.a) };
    })
    .sort((a, b) => b.games - a.games || b.wr - a.wr)
    .slice(0, 6);
  const roles = {};
  for (const g of sr) {
    const r = laneOf(g);
    if (r) roles[r] = (roles[r] || 0) + 1;
  }
  const roleList = Object.entries(roles).map(([pos, n]) => ({ pos, games: n, share: Math.round((n / sr.length) * 100) })).sort((a, b) => b.games - a.games);
  const csm = sr.length ? csmOf(sr.filter((g) => g.k != null)) : null; // CS nur auf Summoner's Rift sinnvoll
  return {
    ...base,
    kda: kda(withK),
    k: avg(withK, (g) => g.k), d: avg(withK, (g) => g.d), a: avg(withK, (g) => g.a),
    csm,
    best,
    roles: roleList,
  };
}

function profileView(puuid, data, { champs, items, version, now = Date.now() }) {
  if (data === undefined) return { state: 'loading', puuid };
  if (!data) return { state: 'no-data', puuid };
  const games = data.games || [];
  const champ = (id) => champs[id] || null;
  const recentOf = (list) => list.slice(0, 20).map((g) => ({
    gameId: g.gameId, champ: champ(g.championId), win: g.win, k: g.k, d: g.d, a: g.a, cs: g.cs,
    csm: g.cs != null && g.duration && isSr(g) ? Math.round((g.cs / (g.duration / 60)) * 10) / 10 : null,
    queue: QUEUE_SHORT[g.queueId] || (g.mode === 'CHERRY' ? 'Arena' : g.mode) || 'Game', at: g.at, duration: g.duration, pos: isSr(g) ? laneOf(g) : null,
    remake: isRemake(g),
    items: (g.items || []).filter((id) => items?.[id]).map((id) => ({ id, name: items[id].name, icon: items[id].icon })),
  }));
  // je Queue eigene Werte: der Filter auf der Seite schaltet ohne neuen Abruf um
  const queues = QUEUE_FILTERS.map((f) => {
    const list = games.filter(f.test);
    const st = profileStats(list, now, () => true);
    return {
      key: f.key, label: f.label, count: list.filter((g) => !isRemake(g)).length,
      stats: { ...st, mains: undefined, best: st.best.map((b) => ({ ...b, champ: champ(b.championId) })).filter((b) => b.champ) },
      recent: recentOf(list),
    };
  });
  const masteryTop = Object.entries(data.mastery || {})
    .map(([id, m]) => ({ champ: champ(id), level: m.level, points: m.points }))
    .filter((m) => m.champ)
    .sort((a, b) => b.points - a.points)
    .slice(0, 5);
  return {
    state: 'ok',
    puuid,
    riotId: data.gameName ? `${data.gameName}#${data.tagLine}` : null,
    level: data.level,
    icon: data.icon != null && version ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${data.icon}.png` : null,
    rank: data.rank,
    historyHidden: data.historyHidden,
    historyFailed: data.historyFailed,
    queues,
    totalGames: games.length,
    masteryTop,
  };
}

module.exports = { PlayerService, playerView, profileView, profileStats, QUEUE_FILTERS, applyOpgg, rankFromOpgg, laneOf, mergePeak, didWin, summarizeRank, summarizeHistory, champTags, parseHistory, rankLabel, rankValue };
