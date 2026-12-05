const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const config = require('./config');
const { LcuClient } = require('./lcu');
const { DiskCache, prepareDataDir } = require('./cache');
const { loadStatic, latestVersion, loadTraits, fallbackTrait, championDetail } = require('./static-data');
const { championView, skillView, buildOrder } = require('./champion');
const { Lolalytics, TIERS, OTP_TIER, tierLabel, validTier, REGIONS, validRegion, regionLabel } = require('./lolalytics');
const { Pros } = require('./pros');
const { PlayerService, playerView, profileView, mergePeak, applyOpgg, rankFromOpgg } = require('./players');
const { collectKnown, matchPlayers } = require('./suggest');
const { LpTracker } = require('./lp');
const { analyzePool, cleanPool, MAX_POOL } = require('./pool');
const { CoachService, coachView } = require('./coach');
const { TheoryService } = require('./theorycraft/service');
const { deepView, deepMatch, matchNeeded, slotsFrom, normalizeSelection, neededItems, supported: deepSupported } = require('./theorycraft/deep');
const { parseRunes } = require('./theorycraft/runes');
const { abilityFacts } = require('./abilities');
const { gankRatings } = require('./ganks');
const { arenaView, arenaTierView, arenaLockedChampion, ArenaService } = require('./arena');
const { RecapService, recapView } = require('./recap');
const { LolPros, serverOf } = require('./lolpros');
const { OpGG, allTimePeak, regionFromTag, REGION_LIST } = require('./opgg');
const { advise, nicheFactor, weight, POSITIONS, POS_NAME, K } = require('./advisor');
const { runeAdvice, proAdvice } = require('./runes');
const { importRunes, importItemSet } = require('./clientimport');
const { isNewer } = require('./update');
const { patchMovers, GRADES } = require('./tierlist');
const { isAram, aramTierView, aramBench } = require('./aram');
const { gameCoach, SR_QUEUES } = require('./gamecoach');
const { analyzeMatchup, matchupSummary } = require('./matchup');

const MOCK = process.argv.includes('--mock') || process.env.COACH_MOCK === '1';
// Datenordner fest auf "rift-coach": Die installierte Version heißt "Rift Coach" und würde sonst
// einen neuen, leeren Ordner anlegen (Einstellungen und Cache wären weg).
app.setPath('userData', path.join(app.getPath('appData'), 'rift-coach'));
const POLL_MS = 750;
const PATCH_CHECK_MS = 30 * 60 * 1000;
// Ein neuer Patch gilt als "zu neu", solange er weniger als ein Viertel der Spiele des Vorpatches hat.
const MIN_PATCH_SHARE = 0.25;
const MIN_LANE_GAMES = 300;
const IN_GAME_PHASES = new Set(['GameStart', 'InProgress', 'Reconnect']);
const SESSION_MAX_AGE = 3 * 60 * 60 * 1000;
const RUNE_SOURCES = ['stats', 'otp', 'pro'];

let win;
let lola = null;
let pros = null;
let lolpros = null;
let opgg = null;
let cacheDir;
const lcu = new LcuClient({ mock: MOCK, getLeaguePath: () => config.get().leaguePath });
const players = new PlayerService({ lcu });
players.onUpdate = () => { scheduleRerender(); sendPlayer(); };
const recaps = new RecapService({ lcu });
let lpTrack = new LpTracker(); // Datei folgt in initData (Datenordner)
let coach = new CoachService({ lcu }); // ebenso
let theory = null; // Deeper Item Thinking: Spieldaten aus CommunityDragon, wird in initData angelegt
let arena = null; // Arena: Builds von op.gg, Namen von CommunityDragon (arena.js)
recaps.onUpdate = () => sendRecap();
const END_PHASES = new Set(['PreEndOfGame', 'EndOfGame', 'WaitingForStats']);
const PLAYERS_MS = 20 * 1000; // so lange steht der Spieler-Tab ab Beginn des Ladebildschirms vorne, danach der Spielplan

const state = {
  static: null,      // { version, patch, prevPatch, champs, runes, offline? }
  traits: {},
  lastPhase: null,
  pickable: null,
  mapId: null,
  lastPosition: null,
  status: '',
  lastSent: {},
};

// Nur senden, wenn sich etwas geändert hat.
function send(channel, payload) {
  if (!win || win.isDestroyed()) return;
  const json = JSON.stringify(payload);
  if (state.lastSent[channel] === json) return;
  state.lastSent[channel] = json;
  win.webContents.send(channel, payload);
}

function setStatus(text, kind = 'idle') {
  state.status = { text, kind, mock: MOCK };
  send('status', state.status);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1040,
    minHeight: 660,
    title: 'Rift Coach',
    backgroundColor: '#141117',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    alwaysOnTop: config.get().alwaysOnTop,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(lolpros\.gg|op\.gg|www\.twitch\.tv)\//.test(url) || /^https:\/\/github\.com\/floro-dev\/rift-coach\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    state.lastSent = {};
    if (state.status) send('status', state.status);
    if (state.update) send('update-available', state.update);
  });
}

// Neue Version auf GitHub? Nur ein Hinweis, nichts wird heruntergeladen; Fehler bleiben still.
async function checkForUpdate() {
  try {
    const res = await fetch('https://api.github.com/repos/floro-dev/rift-coach/releases/latest', {
      headers: { 'User-Agent': 'RiftCoach', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return;
    const rel = await res.json();
    if (!isNewer(rel?.tag_name, app.getVersion())) return;
    const url = /^https:\/\/github\.com\/floro-dev\/rift-coach\//.test(rel.html_url || '') ? rel.html_url : 'https://github.com/floro-dev/rift-coach/releases/latest';
    state.update = { version: String(rel.tag_name).replace(/^v/, ''), url };
    send('update-available', state.update);
  } catch {
    // offline oder Rate-Limit: kein Hinweis
  }
}

// ---------- Daten ----------

async function initData() {
  cacheDir = prepareDataDir(app.getPath('userData'));
  state.static = await loadStatic(cacheDir);
  if (!lpTrack.file) lpTrack = new LpTracker({ file: path.join(cacheDir, 'lp-history.json') });
  // neue Spieldaten: Champion-Seite und Champ Select (Deeper-Zeilen) neu zeichnen
  if (!arena) arena = new ArenaService({ cacheDir, onUpdate: () => { delete state.lastSent.champ; scheduleRerender(); } });
  if (!theory) theory = new TheoryService({ cacheDir, onUpdate: () => { delete state.lastSent.champ; scheduleRerender(); } });
  state.theoryRunes = null;
  if (!coach.file) {
    coach = new CoachService({ lcu, file: path.join(cacheDir, 'coach-games.json') });
    coach.onUpdate = () => sendCoach();
  }
  state.tips = null;
  send('tips', tipIndex());
  if (!lola) {
    const slugOf = (id) => state.static.champs[id]?.slug || null;
    lola = new Lolalytics({ cache: new DiskCache(path.join(cacheDir, 'stats')), slugOf, tier: config.get().tier, region: config.get().region });
    lola.onUpdate = () => scheduleRerender(); // neue Daten sofort anzeigen
    pros = new Pros({ cache: new DiskCache(path.join(cacheDir, 'pros')), slugOf });
    pros.onUpdate = () => scheduleRerender();
    lolpros = new LolPros({ cache: new DiskCache(path.join(cacheDir, 'lolpros')) });
    lolpros.onUpdate = () => scheduleRerender();
    opgg = new OpGG({ cache: new DiskCache(path.join(cacheDir, 'opgg')) });
    opgg.onUpdate = () => { scheduleRerender(); sendPlayer(); };
  }
  lola.prune([state.static.patch, state.static.prevPatch].filter(Boolean));
  // Champion-Einstufung im Hintergrund; bis dahin grobe Ableitung aus Data Dragon.
  loadTraits(cacheDir, state.static.patch, state.static.champs)
    .then((t) => { state.traits = t; })
    .catch(() => {});
}

// Hover-Fenster: offizielle Beschreibungen, nach Icon-Adresse (so findet die Oberfläche sie an jedem Bild)
function tipIndex() {
  if (state.tips) return state.tips;
  const st = state.static;
  if (!st) return null;
  const tips = {};
  for (const it of Object.values(st.items || {})) {
    if (!it.tip || tips[it.icon]) continue;
    tips[it.icon] = { kind: 'Item', name: it.name, gold: it.gold || null, stats: it.tip.stats, text: it.tip.text || it.tip.plain };
  }
  for (const p of Object.values(st.runes?.perks || {})) if (p.tip) tips[p.icon] = { kind: 'Rune', name: p.name, text: p.tip };
  for (const s of st.runes?.styles || []) tips[s.icon] = { kind: 'Rune tree', name: s.name, text: s.tip || '' };
  for (const s of Object.values(st.spells || {})) if (s.tip) tips[s.icon] = { kind: 'Summoner spell', name: s.name, cd: s.tip.cd, text: s.tip.text };
  state.tips = tips;
  return tips;
}

async function checkPatch() {
  try {
    const version = await latestVersion();
    if (version !== state.static.version || state.static.offline) await initData();
  } catch {} // kein Internet: beim nächsten Mal wieder versuchen
}

const trait = (id) => state.traits[id] || (state.static.champs[id] ? fallbackTrait(state.static.champs[id]) : null);

// Welcher Patch hat bei lolalytics schon genug Daten?
function resolvePatch() {
  const { patch, prevPatch } = state.static;
  const cur = lola.list(patch, 'middle');
  if (cur === undefined) return { patch, pending: true };
  if (!prevPatch) return { patch };
  const prev = lola.list(prevPatch, 'middle');
  if (!cur.data) return { patch: prevPatch, fallback: true };
  // Vergleich mit dem Vorpatch, damit die Regel für jeden Rang passt (Challenger hat viel weniger Spiele als Gold).
  if (prev?.data?.analysed && cur.data.analysed < prev.data.analysed * MIN_PATCH_SHARE) return { patch: prevPatch, fallback: true };
  return { patch };
}

const unwrap = (entry) => (entry === undefined ? undefined : entry.data);

function accessor(patch) {
  const prev = state.static.prevPatch && state.static.prevPatch !== patch ? state.static.prevPatch : null;
  return {
    list: (pos) => unwrap(lola.list(patch, pos)),
    prevList: (pos) => (prev ? unwrap(lola.list(prev, pos)) : null),
    build: (id, pos) => unwrap(lola.build(patch, id, pos)),
    team: (id, pos) => unwrap(lola.team(patch, id, pos)),
    vs: (id, pos, vsId, vsPos) => unwrap(lola.vs(patch, id, pos, vsId, vsPos)),
    otpBuild: (id, pos) => unwrap(lola.build(patch, id, pos, OTP_TIER)),
    pros: (id, pos) => unwrap(pros.get(id, pos)),
  };
}

function dataStatus(dp, extraWarnings = []) {
  const t = lola.takeTracker();
  const s = lola.status();
  const warnings = [...extraWarnings];
  if (dp.fallback) warnings.push(`Patch ${state.static.patch} is new: not enough ${tierLabel(lola.tier)} games yet. Showing data from patch ${dp.patch}.`);
  if (state.static.offline) warnings.push('Could not check the current patch (no internet). Data may be outdated.');
  if (s.lastError && t.stale) warnings.push(`Update failed – showing the last saved data. (${s.lastError.message})`);
  else if (s.lastError && !t.used) warnings.push(`Statistics unavailable. (${s.lastError.message})`);
  else if (s.lastError) warnings.push(`Some data could not be loaded. (${s.lastError.message})`);
  return {
    patch: dp.patch,
    gamePatch: state.static.patch,
    tier: tierLabel(lola.tier) + (lola.region !== 'all' ? `, ${regionLabel(lola.region)}` : ''),
    region: lola.region,
    tierId: lola.tier,
    updatedAt: t.oldest,
    loading: s.loading,
    stale: t.stale > 0,
    warnings,
  };
}

// ---------- Ansichten ----------

function runesFor(result, D) {
  const my = result.myChampion;
  const source = config.get().runeSource;
  if (!my) return { state: 'none', source };
  let pos = result.position;
  let laneNote = null;
  // Hauptlane des Champions laut Tier-Listen
  let mainPos = null;
  let mainShare = 0;
  for (const p of POSITIONS) {
    const share = D.list(p)?.champs[my.id]?.pctLane || 0;
    if (share > mainShare) { mainShare = share; mainPos = p; }
  }
  if (!pos) pos = mainPos;
  if (!pos) return { state: 'loading', champ: my, source };

  if (source === 'pro') {
    let data = D.pros(my.id, pos);
    if (data && !data.matches.length && mainPos && mainPos !== pos) {
      laneNote = `No pro games with ${my.name} in ${POS_NAME[pos]}. Showing ${POS_NAME[mainPos]}.`;
      pos = mainPos;
      data = D.pros(my.id, pos);
    }
    const r = proAdvice({ champ: my, posName: POS_NAME[pos], pros: data, runes: state.static.runes, items: state.static.items, spells: state.static.spells, champs: state.static.champs, laneNote });
    return { ...r, source };
  }

  const get = source === 'otp' ? D.otpBuild : D.build;
  const minGames = source === 'otp' ? 100 : MIN_LANE_GAMES;
  let build = get(my.id, pos);
  if (build !== undefined && (!build || build.header.n < minGames) && mainPos && mainPos !== pos) {
    laneNote = `Not enough games for ${my.name} in ${POS_NAME[pos]}. Showing runes for ${POS_NAME[mainPos]}.`;
    pos = mainPos;
    build = get(my.id, pos);
  }
  // Matchup-Runen nur bei der Statistik des gewählten Rangs (für One-Tricks gibt es keine Matchup-Daten).
  const opp = source === 'stats' && result.laneOpponent && pos === result.position ? result.laneOpponent : null;
  const vs = opp ? D.vs(my.id, pos, opp.id, opp.pos) : null;
  const r = runeAdvice({ champ: my, posName: POS_NAME[pos], build, vs, opponent: opp?.champ || null, runes: state.static.runes, items: state.static.items, spells: state.static.spells, laneNote });
  return { ...r, source };
}

// Spielplan: mein Champion gegen den Lane-Gegner, dazu die frühe Lage aller Lanes.
// Skill-Reihenfolge des eigenen Champions (für die Build-Zeile im Spielplan)
function skillsFor(result, D) {
  const c = result.myChampion;
  if (!c || !result.position) return null;
  const build = D.build(c.id, result.position);
  if (!build?.skills) return null;
  const detail = championDetail(cacheDir, state.static.version, c, scheduleRerender) || null;
  return skillView(build.skills, build.order?.skillPriority, detail);
}

function gamePlanFor(result, D) {
  const me = result.myChampion;
  const opp = result.laneOpponent;
  const pos = result.position;

  // Lane-Übersicht: jede eigene Lane gegen den Gegner auf derselben Position
  const laneOverview = [];
  for (const a of result.allies) {
    if (!a.champ || !a.pos) continue;
    const e = result.enemyList.find((x) => x.pos === a.pos);
    if (!e) continue;
    const vs = D.vs(a.champ.id, a.pos, e.id, e.pos);
    const s = vs ? matchupSummary(vs) : null;
    laneOverview.push({ pos: a.pos, posName: POS_NAME[a.pos], ally: a.champ, enemy: e.champ, isMe: a.isMe, loading: vs === undefined, wr: s?.wr ?? null, n: s?.n ?? 0, early: s?.early ?? null, overall: s?.overall ?? null, phases: s?.phases ?? null });
  }

  // Jungle: Gank-Bewertung pro Lane aus den Fähigkeiten aller Beteiligten (ganks.js)
  let ganks = null;
  if (me && pos === 'jungle') {
    const LANES = [['top', ['top']], ['middle', ['middle']], ['bottom', ['bottom', 'utility']]];
    const alliesOn = (ps) => result.allies.filter((a) => a.champ && !a.isMe && ps.includes(a.pos)).map((a) => a.champ);
    const enemiesOn = (ps) => result.enemyList.filter((e) => e.champ && ps.includes(e.pos)).map((e) => e.champ);
    const involved = [me, ...LANES.flatMap(([, ps]) => [...alliesOn(ps), ...enemiesOn(ps)])];
    const details = new Map(involved.map((c) => [c.id, championDetail(cacheDir, state.static.version, c, scheduleRerender)]));
    if ([...details.values()].some((d) => d === undefined)) ganks = { state: 'loading' };
    else {
      try {
        const facts = (c) => (details.get(c.id) ? abilityFacts(details.get(c.id), c) : null);
        const earlyOf = (p) => laneOverview.find((l) => l.pos === p)?.early || 'even';
        const rows = gankRatings({
          me: facts(me),
          lanes: LANES.map(([p, ps]) => ({ pos: p, allies: alliesOn(ps).map(facts).filter(Boolean), enemies: enemiesOn(ps).map(facts).filter(Boolean), early: earlyOf(p) })),
        });
        ganks = { state: 'ok', rows };
      } catch (err) {
        console.error('Gank-Bewertung:', err);
      }
    }
  }
  const analysis = me && opp && pos
    ? analyzeMatchup({ me, opp: opp.champ, pos, vs: D.vs(me.id, pos, opp.id, opp.pos), meTrait: trait(me.id), oppTrait: trait(opp.id), laneOverview, ganks: ganks?.state === 'ok' })
    : { state: me ? 'no-opponent' : 'none', me };
  if (ganks) analysis.ganks = ganks;
  return { analysis, laneOverview };
}

// Für die besten Picks: Verlauf gegen den Lane-Gegner (WANN ist der Pick stark?)
function attachPickTiming(result, D) {
  const opp = result.laneOpponent;
  if (!opp || !result.position) return;
  for (const p of result.picks.slice(0, 3)) {
    const vs = D.vs(p.champ.id, result.position, opp.id, opp.pos);
    if (vs === undefined) { p.timing = { loading: true }; continue; }
    const s = vs ? matchupSummary(vs) : null;
    p.timing = s ? { opp: opp.champ, wr: s.wr, n: s.n, early: s.early, overall: s.overall, phases: s.phases } : null;
    // Gründe für die Karte (aufgeklappt)
    if (vs && s) {
      const a = analyzeMatchup({ me: p.champ, opp: opp.champ, pos: result.position, vs, meTrait: trait(p.champ.id), oppTrait: trait(opp.id) });
      if (a.state === 'ok') { p.timing.reasons = a.reasons; p.timing.headline = a.headline; }
    }
  }
}

// ---------- Spieler-Analyse ----------
// Rang ergänzen: op.gg (echte Bilanz, Peak aller Saisons) und lolpros (Peak für Profis). Der höhere Peak gewinnt.
function enrichRank(v, gn, tl) {
  if (!v.rank || !gn || !tl) return;
  const og = opgg && config.get().useOpgg ? opgg.get(gn, tl, state.region || 'EUW') : null;
  v.rank = applyOpgg(v.rank, og, allTimePeak(og));
  if (v.pro?.peak) v.rank = mergePeak(v.rank, v.pro.peak);
  if (og?.url) v.opggUrl = og.url;
}

// Champ Select: nur Spieler, deren Name der Client sichtbar macht (Ranked bleibt anonym), immer man selbst.
// Im Spiel: alle zehn aus der Spiel-Sitzung des Clients (die Namen stehen dann ohnehin im Ladebildschirm).
function visibleInSelect(m) {
  return Boolean(m.puuid) && m.nameVisibilityType !== 'HIDDEN';
}

function playersFor(session, inGame) {
  const champs = state.static.champs;
  const server = serverOf(state.region || 'EUW');
  const mePuuid = state.me?.puuid || null;
  const toView = (m, team) => {
    const isMe = Boolean(mePuuid && m.puuid === mePuuid) || (!inGame && m.cellId === session.localPlayerCellId);
    const puuid = m.puuid || (isMe ? mePuuid : null);
    const pv = playerView({
      puuid, gameName: m.gameName || null, tagLine: m.tagLine || null,
      championId: m.championId || m.championPickIntent || 0, team, pos: (m.assignedPosition || m.selectedPosition || '').toLowerCase() || null, isMe,
    }, puuid ? players.get(puuid) : null, champs);
    // Profi-Check, sobald Name und Tag bekannt sind
    const [gn, tl] = (pv.riotId || '').split('#');
    pv.pro = gn && tl && lolpros ? lolpros.get(gn, tl, server) : null;
    enrichRank(pv, gn, tl);
    return pv;
  };

  let allies = [];
  let enemies = [];
  let hiddenEnemies = false;
  let hiddenAllies = 0;
  if (inGame && state.inGameFlow) {
    const g = state.inGameFlow;
    const one = g.teamOne || [];
    const two = g.teamTwo || [];
    const mine = two.some((p) => p.puuid && p.puuid === mePuuid) ? two : one;
    const theirs = mine === one ? two : one;
    allies = mine.map((p) => toView(p, 'ally'));
    enemies = theirs.map((p) => toView(p, 'enemy'));
  } else {
    for (const m of session.myTeam || []) {
      const isMe = m.cellId === session.localPlayerCellId;
      if (isMe || visibleInSelect(m)) allies.push(toView(m, 'ally'));
      else hiddenAllies++;
    }
    const visEnemies = (session.theirTeam || []).filter(visibleInSelect);
    enemies = visEnemies.map((m) => toView(m, 'enemy'));
    hiddenEnemies = visEnemies.length === 0;
  }
  const all = [...allies, ...enemies];
  const proList = all.filter((p) => p.pro && p.pro.name);
  return { allies, enemies, hiddenEnemies, hiddenAllies, inGame, pros: proList.map((p) => ({ ...p.pro, side: p.team, champ: p.champ, isMe: p.isMe, riotId: p.riotId })), server };
}

function selectView(session, { inGame = false } = {}) {
  if (!inGame && !session.__fromGame) rememberSession(session);
  lola.resetTracker();
  const dp = resolvePatch();
  const D = accessor(dp.patch);
  const result = advise(session, {
    champs: state.static.champs,
    data: D,
    trait,
    role: POSITIONS.includes(config.get().role) ? config.get().role : 'auto', // 'all' und 'arena' sind nur Tierlisten
    pickable: state.pickable,
    mastery: config.get().useMastery ? state.mastery : null,
    laneOpponentId: state.laneOpponent?.key === sessionKey(session) ? state.laneOpponent.id : null,
    pool: poolOf(),
    form: config.get().useHistory ? myForm() : null,
    weights: config.get().weights,
  });
  if (result.position) state.lastPosition = result.position;
  const runes = runesFor(result, D);
  attachPickTiming(result, D);
  const plan = gamePlanFor(result, D);
  const warnings = [];
  if (state.mapId && state.mapId !== 11) warnings.push('This mode is not played on Summoner\'s Rift. The statistics come from Ranked Solo/Duo.');
  if (config.get().runeSource === 'pro' && pros.lastError) warnings.push(`Pro builds unavailable. (${pros.lastError.message})`);
  let playerInfo = null;
  try { playerInfo = playersFor(session, inGame); } catch (err) { console.error('Spieler-Analyse:', err); }
  const skills = skillsFor(result, D);
  const view = { ...result, mode: 'rift', runes, plan, skills, deepMatch: deepMatchFor(result, D, runes, skills), players: playerInfo, role: config.get().role, tier: lola.tier, runeSource: config.get().runeSource, inGame, data: dataStatus(dp, warnings) };
  if (inGame) {
    // Im Spiel: der Plan aus der Champ Select. Aus dem Spiel selbst wird nur gelesen, ob der Ladebildschirm vorbei ist.
    view.phase = 'IN_GAME';
    view.myAction = null;
    view.timeLeft = 0;
    view.loadingScreen = !state.gameLoaded;
    view.playersFirst = Date.now() - (state.loadingAt || 0) < PLAYERS_MS; // Spieler-Tab vorne, danach Spielplan
  }
  return view;
}

// Letzte Champ Select merken (auch auf der Festplatte), damit der Spielplan im Spiel sichtbar bleibt,
// selbst wenn die App während des Spiels neu gestartet wird.
function sessionFile() {
  return path.join(app.getPath('userData'), 'last-champ-select.json');
}
// Gleiche Champ Select / gleiches Spiel? (für den selbst gewählten Lane-Gegner)
function sessionKey(s) {
  return s?.gameId || s?.__gameId || null;
}
function rememberSession(session) {
  state.lastSession = session;
  const now = Date.now();
  if (now - (state.sessionSavedAt || 0) < 1000) return; // höchstens einmal pro Sekunde schreiben
  state.sessionSavedAt = now;
  try { fs.writeFileSync(sessionFile(), JSON.stringify({ at: now, session })); } catch {}
}
function recallSession(gameId) {
  const matches = (s) => s && !(gameId && s.gameId && s.gameId !== gameId); // gehört zu diesem Spiel?
  if (matches(state.lastSession)) return state.lastSession;
  try {
    const saved = JSON.parse(fs.readFileSync(sessionFile(), 'utf8'));
    if (Date.now() - saved.at > SESSION_MAX_AGE || !matches(saved.session)) return null;
    state.lastSession = saved.session;
    return saved.session;
  } catch {
    return null;
  }
}

async function loadMe() {
  if (state.meLoading) return;
  state.meLoading = true;
  try {
    const [me, region] = await Promise.all([
      lcu.get('/lol-summoner/v1/current-summoner').catch(() => null),
      lcu.get('/riotclient/region-locale').catch(() => null),
    ]);
    if (me?.puuid) state.me = me;
    if (region?.region) state.region = region.region;
  } finally {
    state.meLoading = false;
  }
}

async function loadMastery() {
  if (state.masteryLoading) return;
  state.masteryLoading = true;
  try {
    const list = await lcu.get('/lol-champion-mastery/v1/local-player/champion-mastery');
    const m = {};
    for (const e of Array.isArray(list) ? list : []) m[e.championId] = { level: e.championLevel, points: e.championPoints };
    state.mastery = m;
    scheduleRerender();
  } catch {
    state.mastery = state.mastery || {};
  } finally {
    state.masteryLoading = false;
  }
}

// Champion-Seite: frei wählbarer Champion, unabhängig von der Champ Select.
// Arena-Karte für einen Champion; teammates: IDs der eigenen Mitspieler
function arenaFor(champ, teammates = []) {
  if (!champ) return null;
  if (!arena) return { state: 'error', champ };
  const st = arena.statics(state.static.version);
  const raw = arena.champion(champ.id);
  if (st === undefined || raw === undefined) return { state: 'loading', champ };
  if (!st || !raw) return { state: 'error', champ };
  const v = arenaView(raw, { ...st, champs: state.static.champs, teammates });
  return v ? { state: 'ok', champ: { id: champ.id, name: champ.name, icon: champ.icon }, ...v } : { state: 'no-data', champ };
}

function champPageView() {
  const cv = state.champView;
  const champ = cv && state.static.champs[cv.id];
  if (!champ) return null;
  if (cv.mode === 'arena') {
    const card = arenaFor(champ);
    // Fähigkeiten-Icons wie auf der Summoner's-Rift-Seite (Data Dragon); fehlen sie noch, steht dort der Buchstabe
    if (card?.state === 'ok') card.abilities = championDetail(cacheDir, state.static.version, champ, scheduleRerender)?.spells || null;
    return { mode: 'arena', champ, lanes: [], arena: card, data: dataStatus(resolvePatch()) };
  }
  if (cv.mode === 'aram') return aramChampView(champ);
  lola.resetTracker();
  const dp = resolvePatch();
  const D = accessor(dp.patch);
  // Lanes, auf denen der Champion gespielt wird (Anteil laut Tier-Listen des gewählten Rangs)
  const lanes = POSITIONS.map((p) => {
    const e = D.list(p)?.champs[champ.id];
    return { pos: p, posName: POS_NAME[p], share: e?.pctLane ?? 0, games: e?.games ?? 0 };
  }).filter((l) => l.share >= 3 || l.pos === cv.pos).sort((a, b) => b.share - a.share);
  const pos = cv.pos || lanes[0]?.pos || null;
  if (!pos) return { state: 'loading', champ, lanes, data: dataStatus(dp) };
  const build = D.build(champ.id, pos);
  const detail = championDetail(cacheDir, state.static.version, champ, scheduleRerender);
  const runes = runesFor({ myChampion: champ, position: pos, laneOpponent: null }, D);
  const view = championView({ champ, pos, lanes, build, detail: detail || null, runes, items: state.static.items, champs: state.static.champs, tier: lola.tier, runeData: state.static.runes, spells: state.static.spells });
  if (view.spells) view.spells = view.spells.map((s) => ({ ...s, spells: s.ids.map((id) => state.static.spells[id]).filter(Boolean) }));
  view.deep = deepFor(champ, pos, view, runes);
  return { ...view, inPool: Boolean(poolOf()[pos]?.includes(champ.id)), poolFull: (poolOf()[pos] || []).length >= MAX_POOL, tier: lola.tier, runeSource: config.get().runeSource, data: dataStatus(dp) };
}

// Champion-Seite im ARAM-Tab: Statistik, Build und Runen aus ARAM, dazu der Bank-Helfer während der Champ Select
function aramChampView(champ) {
  lola.resetTracker();
  const dp = aramPatch();
  const build = unwrap(lola.aramBuild(dp.patch, champ.id));
  const detail = championDetail(cacheDir, state.static.version, champ, scheduleRerender);
  const r = runeAdvice({ champ, posName: 'ARAM', build, vs: null, opponent: null, runes: state.static.runes, items: state.static.items, spells: state.static.spells });
  const runes = { ...r, source: 'stats', aram: true };
  const view = championView({ champ, pos: null, lanes: [], build, detail: detail || null, runes, items: state.static.items, champs: state.static.champs, tier: 'all', runeData: state.static.runes, spells: state.static.spells });
  if (view.spells) view.spells = view.spells.map((x) => ({ ...x, spells: x.ids.map((id) => state.static.spells[id]).filter(Boolean) }));
  view.posName = 'ARAM';
  view.counters = null;
  view.deep = null;
  // Tipps zu First Blood und erstem Turm sind für Summoner's Rift geschrieben (Jungler, Seitenwellen, Vergleichswerte)
  if (view.dataTips) view.dataTips = view.dataTips.filter((t) => !['Snowball', 'Objectives'].includes(t.cat));
  const bench = state.aramSession ? aramBench(state.aramSession, aramData(dp, false).list, state.static.champs) : null;
  return { ...view, mode: 'aram', bench, data: aramDataStatus(dp) };
}

// Eigene Bilanz pro Champion aus den letzten Spielen auf Summoner's Rift (ohne Remakes)
function myForm() {
  const games = state.me?.puuid ? players.get(state.me.puuid)?.games : null;
  if (!games) return null;
  const out = {};
  for (const g of games) {
    if (!SR_QUEUES.has(g.queueId) || (g.duration && g.duration < 300) || g.win == null) continue;
    const f = (out[g.championId] ||= { games: 0, wins: 0 });
    f.games++;
    if (g.win) f.wins++;
  }
  return out;
}

// ---------- Coach: Stärken und Schwächen über die letzten Spiele ----------

// Nur Ranked (Solo/Duo und Flex): dort spielen beide Seiten ernsthaft, der Vergleich mit dem Lane-Gegner ist fair.
// Der Client liefert die letzten 50 Spiele; daraus bis zu 30 Ranked-Spiele, ausgewertet gesamt und pro Lane.
const COACH_QUEUES = new Set([420, 440]);
const COACH_GAMES = 30;
const COACH_POS = ['top', 'jungle', 'middle', 'bottom', 'utility'];
function coachPageView() {
  if (!state.me?.puuid) return { state: 'no-client' };
  const data = players.get(state.me.puuid);
  if (data === undefined) return { state: 'loading', done: 0, total: COACH_GAMES };
  const games = (data?.games || []).filter((g) => COACH_QUEUES.has(g.queueId) && !(g.duration && g.duration < 300)).slice(0, COACH_GAMES);
  const r = coach.get(games.map((g) => g.gameId), { mePuuid: state.me.puuid, champs: state.static.champs });
  const champs = state.static.champs;
  const all = coachView(r.summaries, { champs });
  const progress = { done: r.total - r.missing, total: r.total };
  if (all.state === 'empty') return r.missing ? { state: 'loading', ...progress } : { state: 'empty' };
  const views = { all };
  const roles = [{ key: 'all', name: 'All lanes', games: all.games }];
  for (const pos of COACH_POS) {
    const list = r.summaries.filter((g) => g.pos === pos);
    if (!list.length) continue;
    views[pos] = coachView(list, { champs, role: pos });
    roles.push({ key: pos, name: POS_NAME[pos], games: list.length });
  }
  return { state: 'ok', views, roles, mainRole: all.mainRole, progress };
}
function sendCoach() {
  if (!state.coachOpen || !state.static) return;
  try { send('coach', coachPageView()); } catch (err) { console.error('Coach:', err); }
}

// ---------- Champion-Pool ----------

function poolOf() {
  return cleanPool(config.get().pool, POSITIONS);
}

function poolPageView() {
  const po = state.poolOpen;
  if (!po) return null;
  lola.resetTracker();
  const dp = resolvePatch();
  const D = accessor(dp.patch);
  const pos = po.pos;
  const pool = poolOf();
  const champ = (id) => state.static.champs[id] || null;
  const v = analyzePool({ pos, pool: pool[pos], list: D.list(pos), buildOf: (id) => D.build(id, pos), champ, trait, mastery: config.get().useMastery ? state.mastery : null });
  const label = (x) => ({ ...x, gradeLabel: GRADES[x.grade] || null });
  if (v.members) v.members = v.members.map(label);
  if (v.groups) v.groups = v.groups.map((g) => ({ ...g, items: g.items.map(label) }));
  return { ...v, counts: Object.fromEntries(POSITIONS.map((p) => [p, pool[p].length])), tier: lola.tier, data: dataStatus(dp) };
}
function sendPool() {
  if (!state.poolOpen || !state.static || !lola) return;
  try { send('pool', poolPageView()); } catch (err) { console.error('Champion-Pool:', err); }
}

// Deeper Item Thinking: Items des Build-Schritts rechnerisch vergleichen (Spieldaten laden im Hintergrund)
function deepFor(champ, pos, view, runes) {
  try {
    if (!deepSupported(champ)) return deepView({ champ });
    if (view.state !== 'ok') return { state: 'loading' };
    const slots = slotsFrom(view.order);
    if (!slots.length) return { state: 'no-options' };
    const selection = normalizeSelection(slots, state.deepSel?.[`${champ.id}:${pos}`] || {});
    const need = neededItems(view.order, slots, selection);
    const version = state.static.version;
    if (!state.theoryRunes) state.theoryRunes = parseRunes(state.static.runes.perks);
    const d = deepView({
      champ, order: view.order, runePage: runes?.variants?.[0]?.page || null,
      priority: (view.skills?.priority || []).map((p) => p.key).join(''),
      kit: theory ? theory.kit(champ.ddId, version) : null,
      itemData: theory ? theory.items([...new Set([...need.base, ...need.candidates])], version) : null,
      runeData: state.theoryRunes, selection, patch: state.static.patch,
    });
    // Namen und Icons für die Anzeige
    const items = state.static.items;
    d.baseItemsInfo = (d.baseItems || []).map((id) => items[id] && { id, name: items[id].name, icon: items[id].icon }).filter(Boolean);
    const ks = d.runes?.keystone && state.static.runes.perks[d.runes.keystone];
    if (ks) d.runes.keystoneInfo = { name: ks.name, icon: ks.icon };
    return d;
  } catch (err) {
    console.error('Deeper Item Thinking:', err);
    return { state: 'error', message: err.message };
  }
}

// Champ Select / Spielplan: Deeper-Zeilen gegen die echten Gegner. Gemerkt, solange sich nichts ändert,
// weil die Ansicht bei jeder Änderung der Champ Select neu gebaut wird.
let deepMatchMemo = { key: null, value: null };
function deepMatchFor(result, D, runes, skills) {
  try {
    const champ = result.myChampion;
    const pos = result.position;
    if (!champ || !pos) return null;
    if (!deepSupported(champ)) return { state: 'unsupported' };
    const build = D.build(champ.id, pos);
    if (build === undefined) return { state: 'loading' };
    const order = buildOrder(build?.order, state.static.items);
    const slots = slotsFrom(order);
    if (!slots.length) return { state: 'no-options' };
    const version = state.static.version;
    if (!state.theoryRunes) state.theoryRunes = parseRunes(state.static.runes.perks);
    const kit = theory ? theory.kit(champ.ddId, version) : null;
    const itemData = theory ? theory.items(matchNeeded(order, slots), version) : null;
    const enemyChamps = (result.enemyList || []).map((e) => state.static.champs[e.id]).filter(Boolean);
    const page = runes?.variants?.[0]?.page || null;
    const priority = (skills?.priority || []).map((p) => p.key).join('');
    const ready = (x) => (x === undefined ? 'u' : x ? 'y' : 'n');
    const key = [champ.id, pos, version, state.static.patch, slots.map((s) => s.options.map((o) => o.id).join('-')).join('/'), enemyChamps.map((c) => c.id).join('-'), page?.perkIds?.join('-'), priority, ready(kit), ready(itemData), itemData ? Object.keys(itemData).length : 0].join('|');
    if (deepMatchMemo.key === key) return deepMatchMemo.value;
    const value = deepMatch({ champ, order, runePage: page, priority, kit, itemData, runeData: state.theoryRunes, enemyChamps, patch: state.static.patch });
    value.pos = pos;
    value.champId = champ.id;
    deepMatchMemo = { key, value };
    return value;
  } catch (err) {
    console.error('Deeper Item Thinking (Champ Select):', err);
    return { state: 'error', message: err.message };
  }
}

function sendChamp() {
  if (!state.champView) return;
  const v = champPageView();
  if (v) send('champ', v);
}

function isArena(flow) {
  const q = flow?.gameData?.queue;
  const mapId = flow?.map?.id ?? q?.mapId ?? null;
  return [1700, 1710].includes(q?.id) || mapId === 30 || q?.gameMode === 'CHERRY';
}

// Arena-Tierliste (op.gg, alle Regionen; Rang- und Regionfilter gelten hier nicht)
function arenaIdleView(dp) {
  const raw = arena ? arena.list() : null;
  const t = raw ? arenaTierView(raw, state.static.champs) : null;
  const poolAll = new Set(Object.values(poolOf()).flat());
  const rows = (t?.rows || []).map((r) => ({ ...r, inPool: poolAll.has(r.champ.id) }));
  return {
    mode: 'arena', role: 'arena', all: true, position: null, positionName: 'Arena',
    metaState: raw === undefined ? 'loading' : rows.length ? 'ok' : 'no-data',
    patch: t?.patch || null, rows, tier: lola.tier, lastGame: lastGameSummary(), data: dataStatus(dp),
  };
}

// Patch für ARAM: wie resolvePatch, aber nach den ARAM-Spielzahlen (nicht nach Ranked im gewählten Rang)
function aramPatch() {
  const { patch, prevPatch } = state.static;
  const cur = lola.aramList(patch);
  if (cur === undefined) return { patch, pending: true };
  if (!prevPatch) return { patch };
  const prev = lola.aramList(prevPatch);
  if (!cur.data) return { patch: prevPatch, fallback: true };
  if (prev?.data?.analysed && cur.data.analysed < prev.data.analysed * MIN_PATCH_SHARE) return { patch: prevPatch, fallback: true };
  return { patch };
}

// ARAM-Statistik (lolalytics, Queue 450, alle Ränge, gewählte Region); withPrev nur für die Tierliste (Trend)
function aramData(dp, withPrev = true) {
  const prev = withPrev && state.static.prevPatch && state.static.prevPatch !== dp.patch ? state.static.prevPatch : null;
  return { list: unwrap(lola.aramList(dp.patch)), prev: prev ? unwrap(lola.aramList(prev)) : null };
}
const aramDataStatus = (dp) => {
  const warn = dp.fallback ? [`Patch ${state.static.patch} is new: not enough ARAM games yet. Showing data from patch ${dp.patch}.`] : [];
  const d = dataStatus({ ...dp, fallback: false }, warn);
  return { ...d, tier: `All ranks${lola.region !== 'all' ? `, ${regionLabel(lola.region)}` : ''}` };
};

// ARAM-Tierliste: Note, Winrate, Pickrate, Spiele, Trend (kein Bann in ARAM)
function aramIdleView() {
  lola.resetTracker();
  const dp = aramPatch();
  const { list, prev } = aramData(dp);
  const t = list ? aramTierView(list, prev, state.static.champs, new Set(Object.values(poolOf()).flat())) : null;
  const rows = t?.rows || [];
  return {
    mode: 'aram', role: 'aram', all: true, position: null, positionName: 'ARAM',
    metaState: list === undefined ? 'loading' : rows.length ? 'ok' : 'no-data',
    avgWr: t?.avgWr ?? null, rows, movers: patchMovers(rows), tier: lola.tier, lastGame: lastGameSummary(), data: aramDataStatus(dp),
  };
}

// Startseite: stärkste Champions der gewählten Rolle im aktuellen Patch.
function idleView() {
  lola.resetTracker();
  const dp = resolvePatch();
  if (config.get().role === 'arena') return arenaIdleView(dp);
  if (config.get().role === 'aram') return aramIdleView();
  const D = accessor(dp.patch);
  const role = config.get().role;
  const all = role === 'all';
  const pos = POSITIONS.includes(role) ? role : state.lastPosition || 'middle';
  for (const p of POSITIONS) D.list(p); // alle Lanes aktuell halten (wird für Positionen und Bans gebraucht)
  const lanes = all ? POSITIONS : [pos];
  const lists = lanes.map((p) => [p, D.list(p), D.prevList(p)]);
  const loading = lists.some(([, l]) => l === undefined);
  const ok = lists.filter(([, l]) => l);
  const poolNow = poolOf();
  const rowsBy = new Map();
  for (const [p, list, prev] of ok) {
    for (const [id, c] of Object.entries(list.champs)) {
      if (!(c.rank > 0 && c.wr != null && state.static.champs[id])) continue;
      const pr = prev?.champs[id];
      const row = {
        champ: state.static.champs[id],
        pos: p,
        posName: POS_NAME[p],
        wr: c.wr, pr: c.pr, br: c.br, games: c.games,
        grade: c.grade || 0, gradeLabel: GRADES[c.grade] || null,
        inPool: poolNow[p].includes(Number(id)),
        strength: (c.wr - list.avgWr) * weight(c.games, K.meta) * nicheFactor(c.pr), // wie der Meta-Wert in der Bewertung
        trend: pr && pr.games >= 300 && pr.wr != null ? Math.round((c.wr - pr.wr) * 10) / 10 : null,
      };
      // Alle Rollen: jeder Champion einmal, auf seiner meistgespielten Lane
      const key = all ? id : `${id}_${p}`;
      const prevRow = rowsBy.get(key);
      if (!prevRow || row.games > prevRow.games) rowsBy.set(key, row);
    }
  }
  const rows = [...rowsBy.values()].sort((a, b) => (a.grade || 99) - (b.grade || 99) || b.strength - a.strength);
  const avg = ok.length ? ok.reduce((s, [, l]) => s + l.avgWr, 0) / ok.length : null;
  return {
    role,
    all,
    position: all ? null : pos,
    positionName: all ? 'All roles' : POS_NAME[pos],
    metaState: !ok.length ? (loading ? 'loading' : 'no-data') : 'ok',
    avgWr: avg,
    analysed: ok.length ? ok[0][1].analysed : null,
    rows,
    movers: patchMovers(rows),
    tier: lola.tier,
    lastGame: lastGameSummary(),
    data: dataStatus(dp),
  };
}

// Champ-Select-Ersatz aus der Spiel-Sitzung (App erst im Spiel gestartet): reicht für Spieler und Plan.
function sessionFromFlow(g) {
  const mePuuid = state.me?.puuid;
  if (!g || !mePuuid) return null;
  const one = g.teamOne || [];
  const two = g.teamTwo || [];
  const mine = two.some((p) => p.puuid === mePuuid) ? two : one;
  if (!mine.some((p) => p.puuid === mePuuid)) return null;
  const theirs = mine === one ? two : one;
  const pos = (p) => String(p.selectedPosition || '').toLowerCase().replace('none', '');
  const conv = (list, off) => list.map((p, i) => ({ cellId: off + i, championId: p.championId || 0, championPickIntent: 0, assignedPosition: pos(p), puuid: p.puuid }));
  const myTeam = conv(mine, 0);
  return { __fromGame: true, __gameId: g.gameId || null, myTeam, theirTeam: conv(theirs, 5), localPlayerCellId: myTeam.find((m) => m.puuid === mePuuid).cellId, actions: [], bans: { myTeamBans: [], theirTeamBans: [] }, timer: { phase: 'FINALIZATION' } };
}

// ---------- Spielersuche ----------

function playerPageView() {
  const pp = state.playerOpen;
  if (!pp) return null;
  if (pp.global) return globalPlayerView(pp);
  if (pp.error) return { state: 'error', query: pp.query, message: pp.error };
  if (!pp.puuid) return { state: 'loading', query: pp.query };
  const v = profileView(pp.puuid, players.get(pp.puuid), { champs: state.static.champs, items: state.static.items, version: state.static.version });
  v.query = pp.query;
  v.isMe = Boolean(state.me && state.me.puuid === pp.puuid);
  if (v.isMe) for (const q of v.queues || []) for (const g of q.recent) { const h = lpTrack.get(g.gameId); if (h) g.lp = h.delta; }
  if (v.riotId && lolpros) {
    const [gn, tl] = v.riotId.split('#');
    v.pro = lolpros.get(gn, tl, serverOf(state.region || 'EUW')) || null;
    enrichRank(v, gn, tl);
  }
  v.region = state.region || null;
  return v;
}
function sendPlayer() {
  if (!state.playerOpen || !state.static) return;
  try { send('player', playerPageView()); } catch (err) { console.error('Spielerseite:', err); }
}

// Spieler auf einem anderen Server: Rang, Bilanz und Saison-Historie von op.gg.
// Match-Verlauf und Champion-Werte gibt der Client nur für den eigenen Server heraus.
function globalPlayerView(pp) {
  const [gn, tl] = pp.query.split('#').map((x) => x.trim());
  const base = { state: 'global', query: pp.query, region: pp.region, regions: REGION_LIST, ownRegion: serverOf(state.region || ''), reason: pp.reason || null };
  if (!config.get().useOpgg) return { ...base, disabled: true };
  if (!pp.region) return { ...base, data: null };
  const og = opgg ? opgg.get(gn, tl, pp.region) : null;
  if (og === undefined) return { ...base, loading: true };
  if (!og) return { ...base, data: null, notFound: true };
  const peak = allTimePeak(og);
  const pro = lolpros ? lolpros.get(gn, tl, pp.region) : null;
  let rank = rankFromOpgg(og, peak);
  if (pro?.peak) rank = mergePeak(rank, pro.peak);
  return { ...base, data: { rank, seasons: og.solo?.seasons || [], flexSeasons: og.flex?.seasons || [], url: og.url }, pro: pro || null };
}

// Vorschläge beim Tippen (nur Spieler, die der Client kennt)
const known = { at: 0, list: [], loading: null };
const iconOf = new Map(); // puuid -> Profilbild-ID
async function knownPlayers() {
  if (Date.now() - known.at < 60 * 1000) return known.list;
  if (known.loading) return known.loading;
  known.loading = (async () => {
    const get = (p) => lcu.get(p).catch(() => null);
    const [friends, recent] = lcu.creds ? await Promise.all([get('/lol-chat/v1/friends'), get('/lol-match-history/v1/recently-played-summoners')]) : [null, null];
    const cached = [...players.cache.entries()].map(([puuid, e]) => ({ puuid, gameName: e.data?.gameName, tagLine: e.data?.tagLine, icon: e.data?.icon }));
    const me = state.me ? { puuid: state.me.puuid, gameName: state.me.gameName, tagLine: state.me.tagLine, icon: state.me.profileIconId } : null;
    known.list = collectKnown({ me, friends: Array.isArray(friends) ? friends : [], recent: Array.isArray(recent) ? recent : [], cached });
    known.at = Date.now();
    known.loading = null;
    return known.list;
  })();
  return known.loading;
}
async function suggestPlayers(q) {
  const hits = matchPlayers(await knownPlayers(), q, 6);
  // fehlende Profilbilder nachladen (lokal, schnell)
  await Promise.all(hits.filter((h) => h.icon == null && h.puuid).map(async (h) => {
    if (!iconOf.has(h.puuid)) {
      const s = await lcu.get(`/lol-summoner/v2/summoners/puuid/${h.puuid}`).catch(() => null);
      iconOf.set(h.puuid, s?.profileIconId ?? null);
    }
    h.icon = iconOf.get(h.puuid);
  }));
  const v = state.static?.version;
  const SRC = { you: 'You', friend: 'Friend', recent: 'Played with recently', seen: 'From a recent game' };
  return hits.map((h) => ({
    puuid: h.puuid, riotId: `${h.gameName}#${h.tagLine}`, note: SRC[h.source],
    icon: h.icon != null && v ? `https://ddragon.leagueoflegends.com/cdn/${v}/img/profileicon/${h.icon}.png` : null,
  }));
}

async function lookupPlayer(query) {
  const q = String(query || '').trim();
  const [gameName, tagLine] = q.split('#').map((x) => x && x.trim());
  state.playerOpen = { query: q, puuid: null };
  // Tag nennt einen anderen Server (z. B. #KR1): gleich weltweit über op.gg
  const tagRegion = regionFromTag(tagLine);
  if (!state.forceLocal && gameName && tagLine && tagRegion && state.region && tagRegion !== serverOf(state.region)) {
    state.playerOpen = { query: q, global: true, region: tagRegion, reason: 'tag' };
    delete state.lastSent.player;
    return sendPlayer();
  }
  delete state.lastSent.player;
  sendPlayer();
  if (!lcu.creds) {
    state.playerOpen.error = 'The League client must be running for player lookups.';
    return sendPlayer();
  }
  if (!gameName || !tagLine) {
    state.playerOpen.error = 'Enter the full Riot ID with tag, e.g. Name#EUW.';
    return sendPlayer();
  }
  const tries = [
    () => lcu.get(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`),
    () => lcu.get(`/lol-summoner/v1/summoners?name=${encodeURIComponent(`${gameName}#${tagLine}`)}`),
  ];
  let puuid = null;
  for (const t of tries) {
    try {
      const r = await t();
      puuid = r?.puuid || (Array.isArray(r) ? r[0]?.puuid : null) || null;
    } catch {}
    if (puuid) break;
  }
  if (state.playerOpen?.query !== q) return; // inzwischen etwas anderes gesucht
  if (!puuid) {
    // nicht auf dem eigenen Server: weltweit suchen (Server wählbar)
    state.playerOpen = { query: q, global: true, region: tagRegion || null, reason: 'not-found' };
  } else state.playerOpen.puuid = puuid;
  sendPlayer();
}

// ---------- Rückblick ----------

let gcCache = { key: null, value: null }; // letztes Zeugnis "Your game"
function recapPageView() {
  const id = state.recapOpen;
  if (!id) return null;
  const entry = recaps.get(id);
  const v = recapView(entry, { mePuuid: state.me?.puuid, champs: state.static.champs, items: state.static.items, spells: state.static.spells });
  // Coach für genau dieses Spiel (nur Summoner's Rift mit Timeline); Vergleich mit den gespeicherten eigenen Spielen
  let mine = null;
  // nur neu rechnen, wenn sich Spiel, Timeline, Konto oder gespeicherte Spiele ändern
  const gcKey = entry?.game && entry.timeline ? `${id}:${entry.timeline.frames?.length}:${state.me?.puuid}:${Object.keys(coach.store || {}).length}:${state.static.champs ? 1 : 0}` : null;
  if (gcKey && gcKey === gcCache.key) mine = gcCache.value;
  else if (gcKey) {
    try { mine = gameCoach(entry.game, entry.timeline, { mePuuid: state.me?.puuid, champs: state.static.champs, history: Object.values(coach.store || {}) }); } catch (e) { console.warn('gameCoach', e?.message); } // Fehler im Zeugnis darf den Rückblick nicht leeren
    gcCache = { key: gcKey, value: mine };
  }
  return { ...v, gameId: id, coach: mine };
}
// Kurzfassung des letzten eigenen Spiels für die Startseite (auch wenn der Rückblick geschlossen wurde)
function lastGameSummary() {
  const lg = state.lastGame;
  if (!lg || lg.champ) return lg || null;
  try {
    const v = recapView(recaps.get(lg.gameId), { mePuuid: state.me?.puuid, champs: state.static.champs, items: state.static.items, spells: state.static.spells });
    const me = v.state === 'ok' && v.hasMe ? v.teams[0].players.find((p) => p.isMe) : null;
    if (me) state.lastGame = { gameId: lg.gameId, win: v.win, champ: me.champ, kda: `${me.k}/${me.d}/${me.a}`, at: v.at, queue: v.queue, duration: v.duration };
  } catch {}
  const h = state.lastGame && lpTrack.get(state.lastGame.gameId);
  return state.lastGame && h ? { ...state.lastGame, lp: h.delta } : state.lastGame;
}

function sendRecap() {
  if (!state.recapOpen || !state.static) return;
  try {
    const v = recapPageView();
    send('recap', v);
    // für die Startseite: kurze Zusammenfassung des letzten eigenen Spiels
    if (v?.state === 'ok' && v.hasMe && String(v.gameId) === String(state.lastGame?.gameId)) {
      const me = v.teams[0].players.find((p) => p.isMe);
      state.lastGame = { gameId: v.gameId, win: v.win, champ: me?.champ || null, kda: me ? `${me.k}/${me.d}/${me.a}` : null, at: v.at, queue: v.queue, duration: v.duration };
    }
  } catch (err) { console.error('Rückblick:', err); }
}

// ---------- Schleife ----------

async function tick() {
  try {
    if (!state.static) {
      if (Date.now() < (state.retryInitAt || 0)) return;
      setStatus('Loading patch and champion data …');
      state.retryInitAt = Date.now() + 10_000; // bei Fehler (kein Internet) erst nach 10 s erneut
      await initData();
    }
    if (!lcu.creds) {
      const ok = await lcu.connect();
      if (!ok) {
        setStatus(MOCK ? 'Waiting for mock client (npm run mock)' : 'League client not found – please start League', 'offline');
        send('idle', idleView());
        sendChamp();
        return;
      }
    }

    const phase = await lcu.get('/lol-gameflow/v1/gameflow-phase');
    if (phase !== state.lastPhase) state.lastSent = { status: state.lastSent.status }; // Ansicht wechselt: neu senden
    // Mastery: einmal pro Verbindung und nach jedem Spiel neu (nur lesen, aus dem lokalen Client)
    if (!state.mastery || (state.lastPhase === 'EndOfGame' && phase !== 'EndOfGame')) loadMastery();
    if (!state.me) loadMe();
    if (phase === 'ChampSelect') {
      if (state.lastPhase !== 'ChampSelect') {
        const [ids, flow] = await Promise.all([
          lcu.get('/lol-champ-select/v1/pickable-champion-ids').catch(() => null),
          lcu.get('/lol-gameflow/v1/session').catch(() => null),
        ]);
        state.pickable = Array.isArray(ids) && ids.length ? new Set(ids) : null;
        state.mapId = flow?.map?.id ?? flow?.gameData?.queue?.mapId ?? null;
        state.arena = isArena(flow); // Arena: eigene Builds statt Summoner's Rift
        state.aram = isAram(flow); // ARAM: Champion-Seite mit Bank-Helfer statt Live-Ansicht
        state.aramOpen = null;
        // Minimiert? Wiederherstellen ohne Fokus zu stehlen und in der Taskleiste blinken
        if (win && !win.isDestroyed() && win.isMinimized()) {
          win.showInactive();
          win.flashFrame(true);
          if (!win.listenerCount('focus')) win.once('focus', () => win.flashFrame(false)); // nicht bei jedem Requeue neu anhängen
        }
      }
      const session = await lcu.get('/lol-champ-select/v1/session');
      if (session && state.arena) {
        // Arena: keine Live-Ansicht. Startseite bleibt; beim Einlocken öffnet sich die Arena-Seite des Champions (einmal pro Lock).
        setStatus('Champ Select', 'live');
        state.view = 'idle';
        send('idle', arenaIdleView(resolvePatch())); // Arena-Tierliste, egal welche Rolle eingestellt ist
        const id = arenaLockedChampion(session);
        const key = id ? `${session.gameId || ''}:${id}` : null;
        if (key && key !== state.arenaLock) {
          state.arenaLock = key;
          state.champView = { id, pos: null, mode: 'arena' };
          delete state.lastSent.champ;
          if (win && !win.isDestroyed()) win.webContents.send('arena-lock', id);
          sendChamp();
        }
      } else if (session && state.aram) {
        // ARAM: keine Live-Ansicht. Die ARAM-Seite des eigenen Champions öffnet sich und folgt jedem Tausch.
        setStatus('Champ Select', 'live');
        state.view = 'idle';
        state.aramSession = session;
        send('idle', aramIdleView());
        const bench = aramBench(session, null, state.static.champs);
        const key = bench ? `${session.gameId || ''}:${bench.mine}` : null;
        if (key && key !== state.aramOpen) {
          state.aramOpen = key;
          state.champView = { id: bench.mine, pos: null, mode: 'aram' };
          delete state.lastSent.champ;
          if (win && !win.isDestroyed()) win.webContents.send('aram-open', bench.mine);
        }
      } else if (session) {
        setStatus('Champ Select', 'live');
        state.view = 'select';
        send('select', selectView(session));
      }
    } else if (IN_GAME_PHASES.has(phase)) {
      if (!IN_GAME_PHASES.has(state.lastPhase)) {
        const flow = await lcu.get('/lol-gameflow/v1/session').catch(() => null);
        state.inGameSession = recallSession(flow?.gameData?.gameId || null);
        state.inGameFlow = flow?.gameData || null;
        if (flow) state.arena = isArena(flow); // auch wenn die App erst im Spiel startet
        if (flow) state.aram = isAram(flow);
        state.aramSession = null; // Bank-Helfer nur in der Champ Select
        // eigener Rang vor dem Spiel (für LP +/- im Match-Verlauf)
        const qid = flow?.gameData?.queue?.id;
        if (flow?.gameData?.gameId && (qid === 420 || qid === 440)) {
          lcu.get('/lol-ranked/v1/current-ranked-stats').then((st) => lpTrack.start(flow.gameData.gameId, qid, st)).catch(() => {});
        }
        state.gameLoaded = false;
        state.loadingAt = Date.now();
        state.recapOpen = null;
      }
      if (!state.inGameSession && state.inGameFlow) state.inGameSession = sessionFromFlow(state.inGameFlow);
      // Ladebildschirm vorbei, sobald das Spiel eine Spielzeit meldet.
      if (!state.gameLoaded && phase !== 'GameStart') {
        const t = await lcu.liveGameTime();
        if (t != null && t > 0) state.gameLoaded = true;
      }
      setStatus(state.gameLoaded ? 'In game' : 'Loading screen', 'live');
      if (state.inGameSession && !state.arena && !state.aram) { // Arena und ARAM: im Spiel keine Live-Ansicht
        state.view = 'game';
        send('select', selectView(state.inGameSession, { inGame: true }));
      } else {
        state.view = 'idle';
        send('idle', state.aram ? aramIdleView() : idleView()); // ARAM: weiter die ARAM-Tierliste
      }
    } else {
      // Spiel vorbei: Rückblick öffnen (einmal pro Spiel)
      if (END_PHASES.has(phase)) {
        let gid = state.inGameFlow?.gameId || null;
        if (!gid && !state.endChecked) {
          state.endChecked = true;
          const eog = await lcu.get('/lol-end-of-game/v1/eog-stats-block').catch(() => null);
          gid = eog?.gameId || null;
          if (gid) state.inGameFlow = { gameId: gid };
        }
        if (gid && state.recapShownFor !== gid && !state.arena) { // Arena: kein Rückblick (nur Tierliste und Champion-Seite)
          state.recapShownFor = gid;
          state.recapOpen = gid;
          state.lastGame = { gameId: gid };
          delete state.lastSent.recap;
          sendRecap();
        }
      } else state.endChecked = false;
      // neuer Rang nach dem Spiel: höchstens alle 5 s nachsehen, bis er da ist
      if (lpTrack.pending() && Date.now() - (state.lpCheckedAt || 0) > 5000) {
        state.lpCheckedAt = Date.now();
        lcu.get('/lol-ranked/v1/current-ranked-stats').then((st) => {
          if (lpTrack.settle(st) && !lpTrack.pending()) { players.cache.delete(state.me?.puuid); delete state.lastSent.player; sendPlayer(); scheduleRerender(); }
        }).catch(() => {});
      }
      const names = { None: 'Client connected', Lobby: 'In lobby', Matchmaking: 'In queue', ReadyCheck: 'Match found', InProgress: 'In game', EndOfGame: 'Game over' };
      setStatus(names[phase] || 'Client connected', 'connected');
      state.view = 'idle';
      send('idle', idleView());
    }
    if (phase !== 'ChampSelect') state.aramSession = null; // Bank-Helfer nur in der Champ Select (auch nach einem Dodge)
    state.lastPhase = phase;
    sendChamp();
    if (state.recapOpen) sendRecap();
  } catch (err) {
    if (lcu.creds && state.static) console.error('Fehler im Ablauf:', err); // Programmfehler sichtbar machen (Konsole)
    if (!state.static) setStatus(err.message, 'error');
    else if (!lcu.creds) {
      // Client nicht erreichbar (geschlossen oder veraltete lockfile): Startseite weiter anzeigen.
      setStatus(MOCK ? 'Waiting for mock client (npm run mock)' : 'League client not reachable – please start League', 'offline');
      state.lastPhase = null;
      try {
        send('idle', idleView());
      } catch {}
    }
  } finally {
    setTimeout(tick, POLL_MS);
  }
}

// ---------- IPC ----------

ipcMain.handle('get-settings', () => ({ ...config.get(), mock: MOCK, tiers: TIERS, regions: REGIONS }));
ipcMain.handle('set-region', (_e, region) => {
  const r = config.set({ region: validRegion(region) }).region;
  lola?.setRegion(r);
  rerender();
  return r;
});
ipcMain.handle('set-tier', (_e, tier) => {
  const t = config.set({ tier: validTier(tier) }).tier;
  lola?.setTier(t);
  rerender();
  return t;
});
ipcMain.handle('get-champions', () => (state.static
  ? Object.values(state.static.champs).map((c) => ({ id: c.id, name: c.name, icon: c.icon })).sort((a, b) => a.name.localeCompare(b.name, 'en'))
  : []));
ipcMain.handle('open-champion', (_e, id, pos, mode) => {
  state.champView = { id: Number(id), pos: POSITIONS.includes(pos) ? pos : null, mode: ['arena', 'aram'].includes(mode) ? mode : 'rift' };
  delete state.lastSent.champ;
  sendChamp();
});
ipcMain.handle('close-champion', () => { state.champView = null; });
// Auswahl im Deeper-Item-Thinking-Panel (Build-Schritt, Items A/B, Level)
ipcMain.handle('deep-select', (_e, sel) => {
  const cv = state.champView;
  if (!cv) return;
  const pos = cv.pos || champPageView()?.pos;
  state.deepSel = { ...(state.deepSel || {}), [`${cv.id}:${pos}`]: { slot: Number(sel?.slot), a: Number(sel?.a), b: Number(sel?.b), level: Number(sel?.level) } };
  delete state.lastSent.champ;
  sendChamp();
});
ipcMain.handle('open-pool', (_e, pos) => {
  const p = POSITIONS.includes(pos) ? pos : POSITIONS.includes(config.get().role) ? config.get().role : state.lastPosition || 'middle';
  state.poolOpen = { pos: p };
  delete state.lastSent.pool;
  sendPool();
  return p;
});
ipcMain.handle('close-pool', () => { state.poolOpen = null; });
ipcMain.handle('open-coach', () => { state.coachOpen = true; delete state.lastSent.coach; sendCoach(); });
ipcMain.handle('close-coach', () => { state.coachOpen = false; });
// Champion in den Pool einer Rolle aufnehmen oder entfernen (on = true/false)
ipcMain.handle('pool-toggle', (_e, pos, id, on) => {
  if (!POSITIONS.includes(pos)) return poolOf();
  const pool = poolOf();
  const cid = Number(id);
  const list = pool[pos].filter((x) => x !== cid);
  if (on && list.length < MAX_POOL) list.push(cid);
  pool[pos] = list;
  config.set({ pool });
  rerender();
  return pool;
});

ipcMain.handle('lookup-player', (_e, query) => { lookupPlayer(query); });
ipcMain.handle('suggest-players', (_e, q) => suggestPlayers(String(q || '')).catch(() => []));
ipcMain.handle('get-me', () => (state.me?.puuid ? { puuid: state.me.puuid, label: `${state.me.gameName || ''}#${state.me.tagLine || ''}` } : null));
ipcMain.handle('open-player', (_e, puuid, label) => {
  state.playerOpen = { query: label || '', puuid: String(puuid) };
  delete state.lastSent.player;
  sendPlayer();
});
ipcMain.handle('close-player', () => { state.playerOpen = null; });
ipcMain.handle('player-region', (_e, region) => {
  if (!state.playerOpen) return;
  if (region === 'LOCAL') return lookupPlayerLocal(state.playerOpen.query);
  state.playerOpen = { query: state.playerOpen.query, global: true, region: REGION_LIST.includes(region) ? region : null, reason: 'manual' };
  delete state.lastSent.player;
  sendPlayer();
});
// eigener Server ausdrücklich gewählt: normale Suche ohne Umleitung über den Tag
function lookupPlayerLocal(query) {
  state.forceLocal = true;
  return lookupPlayer(query).finally(() => { state.forceLocal = false; });
}
ipcMain.handle('open-recap', (_e, gameId) => {
  state.recapOpen = Number(gameId) || gameId;
  delete state.lastSent.recap;
  sendRecap();
});
ipcMain.handle('close-recap', () => { state.recapOpen = null; });
ipcMain.handle('import-runes', async (_e, payload) => {
  try {
    return await importRunes(lcu, payload || {});
  } catch (err) {
    return { ok: false, message: err.message };
  }
});
ipcMain.handle('import-items', async (_e, payload) => {
  try {
    const { me, ...res } = await importItemSet(lcu, payload || {});
    if (me?.puuid) state.me = me;
    return res;
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

ipcMain.handle('set-rune-source', (_e, source) => {
  const s = config.set({ runeSource: RUNE_SOURCES.includes(source) ? source : 'stats' }).runeSource;
  rerender();
  return s;
});
ipcMain.handle('save-settings', (_e, patch) => {
  if (patch && 'accent' in patch && !/^#[0-9a-f]{6}$/i.test(String(patch.accent))) delete patch.accent;
  const before = config.get();
  const cfg = config.set(patch);
  if (cfg.alwaysOnTop !== before.alwaysOnTop) win.setAlwaysOnTop(cfg.alwaysOnTop);
  if (cfg.leaguePath !== before.leaguePath) { lcu.creds = null; state.mastery = null; state.me = null; } // mit neuem Pfad neu verbinden
  if (cfg.useMastery !== before.useMastery || cfg.useOpgg !== before.useOpgg || cfg.useHistory !== before.useHistory || JSON.stringify(cfg.weights) !== JSON.stringify(before.weights)) rerender();
  return cfg;
});
// Sofort neu rechnen statt auf den nächsten Durchlauf zu warten (sonst spürbare Verzögerung).
function rerender() {
  if (!state.static || !lola) return;
  try {
    if (state.view === 'select' && state.lastSession) send('select', selectView(state.lastSession));
    else if (state.view === 'game' && state.inGameSession) send('select', selectView(state.inGameSession, { inGame: true }));
    else send('idle', idleView());
    sendChamp();
    sendPlayer();
    sendRecap();
    sendPool();
    sendCoach();
  } catch {}
}
let rerenderTimer = null;
function scheduleRerender() {
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(rerender, 60); // mehrere Antworten kurz hintereinander zusammenfassen
}

ipcMain.handle('set-role', (_e, role) => {
  const r = config.set({ role: POSITIONS.includes(role) || role === 'all' || role === 'arena' || role === 'aram' ? role : 'auto' }).role;
  rerender();
  return r;
});
// Lane-Gegner selbst festlegen (null = wieder automatisch schätzen)
ipcMain.handle('set-lane-opponent', (_e, id) => {
  const session = state.view === 'game' ? state.inGameSession : state.lastSession;
  state.laneOpponent = id ? { id: Number(id), key: sessionKey(session) } : null;
  rerender();
  return true;
});
ipcMain.handle('get-tips', () => tipIndex());
ipcMain.handle('refresh-data', async () => {
  await checkPatch();
  lola?.forceRefresh();
});

app.whenReady().then(() => {
  config.load();
  config.set({ role: 'all' }); // jeder Start beginnt mit allen Champions, nicht mit einer Rolle
  createWindow();
  tick();
  setInterval(checkPatch, PATCH_CHECK_MS);
  if (!MOCK) setTimeout(checkForUpdate, 10000);

  // Entwickler-Hilfe: COACH_CAPTURE=<ordner> speichert nach einigen Sekunden einen Screenshot.
  if (process.env.COACH_CAPTURE) {
    setTimeout(async () => {
      const dir = process.env.COACH_CAPTURE;
      // optional vorher etwas anklicken, z. B. COACH_CAPTURE_CLICK=".card"
      if (process.env.COACH_CAPTURE_CLICK) {
        await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.COACH_CAPTURE_CLICK)})?.click()`);
        await new Promise((r) => setTimeout(r, Number(process.env.COACH_CAPTURE_WAIT || 500)));
        if (process.env.COACH_CAPTURE_JS) await win.webContents.executeJavaScript(process.env.COACH_CAPTURE_JS);
        if (process.env.COACH_CAPTURE_SCROLL) await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.COACH_CAPTURE_SCROLL)})?.scrollBy(0, 640)`);
        await new Promise((r) => setTimeout(r, 400));
      }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'window.png'), (await win.webContents.capturePage()).toPNG());
      console.log(`Screenshot gespeichert in ${dir}`);
    }, Number(process.env.COACH_CAPTURE_DELAY || 12_000));
  }
});

app.on('window-all-closed', () => app.quit());
