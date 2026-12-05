// Simuliert die League Client API (LCU) auf http://127.0.0.1:2997 zum Testen ohne League.
// Simuliert wird nur der Client (wer wählt wann welchen Champion, Spielerprofile, Match-Verlauf).
// Alle Champion-Statistiken kommen auch im Mock-Modus echt von lolalytics.
// Ablauf in Schleife: Lobby -> Champ Select (Planung, Bans, Picks) -> Ladebildschirm -> Spiel -> Spielende -> Lobby.
// Start: npm run mock   (Option: --length 90 = Sekunden pro Champ Select)
const http = require('http');

const lenArg = process.argv.indexOf('--length');
const SELECT_LEN = lenArg > 0 ? Number(process.argv[lenArg + 1]) : 60;
const cellArg = process.argv.indexOf('--cell');
const ARENA = process.argv.includes('--arena'); // Champ Select im Arena-Modus (Queue 1700)
const ARAM = process.argv.includes('--aram'); // Champ Select im ARAM (Queue 450): Champion sofort zugeteilt, Bank zum Tauschen
const MY_CELL = cellArg > 0 ? Number(process.argv[cellArg + 1]) : 2; // eigene Position im Team (0 = Top … 4 = Support)

const C = {
  Ahri: 103, Syndra: 134, Orianna: 61, Zed: 238, Yasuo: 157, Lux: 99, Garen: 86, Darius: 122,
  LeeSin: 64, Vi: 254, Jinx: 222, Caitlyn: 51, Thresh: 412, Blitzcrank: 53, Malphite: 54,
  Katarina: 55, Fizz: 105, Viktor: 112, LeBlanc: 7, Talon: 91, Nautilus: 111, Ezreal: 81, Sett: 875, Graves: 104,
};

// ---------- Ablauf ----------

let cycleStart = Date.now();
const GAME_LEN = 25;
const LOADING_LEN = 8;  // die ersten Sekunden des Spiels = Ladebildschirm
const END_LEN = 15;
const CYCLE = 5 + SELECT_LEN + GAME_LEN + END_LEN;

// Jede Runde des Mock-Ablaufs ist ein eigenes "Spiel".
const gameIdAt = () => 9000 + Math.floor((Date.now() - cycleStart) / 1000 / CYCLE);

function phaseAt(sec) {
  if (sec < 5) return 'Lobby';
  if (sec < 5 + SELECT_LEN) return 'ChampSelect';
  if (sec < 5 + SELECT_LEN + GAME_LEN) return 'InProgress';
  return 'EndOfGame';
}

// ---------- Spieler ----------

const POS = ['top', 'jungle', 'middle', 'bottom', 'utility'];
// solo: [Tier, Division, LP, Siege, Niederlagen] · peak: Vorsaison
const PLAYERS = [
  { puuid: 'mock-p0', name: 'Gravel', tag: 'EUW', level: 212, solo: ['GOLD', 'I', 61, 48, 41], peak: ['PLATINUM', 'III'], champ: C.Garen, mains: [[C.Garen, 6], [C.Darius, 3], [C.Sett, 2]], wr: 0.54 },
  { puuid: 'mock-p1', name: 'Vi Monster', tag: '1234', level: 388, solo: ['PLATINUM', 'II', 12, 61, 55], peak: ['EMERALD', 'IV'], champ: C.Vi, mains: [[C.Vi, 20], [C.LeeSin, 1]], wr: 0.53 },
  { puuid: 'mock-p2', name: 'You', tag: 'EUW', level: 156, solo: ['EMERALD', 'III', 44, 37, 31], peak: ['EMERALD', 'II'], champ: C.Ahri, mains: [[C.Syndra, 6], [C.Ahri, 4], [C.Zed, 2], [C.Lux, 1]], wr: 0.55 },
  { puuid: 'mock-p3', name: 'Jinxed', tag: 'EUW', level: 97, solo: ['SILVER', 'I', 88, 22, 26], peak: ['GOLD', 'IV'], champ: C.Jinx, mains: [[C.Ezreal, 7], [C.Caitlyn, 3]], wr: 0.46, masteryOverride: { [C.Jinx]: [1, 900] } },
  { puuid: 'mock-p4', name: 'Lumi', tag: 'LUX', level: 301, solo: ['GOLD', 'II', 20, 30, 30], peak: ['GOLD', 'I'], champ: C.Lux, mains: [[C.Lux, 9], [C.Nautilus, 3]], wr: 0.5 },
  { puuid: 'mock-p5', name: 'AxeMan', tag: 'EUW', level: 455, solo: ['PLATINUM', 'I', 77, 70, 58], peak: ['DIAMOND', 'IV'], champ: C.Darius, mains: [[C.Darius, 18], [C.Garen, 2]], wr: 0.56 },
  { puuid: 'mock-p6', name: 'Insec', tag: 'KICK', level: 240, solo: ['EMERALD', 'IV', 5, 41, 45], peak: ['EMERALD', 'II'], champ: C.LeeSin, mains: [[C.Graves, 5], [C.LeeSin, 4], [C.Vi, 2]], wr: 0.47 },
  { puuid: 'mock-p7', name: 'Shadow', tag: 'ZED', level: 330, solo: ['DIAMOND', 'III', 51, 88, 70], peak: ['DIAMOND', 'I'], champ: C.Zed, mains: [[C.Zed, 12], [C.Talon, 4], [C.Katarina, 2]], wr: 0.57, streak: 4 },
  { puuid: 'mock-p8', name: 'Moonlit', tag: 'ADC', level: 820, solo: ['CHALLENGER', 'I', 1210, 190, 151], peak: ['CHALLENGER', 'I'], champ: C.Caitlyn, mains: [[C.Caitlyn, 6], [C.Ezreal, 5], [C.Jinx, 3]], wr: 0.58 },
  { puuid: 'mock-p9', name: 'Lantern', tag: 'EUW', level: 180, solo: ['EMERALD', 'II', 63, 52, 49], peak: ['EMERALD', 'I'], champ: C.Thresh, mains: [[C.Thresh, 8], [C.Nautilus, 4], [C.Blitzcrank, 2]], wr: 0.52, streak: -3 },
];
const byPuuid = Object.fromEntries(PLAYERS.map((p, i) => [p.puuid, { ...p, idx: i }]));

// Wiederholbare Zufallszahlen
function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickWeighted = (r, list) => {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of list) if ((x -= w) <= 0) return v;
  return list[list.length - 1][0];
};

const ITEMS = {
  top: [3071, 3053, 6333, 3047, 3742, 3075],
  jungle: [6692, 3071, 3111, 3053, 3156, 6333],
  middle: [6655, 3020, 4645, 3089, 3157, 3135],
  bottom: [6672, 3006, 3031, 3094, 3036, 3072],
  utility: [3190, 3117, 3109, 3050, 2065, 3222],
};
const SPELLS = { top: [4, 12], jungle: [4, 11], middle: [4, 14], bottom: [4, 7], utility: [4, 3] };

function statLine(r, pos, win, durMin) {
  const kBase = { top: 5, jungle: 6, middle: 7, bottom: 7, utility: 2 }[pos];
  const k = Math.max(0, Math.round(kBase * (win ? 1.3 : 0.7) + (r() - 0.5) * 6));
  const d = Math.max(0, Math.round((win ? 3.5 : 6.5) + (r() - 0.5) * 5));
  const a = Math.max(0, Math.round((pos === 'utility' ? 13 : 7) * (win ? 1.3 : 0.8) + (r() - 0.5) * 8));
  const csm = { top: 7.1, jungle: 6.2, middle: 7.6, bottom: 8.1, utility: 1.2 }[pos] + (r() - 0.5) * 1.6;
  const cs = Math.round(csm * durMin);
  const gold = Math.round(durMin * (pos === 'utility' ? 300 : 410) * (win ? 1.08 : 0.94) + k * 300 + a * 120);
  const dmg = Math.round(durMin * ({ top: 700, jungle: 620, middle: 900, bottom: 880, utility: 280 }[pos]) * (0.8 + r() * 0.5));
  return { k, d, a, cs, gold, dmg, vision: Math.round(durMin * (pos === 'utility' ? 2.4 : 0.9) * (0.8 + r() * 0.4)), level: Math.min(18, Math.round(durMin / 1.75 + 1)) };
}

const laneFor = (pos) => ({ top: ['TOP', 'SOLO'], jungle: ['JUNGLE', 'NONE'], middle: ['MIDDLE', 'SOLO'], bottom: ['BOTTOM', 'DUO_CARRY'], utility: ['BOTTOM', 'DUO_SUPPORT'] })[pos];

function participant(id, teamId, championId, pos, s, win) {
  const [lane, role] = laneFor(pos);
  const items = ITEMS[pos];
  const nItems = Math.min(6, Math.max(2, Math.round(s.gold / 2600)));
  return {
    participantId: id, teamId, championId, spell1Id: SPELLS[pos][0], spell2Id: SPELLS[pos][1],
    timeline: { lane, role },
    stats: {
      win, kills: s.k, deaths: s.d, assists: s.a,
      totalMinionsKilled: pos === 'jungle' ? Math.round(s.cs * 0.25) : s.cs, neutralMinionsKilled: pos === 'jungle' ? Math.round(s.cs * 0.75) : 0,
      goldEarned: s.gold, totalDamageDealtToChampions: s.dmg, totalDamageTaken: Math.round(s.dmg * 1.1), visionScore: s.vision, champLevel: s.level,
      ...Object.fromEntries(items.slice(0, nItems).map((x, i) => [`item${i}`, x])), item6: pos === 'utility' ? 3364 : 3340,
    },
  };
}

// Verlauf eines Spielers: 30 Spiele, die ersten drei heute
const HISTORY_ID = (idx, i) => 7000000 + idx * 1000 + i;
function history(puuid) {
  const p = byPuuid[puuid];
  if (!p) return [];
  const r = rng(puuid);
  const now = Date.now();
  const games = [];
  for (let i = 0; i < 30; i++) {
    const champ = pickWeighted(r, p.mains);
    let win = r() < p.wr;
    if (p.streak > 0 && i < p.streak) win = true;
    if (p.streak < 0 && i < -p.streak) win = false;
    const pos = POS[PLAYERS.indexOf(PLAYERS.find((x) => x.puuid === puuid)) % 5];
    const dur = 1320 + Math.round(r() * 900);
    const at = i < 3 ? now - (i + 1) * 50 * 60 * 1000 : now - (i - 1) * 9 * 60 * 60 * 1000;
    const [queue, mode] = i % 11 === 8 ? [1700, 'CHERRY'] : i % 9 === 5 ? [450, 'ARAM'] : i % 7 === 3 ? [440, 'CLASSIC'] : [420, 'CLASSIC'];
    games.push({ id: HISTORY_ID(p.idx, i), champ, win, pos, dur, at, queue, mode, s: statLine(r, pos, win, dur / 60) });
  }
  return games;
}

function historyResponse(puuid) {
  return {
    games: {
      games: history(puuid).map((g) => ({
        gameId: g.id, gameCreation: g.at, gameDuration: g.dur, queueId: g.queue, gameMode: g.mode,
        participants: [participant(1, 100, g.champ, g.pos, g.s, g.win)],
      })),
    },
  };
}

function mastery(puuid) {
  const p = byPuuid[puuid];
  if (!p) return [];
  const list = p.mains.map(([id, w], i) => ({ championId: id, championLevel: Math.max(1, 7 - i), championPoints: Math.round(w * 22000 + 15000 / (i + 1)) }));
  if (!list.some((m) => m.championId === p.champ)) list.push({ championId: p.champ, championLevel: 2, championPoints: 6000 });
  for (const [id, [lvl, pts]] of Object.entries(p.masteryOverride || {})) {
    const m = list.find((x) => x.championId === Number(id));
    if (m) Object.assign(m, { championLevel: lvl, championPoints: pts });
    else list.push({ championId: Number(id), championLevel: lvl, championPoints: pts });
  }
  return list;
}

function ranked(puuid) {
  const p = byPuuid[puuid];
  if (!p) return null;
  const [tier, division, lp, wins, losses] = p.solo;
  return {
    queues: [
      { queueType: 'RANKED_SOLO_5x5', tier, division, leaguePoints: lp, wins, losses, highestTier: tier, highestDivision: division, previousSeasonHighestTier: p.peak[0], previousSeasonHighestDivision: p.peak[1], previousSeasonEndTier: p.peak[0], previousSeasonEndDivision: p.peak[1] },
      { queueType: 'RANKED_FLEX_SR', tier: p.idx % 3 ? tier : '', division: 'IV', leaguePoints: 30, wins: 12, losses: 9 },
    ],
  };
}

// ---------- Vollständige Spiele (Rückblick) ----------

const OTHERS = ['Kiwi', 'Nocturnal', 'Baron Bob', 'Papaya', 'Wardless', 'Gank Plz', 'Mid Or Feed', 'Cleanse', 'Tilted Tom'];
const OTHER_CHAMPS = { top: [C.Malphite, C.Sett, C.Garen], jungle: [C.Graves, C.Vi, C.LeeSin], middle: [C.Viktor, C.Orianna, C.LeBlanc], bottom: [C.Ezreal, C.Jinx, C.Caitlyn], utility: [C.Nautilus, C.Thresh, C.Blitzcrank] };

function fullGame(gameId) {
  const id = Number(gameId);
  const r = rng(`game-${id}`);
  let roster;
  let dur;
  let at;
  let allyWin;
  if (id >= 9000 && id < 100000) {
    // das Spiel aus dem Mock-Ablauf: die zehn Spieler der Champ Select
    roster = PLAYERS.map((p, i) => ({ p, champ: p.champ, pos: POS[i % 5], team: i < 5 ? 100 : 200 }));
    dur = 1860;
    at = Date.now() - dur * 1000;
    allyWin = id % 2 === 0;
  } else {
    // Spiel aus dem Verlauf eines Spielers: dieser Spieler plus neun andere
    const idx = Math.floor((id - 7000000) / 1000);
    const owner = PLAYERS[idx];
    const g = owner && history(owner.puuid).find((x) => x.id === id);
    if (!g) return null;
    const ownerPos = g.pos;
    roster = [];
    let n = 0;
    for (const team of [100, 200]) {
      for (const pos of POS) {
        if (team === 100 && pos === ownerPos) roster.push({ p: owner, champ: g.champ, pos, team, fixed: g });
        else roster.push({ p: { puuid: `mock-x${id}-${team}-${pos}`, name: OTHERS[(n + idx) % OTHERS.length], tag: 'EUW' }, champ: OTHER_CHAMPS[pos][(n++ + id) % 3], pos, team });
      }
    }
    dur = g.dur;
    at = g.at;
    allyWin = g.win;
  }
  const durMin = dur / 60;
  const participants = [];
  const identities = [];
  roster.forEach((x, i) => {
    const win = x.team === 100 ? allyWin : !allyWin;
    const s = x.fixed ? x.fixed.s : statLine(r, x.pos, win, durMin);
    participants.push(participant(i + 1, x.team, x.champ, x.pos, s, win));
    identities.push({ participantId: i + 1, player: { puuid: x.p.puuid, gameName: x.p.name, tagLine: x.p.tag, summonerName: x.p.name } });
  });
  const teamKills = (t) => participants.filter((p) => p.teamId === t).reduce((s, p) => s + p.stats.kills, 0);
  return {
    gameId: id, gameCreation: at, gameDuration: dur, queueId: 420, gameMode: 'CLASSIC', mapId: 11,
    participants, participantIdentities: identities,
    teams: [100, 200].map((t) => {
      const win = t === 100 ? allyWin : !allyWin;
      return { teamId: t, win: win ? 'Win' : 'Fail', towerKills: win ? 9 : 3, dragonKills: win ? 3 : 1, baronKills: win ? 1 : 0, riftHeraldKills: 1, kills: teamKills(t) };
    }),
  };
}

// Gold pro Minute: verläuft zum Endwert, mit einer Wende in der Mitte (für einen lebendigen Verlauf)
function timeline(gameId) {
  const g = fullGame(gameId);
  if (!g) return null;
  const minutes = Math.floor(g.gameDuration / 60);
  const r = rng(`tl-${gameId}`);
  const swing = g.participants.map(() => (r() - 0.5) * 0.35);
  const frames = [];
  for (let m = 0; m <= minutes; m++) {
    const f = m / minutes;
    const participantFrames = {};
    g.participants.forEach((p, i) => {
      const end = p.stats.goldEarned;
      // Verlierer starten oft besser (Comeback), Gewinner holen auf
      const early = (p.stats.win ? -1 : 1) * 1000 * Math.sin(Math.PI * Math.min(1, f * 1.7));
      const gold = Math.round(500 + (end - 500) * f * (1 + swing[i] * 0.3) + early);
      const cs = Math.round((p.stats.totalMinionsKilled + p.stats.neutralMinionsKilled) * Math.min(1, f * 1.05));
      participantFrames[p.participantId] = { participantId: p.participantId, totalGold: Math.max(500, gold), minionsKilled: cs, jungleMinionsKilled: 0, level: Math.min(18, 1 + Math.round(m / 1.75)) };
    });
    frames.push({ timestamp: m * 60000, participantFrames, events: [] });
  }
  // Tode als Ereignisse (für "Tode vor Minute 15" im Coach): über das Spiel verteilt, etwas mehr früh
  g.participants.forEach((p) => {
    for (let i = 0; i < p.stats.deaths; i++) {
      const ts = Math.floor(Math.pow(r(), 1.2) * g.gameDuration * 1000);
      const f = frames[Math.min(frames.length - 1, Math.floor(ts / 60000))];
      // Killer und Helfer aus dem anderen Team (manchmal Turm/Vasallen = 0)
      const foes = g.participants.filter((x) => x.teamId !== p.teamId).map((x) => x.participantId);
      const killerId = r() < 0.1 ? 0 : foes[Math.floor(r() * foes.length)];
      const helpers = foes.filter((id) => id !== killerId && r() < 0.25);
      f.events.push({ type: 'CHAMPION_KILL', timestamp: ts, victimId: p.participantId, killerId, assistingParticipantIds: helpers });
    }
  });
  // Türme (teamId = Team, dem der Turm gehörte) und Drachen für den Spiel-Coach
  for (const team of [100, 200]) {
    const takers = g.participants.filter((x) => x.teamId !== team).map((x) => x.participantId);
    const lost = team === 100 ? 4 : 6;
    for (let i = 0; i < lost; i++) {
      const ts = Math.floor((0.3 + r() * 0.65) * g.gameDuration * 1000);
      frames[Math.min(frames.length - 1, Math.floor(ts / 60000))].events.push({ type: 'BUILDING_KILL', timestamp: ts, teamId: team, killerId: takers[Math.floor(r() * takers.length)], buildingType: 'TOWER_BUILDING' });
    }
    const ts = Math.floor((0.25 + r() * 0.5) * g.gameDuration * 1000);
    frames[Math.min(frames.length - 1, Math.floor(ts / 60000))].events.push({ type: 'ELITE_MONSTER_KILL', timestamp: ts, killerId: takers[0], monsterType: 'DRAGON' });
  }
  for (const fr of frames) fr.events.sort((x, y) => x.timestamp - y.timestamp);
  return { frames };
}

function eogBlock(gameId) {
  const g = fullGame(gameId);
  const ident = new Map(g.participantIdentities.map((x) => [x.participantId, x.player]));
  return {
    gameId: g.gameId, gameLength: g.gameDuration, queueId: 420,
    teams: [100, 200].map((t) => ({
      teamId: t, isWinningTeam: g.teams.find((x) => x.teamId === t).win === 'Win', isPlayerTeam: t === 100,
      stats: { TURRETS_KILLED: g.teams.find((x) => x.teamId === t).towerKills },
      players: g.participants.filter((p) => p.teamId === t).map((p) => {
        const who = ident.get(p.participantId);
        return {
          championId: p.championId, puuid: who.puuid, riotIdGameName: who.gameName, riotIdTagLine: who.tagLine, selectedPosition: p.timeline.role === 'DUO_SUPPORT' ? 'UTILITY' : p.timeline.lane,
          items: [0, 1, 2, 3, 4, 5, 6].map((i) => p.stats[`item${i}`] || 0),
          stats: { CHAMPIONS_KILLED: p.stats.kills, NUM_DEATHS: p.stats.deaths, ASSISTS: p.stats.assists, GOLD_EARNED: p.stats.goldEarned, MINIONS_KILLED: p.stats.totalMinionsKilled, NEUTRAL_MINIONS_KILLED: p.stats.neutralMinionsKilled, TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: p.stats.totalDamageDealtToChampions, VISION_SCORE: p.stats.visionScore, LEVEL: p.stats.champLevel },
        };
      }),
    })),
  };
}

// ---------- Champ Select ----------

function session(t) {
  // t = Sekunden seit Start der Champ Select, skaliert auf eine Standard-Länge von 60 s.
  const s = (t / SELECT_LEN) * 60;
  const action = (id, actorCellId, type, champ, start, end, ally) => ({
    id, actorCellId, type, isAllyAction: ally,
    championId: s >= start ? champ : 0,
    completed: s >= end,
    isInProgress: s >= start && s < end,
  });

  const actions = [
    [
      action(1, 0, 'ban', C.Malphite, 8, 14, true),
      action(2, 2, 'ban', C.Yasuo, 8, 14, true), // ich banne Yasuo
      action(3, 5, 'ban', C.Katarina, 8, 14, false),
      action(4, 7, 'ban', C.Blitzcrank, 8, 14, false),
    ],
    [action(5, 5, 'pick', C.Darius, 16, 20, false)],
    [action(6, 0, 'pick', C.Garen, 20, 24, true), action(7, 1, 'pick', C.Vi, 20, 24, true)],
    [action(8, 6, 'pick', C.LeeSin, 24, 28, false), action(9, 7, 'pick', C.Zed, 24, 28, false)],
    [action(10, 2, 'pick', C.Ahri, 28, 36, true), action(11, 3, 'pick', C.Jinx, 28, 36, true)],
    [action(12, 8, 'pick', C.Caitlyn, 36, 40, false), action(13, 9, 'pick', C.Thresh, 36, 40, false)],
    [action(14, 4, 'pick', C.Lux, 40, 44, true)],
  ];
  const lockedBy = (cell) => {
    for (const g of actions) for (const a of g) if (a.actorCellId === cell && a.type === 'pick' && a.completed) return a.championId;
    return 0;
  };
  const hover = { 0: C.Garen, 1: C.Vi, 2: s < 4 ? 0 : C.Syndra, 3: C.Jinx, 4: 0 };
  if (s >= 30) hover[2] = C.Ahri;

  const phase = s < 8 ? 'PLANNING' : s < 44 ? 'BAN_PICK' : 'FINALIZATION';
  const phaseEnd = s < 8 ? 8 : s < 44 ? 44 : 60;
  if (ARAM) {
    // ARAM: jeder hat sofort einen Champion; nach der Hälfte tausche ich Lux gegen Ezreal von der Bank
    const swapped = s >= 30;
    const champs = [C.Garen, C.Sett, swapped ? C.Ezreal : C.Lux, C.Jinx, C.Thresh];
    return {
      gameId: gameIdAt(),
      localPlayerCellId: MY_CELL,
      benchEnabled: true,
      benchChampions: (swapped ? [C.Lux, C.Viktor, C.Fizz] : [C.Ezreal, C.Viktor, C.Fizz]).map((championId) => ({ championId, isPriority: false })),
      rerollsRemaining: 1,
      myTeam: [0, 1, 2, 3, 4].map((cell) => ({
        cellId: cell, assignedPosition: '', championId: champs[cell], championPickIntent: 0,
        puuid: PLAYERS[cell].puuid, gameName: PLAYERS[cell].name, tagLine: PLAYERS[cell].tag, nameVisibilityType: 'VISIBLE',
      })),
      theirTeam: [5, 6, 7, 8, 9].map((cell) => ({ cellId: cell, assignedPosition: '', championId: 0, championPickIntent: 0, puuid: '', nameVisibilityType: 'HIDDEN' })),
      actions: [],
      bans: { myTeamBans: [], theirTeamBans: [] },
      timer: { phase: 'FINALIZATION', adjustedTimeLeftInPhase: Math.round(((60 - s) / 60) * SELECT_LEN * 1000) },
    };
  }
  if (ARENA) {
    // Arena: 6 Teams à 3, in myTeam nur das eigene Team, keine Lanes, Gegner unsichtbar
    const first = Math.floor(MY_CELL / 3) * 3;
    return {
      gameId: gameIdAt(),
      localPlayerCellId: MY_CELL,
      myTeam: [first, first + 1, first + 2].map((cell) => ({
        cellId: cell, assignedPosition: '', championId: lockedBy(cell), championPickIntent: hover[cell] || 0,
        puuid: PLAYERS[cell].puuid, gameName: PLAYERS[cell].name, tagLine: PLAYERS[cell].tag, nameVisibilityType: 'VISIBLE',
      })),
      theirTeam: [],
      actions,
      bans: { myTeamBans: [], theirTeamBans: [] },
      timer: { phase, adjustedTimeLeftInPhase: Math.round(((phaseEnd - s) / 60) * SELECT_LEN * 1000) },
    };
  }
  return {
    gameId: gameIdAt(),
    localPlayerCellId: MY_CELL,
    // Verbündete sichtbar (wie in Normals), Gegner anonym (wie in Ranked)
    myTeam: [0, 1, 2, 3, 4].map((cell) => ({
      cellId: cell, assignedPosition: POS[cell], championId: lockedBy(cell), championPickIntent: hover[cell],
      puuid: PLAYERS[cell].puuid, gameName: PLAYERS[cell].name, tagLine: PLAYERS[cell].tag, nameVisibilityType: 'VISIBLE',
      spell1Id: mySpells[0], spell2Id: cell === 2 ? mySpells[1] : 14,
    })),
    theirTeam: [5, 6, 7, 8, 9].map((cell) => ({ cellId: cell, assignedPosition: '', championId: lockedBy(cell), championPickIntent: 0, puuid: '', nameVisibilityType: 'HIDDEN' })),
    actions,
    bans: { myTeamBans: [], theirTeamBans: [] },
    timer: { phase, adjustedTimeLeftInPhase: Math.round(((phaseEnd - s) / 60) * SELECT_LEN * 1000) },
  };
}

// ---------- Schreibzugriffe (Import) ----------

let pages = [
  { id: 1, name: 'Mage page', isDeletable: true, isEditable: true, current: true, primaryStyleId: 8200, subStyleId: 8300, selectedPerkIds: [] },
  { id: 2, name: 'Domination', isDeletable: true, isEditable: true, current: false, primaryStyleId: 8100, subStyleId: 8000, selectedPerkIds: [] },
];
let nextPage = 10;
let mySpells = [14, 4]; // Ignite auf D, Flash auf F
const ITEM_SETS = '/lol-item-sets/v1/item-sets/4242/sets';
let itemSets = { accountId: 4242, itemSets: [{ title: 'My own set', uid: 'own-1', blocks: [] }], timestamp: 0 };

function write(method, p, body) {
  if (method === 'DELETE' && p.startsWith('/lol-perks/v1/pages/')) {
    const id = Number(p.split('/').pop());
    pages = pages.filter((x) => x.id !== id);
    console.log(`[mock] Runenseite ${id} gelöscht`);
    return { status: 204 };
  }
  if (method === 'POST' && p === '/lol-perks/v1/pages') {
    for (const x of pages) x.current = false;
    const page = { ...body, id: nextPage++, isDeletable: true, isEditable: true, current: true };
    pages.push(page);
    console.log(`[mock] Runenseite angelegt: ${page.name} ${JSON.stringify(page.selectedPerkIds)}`);
    return { status: 200, body: page };
  }
  if (method === 'PUT' && p === ITEM_SETS) {
    itemSets = { ...body, timestamp: Date.now() };
    console.log(`[mock] Item-Sets gespeichert: ${(body.itemSets || []).map((s) => `${s.title} [${s.blocks.map((b) => `${b.type}:${b.items.map((x) => x.id).join(',')}`).join(' ')}]`).join(' | ')}`);
    return { status: 201 };
  }
  if (method === 'PATCH' && p === '/lol-champ-select/v1/session/my-selection') {
    mySpells = [body.spell1Id, body.spell2Id];
    console.log(`[mock] Zauber gesetzt: ${mySpells.join(' / ')}`);
    return { status: 204 };
  }
  return { status: 404 };
}

// ---------- Server ----------

function route(url) {
  const sec = ((Date.now() - cycleStart) / 1000) % CYCLE;
  const u = new URL(url, 'http://x');
  const p = u.pathname;
  const phase = phaseAt(sec);
  let m;
  if (p === '/lol-gameflow/v1/gameflow-phase') return phase;
  if (p === '/lol-gameflow/v1/session') {
    const team = (from) => PLAYERS.slice(from, from + 5).map((x, i) => ({ puuid: x.puuid, championId: x.champ, selectedPosition: POS[i].toUpperCase(), summonerName: x.name }));
    const queue = ARENA ? { mapId: 30, id: 1700, gameMode: 'CHERRY' } : ARAM ? { mapId: 12, id: 450, gameMode: 'ARAM' } : { mapId: 11, id: 420 };
    return { map: { id: queue.mapId }, gameData: { gameId: gameIdAt(), queue, teamOne: team(0), teamTwo: team(5) } };
  }
  if (p === '/liveclientdata/gamestats') {
    const t = sec - 5 - SELECT_LEN - LOADING_LEN;
    return phase === 'InProgress' && t > 0 ? { gameTime: t * 6, gameMode: 'CLASSIC' } : undefined;
  }
  if (p === '/lol-champion-mastery/v1/local-player/champion-mastery') {
    return [[C.Syndra, 7, 420000], [C.Ahri, 6, 160000], [C.Zed, 5, 60000], [C.Lux, 4, 25000]]
      .map(([championId, championLevel, championPoints]) => ({ championId, championLevel, championPoints }));
  }
  if (p === '/lol-ranked/v1/current-ranked-stats') {
    // nach jedem Mock-Spiel ändern sich Spiele und LP (für die LP-Anzeige), abwechselnd Sieg und Niederlage
    const done = Math.max(0, Math.floor((Date.now() - cycleStart) / 1000 / CYCLE - (5 + SELECT_LEN + GAME_LEN) / CYCLE) + 1);
    let lp = 44;
    for (let i = 0; i < done; i++) lp += i % 2 ? -17 : 21;
    const r = ranked('mock-p2');
    r.queues[0] = { ...r.queues[0], leaguePoints: Math.max(0, Math.min(99, lp)), wins: 37 + Math.ceil(done / 2), losses: 31 + Math.floor(done / 2) };
    return r;
  }
  if (p === '/lol-chat/v1/friends') {
    return PLAYERS.filter((x) => x.puuid !== 'mock-p2').slice(0, 6).map((x) => ({ puuid: x.puuid, gameName: x.name, gameTag: x.tag, icon: 3000 + x.level % 100 }));
  }
  if (p === '/lol-match-history/v1/recently-played-summoners') {
    return OTHERS.map((n, i) => ({ puuid: `mock-o${i}`, gameName: n, tagLine: 'EUW', gameCreationDate: new Date(Date.now() - i * 3600e3).toISOString() }));
  }
  if (p === '/lol-summoner/v1/current-summoner') return { puuid: 'mock-p2', summonerId: 4242, gameName: 'You', tagLine: 'EUW', summonerLevel: 156, profileIconId: 4568 };
  if (p === '/riotclient/region-locale') return { region: 'EUW', locale: 'en_GB' };
  if ((m = p.match(/^\/lol-summoner\/v2\/summoners\/puuid\/(.+)$/))) {
    const pl = byPuuid[m[1]];
    return pl ? { puuid: pl.puuid, gameName: pl.name, tagLine: pl.tag, summonerLevel: pl.level, profileIconId: 4800 + pl.idx * 7 } : undefined;
  }
  if (p === '/lol-summoner/v1/alias/lookup') {
    const gn = (u.searchParams.get('gameName') || '').toLowerCase();
    const tl = (u.searchParams.get('tagLine') || '').toLowerCase();
    const pl = PLAYERS.find((x) => x.name.toLowerCase() === gn && x.tag.toLowerCase() === tl);
    return pl ? { puuid: pl.puuid, gameName: pl.name, tagLine: pl.tag } : undefined;
  }
  if ((m = p.match(/^\/lol-ranked\/v1\/ranked-stats\/(.+)$/))) return ranked(m[1]) || undefined;
  if ((m = p.match(/^\/lol-match-history\/v1\/products\/lol\/(.+)\/matches$/))) return byPuuid[m[1]] ? historyResponse(m[1]) : undefined;
  if ((m = p.match(/^\/lol-champion-mastery\/v1\/(.+)\/champion-mastery$/)) && m[1] !== 'local-player') return byPuuid[m[1]] ? mastery(m[1]) : undefined;
  if ((m = p.match(/^\/lol-match-history\/v1\/games\/(\d+)$/))) {
    // das gerade beendete Spiel ist erst nach ein paar Sekunden abrufbar (wie beim echten Client)
    if (Number(m[1]) === gameIdAt() && phase === 'EndOfGame' && sec - 5 - SELECT_LEN - GAME_LEN < 4) return undefined;
    return fullGame(m[1]) || undefined;
  }
  if ((m = p.match(/^\/lol-match-history\/v1\/game-timelines\/(\d+)$/))) {
    if (Number(m[1]) === gameIdAt() && phase === 'EndOfGame' && sec - 5 - SELECT_LEN - GAME_LEN < 4) return undefined;
    return timeline(m[1]) || undefined;
  }
  if (p === '/lol-end-of-game/v1/eog-stats-block') return phase === 'EndOfGame' ? eogBlock(gameIdAt()) : undefined;
  if (p === '/lol-perks/v1/pages') return pages;
  if (p === ITEM_SETS) return itemSets;
  if (p === '/lol-perks/v1/inventory') return { ownedPageCount: 2 };
  if (p === '/lol-champ-select/v1/pickable-champion-ids') return []; // leer = keine Einschränkung
  if (p === '/lol-champ-select/v1/session') return phase === 'ChampSelect' ? session(sec - 5) : undefined;
  return undefined;
}

function start() {
  http
    .createServer((req, res) => {
      if (req.method !== 'GET') {
        let raw = '';
        req.on('data', (c) => (raw += c));
        req.on('end', () => {
          let body = null;
          try { body = raw ? JSON.parse(raw) : null; } catch {}
          const r = write(req.method, new URL(req.url, 'http://x').pathname, body);
          res.writeHead(r.status, r.body ? { 'Content-Type': 'application/json' } : {});
          res.end(r.body ? JSON.stringify(r.body) : undefined);
        });
        return;
      }
      const body = route(req.url);
      if (body === undefined) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    })
    .listen(2997, '127.0.0.1', () => {
      console.log(`Mock League-Client: http://127.0.0.1:2997 (Champ Select ${SELECT_LEN}s, Zyklus ${CYCLE}s)`);
    });
}

if (require.main === module) start();

module.exports = { session, C, fullGame, timeline, eogBlock, historyResponse, ranked, mastery, PLAYERS };
