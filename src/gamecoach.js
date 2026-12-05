// Coach pro Spiel (Abschnitt "Your game" im Rückblick): Zeugnis, Tode und Lane-Phase eines einzelnen
// Summoner's-Rift-Spiels. Reine Logik; alle Zahlen kommen aus Match und Timeline des Clients.
const { fromMatch } = require('./recap');
const { summarizeGame, METRICS, rateMetric } = require('./coach');

const SR_QUEUES = new Set([400, 420, 430, 440, 480, 490, 700]);
const AHEAD = 2000;        // Team-Vorsprung, ab dem ein Tod "unnötig" teuer ist
const FOLLOW_MS = 60000;   // Turm oder Monster des Gegners kurz nach dem eigenen Tod
const SWING = 400;         // Gold-Änderung gegen den Lane-Gegner in 2 Minuten, die eine Zeile wert ist
const LANE_END = 15;

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const k = (v) => `${(Math.abs(v) / 1000).toFixed(1)}k`;
const MONSTER = { DRAGON: 'Dragon', BARON_NASHOR: 'Baron', RIFTHERALD: 'Rift Herald', HORDE: 'Voidgrubs', ATAKHAN: 'Atakhan' };

// Sätze für ein einzelnes Spiel (die Coach-Texte sprechen über viele Spiele)
const TEXT = {
  lane: { good: 'You won your lane by 15 minutes. That lead is what lets you move first to dragon and towers.', bad: 'You were behind your lane opponent at 15 minutes. Look at the lane timeline below for the moment it turned.' },
  cs: { good: 'Strong early farm: more CS at 10 minutes than your lane opponent.', bad: 'You missed farm in the first 10 minutes. Last hits under tower and not giving up waves for small trades bring it back.' },
  early: { good: 'No early deaths: your lane stayed safe.', bad: 'You died early this game. Each early death costs gold, experience and lane control.' },
  deaths: { good: 'Few deaths over the whole game kept you in every fight.', bad: 'Many deaths this game. Check the deaths list below: which ones came from walking into the fog?' },
  kp: { good: 'You were part of most of your team\'s kills.', bad: 'You joined few of your team\'s kills. Move when your team fights over dragon, Herald or a tower.' },
  dmg: { good: 'You dealt a big share of your team\'s damage to champions.', bad: 'Your share of your team\'s damage was low for your role.' },
  vision: { good: 'More vision than your lane opponent.', bad: 'Less vision than your lane opponent. A Control Ward on every recall helps.' },
};

// Nur normale Kluft-Queues (keine Sondermodi mit geratenen Positionen) und keine Remakes
function isRift(game) {
  return SR_QUEUES.has(game?.queueId) && !(game.gameDuration && game.gameDuration < 300);
}

// game, timeline: wie vom Client; history: Zusammenfassungen früherer Spiele (coach-games.json)
function gameCoach(game, timeline, { mePuuid, champs, history = [] }) {
  if (!isRift(game) || !timeline?.frames?.length) return null;
  const r = fromMatch(game, timeline, { mePuuid, champs, items: null, spells: null });
  if (!r?.hasMe) return null;
  const allies = r.teams[0].players;
  const enemies = r.teams[1].players;
  const me = allies.find((p) => p.isMe);
  if (!me) return null;
  const opp = me.pos ? enemies.find((p) => p.pos === me.pos) || null : null;
  const allyIds = new Set(allies.map((p) => p.participantId));
  const byId = new Map([...allies, ...enemies].map((p) => [p.participantId, p]));
  const myTeamId = allies[0].teamId;
  const enemyTeamId = enemies[0]?.teamId;
  // Gegner, die ohnehin in meiner Lane stehen: in der Bot-Lane beide (2 gegen 2), sonst der Lane-Gegner
  const BOT = new Set(['bottom', 'utility']);
  const laneIds = new Set(BOT.has(me.pos) ? enemies.filter((p) => BOT.has(p.pos)).map((p) => p.participantId) : opp ? [opp.participantId] : []);
  const curve = r.goldCurve || [];
  const teamDiffAt = (min) => curve.find((x) => x.t === min)?.v ?? null;
  const events = timeline.frames.flatMap((f) => f.events || []).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  // ---------- Tode ----------
  const deaths = events.filter((e) => e.type === 'CHAMPION_KILL' && e.victimId === me.participantId).map((e) => {
    const ts = e.timestamp || 0;
    const killer = byId.get(e.killerId);
    const involved = [e.killerId, ...(e.assistingParticipantIds || [])].filter((id) => byId.has(id) && !allyIds.has(id));
    const enemiesInvolved = new Set(involved).size;
    const outsider = involved.some((id) => !laneIds.has(id));
    const flags = [];
    if (ts < LANE_END * 60000 && enemiesInvolved >= 2 && outsider) flags.push({ kind: 'gank', text: `${enemiesInvolved} enemies before 15 min` });
    const team = teamDiffAt(Math.floor(ts / 60000));
    if (team != null && team >= AHEAD) flags.push({ kind: 'ahead', text: `Your team was ${k(team)} gold ahead` });
    const follow = events.find((x) => (x.timestamp || 0) > ts && (x.timestamp || 0) <= ts + FOLLOW_MS && (
      (x.type === 'BUILDING_KILL' && x.teamId === myTeamId) ||
      (x.type === 'ELITE_MONSTER_KILL' && (x.killerTeamId != null ? x.killerTeamId === enemyTeamId : byId.has(x.killerId) && !allyIds.has(x.killerId)))));
    if (follow) {
      const what = follow.type === 'BUILDING_KILL' ? (follow.buildingType === 'INHIBITOR_BUILDING' ? 'an inhibitor' : 'a tower') : (MONSTER[follow.monsterType] || 'an epic monster');
      flags.push({ kind: 'objective', text: `Enemy took ${what} ${clock((follow.timestamp || 0) - ts)} later` });
    }
    return { ms: ts, t: clock(ts), killer: killer?.champ || null, enemies: enemiesInvolved, flags };
  });

  // ---------- Lane-Phase ----------
  let lane = null;
  if (opp) {
    const at = (p, m) => {
      const f = timeline.frames.find((x) => Math.round((x.timestamp || 0) / 60000) === m);
      const pf = f?.participantFrames?.[p.participantId] || f?.participantFrames?.[String(p.participantId)];
      return pf ? { gold: pf.totalGold ?? null, cs: (pf.minionsKilled || 0) + (pf.jungleMinionsKilled || 0) } : null;
    };
    const points = [];
    for (let m = 0; m <= LANE_END; m++) {
      const a = at(me, m);
      const b = at(opp, m);
      if (!a || !b || a.gold == null || b.gold == null) break;
      points.push({ t: m, gold: a.gold - b.gold, cs: a.cs - b.cs });
    }
    // größte Wende in 2 Minuten (nach unten und nach oben)
    const swings = [];
    let worst = null;
    let best = null;
    for (let i = 2; i < points.length; i++) {
      const d = points[i].gold - points[i - 2].gold;
      if (!worst || d < worst.delta) worst = { from: points[i - 2].t, to: points[i].t, delta: d };
      if (!best || d > best.delta) best = { from: points[i - 2].t, to: points[i].t, delta: d };
    }
    const near = (s) => deaths.find((d) => d.ms >= s.from * 60000 && d.ms <= s.to * 60000);
    if (worst && worst.delta <= -SWING) {
      const d = near(worst);
      swings.push({ tone: 'neg', ...worst, text: `−${Math.abs(worst.delta)} gold vs ${opp.champ?.name || 'your opponent'} between ${worst.from} and ${worst.to} min${d ? `, after your death at ${d.t}` : ''}` });
    }
    if (best && best.delta >= SWING) {
      swings.push({ tone: 'pos', ...best, text: `+${best.delta} gold vs ${opp.champ?.name || 'your opponent'} between ${best.from} and ${best.to} min` });
    }
    if (points.length >= 3) lane = { opp: opp.champ, curve: points, swings };
  }

  // ---------- Zeugnis ----------
  const sm = summarizeGame(game, timeline, { mePuuid, champs });
  // Schnitt nur aus Spielen dieses Kontos (alte Einträge ohne puuid zählen mit) und derselben Rolle
  const past = (history || []).filter((g) => g && g.gameId !== game.gameId && (!g.puuid || g.puuid === mePuuid) && (!sm?.pos || g.pos === sm.pos));
  const scorecard = [];
  for (const m of METRICS) {
    if (!sm || m.skip?.(sm) || m.value(sm) == null) continue;
    const rated = rateMetric({ ...m, minGames: 1 }, [sm]);
    const prev = past.filter((g) => !m.skip?.(g) && m.value(g) != null);
    const avg = prev.length >= 3 ? Math.round((prev.reduce((s, g) => s + m.value(g), 0) / prev.length) * 10) / 10 : null;
    scorecard.push({ key: m.key, label: m.label, unit: m.unit, signed: rated.signed, value: rated.value, avg, avgGames: prev.length, rating: rated.rating, order: rated.order });
  }
  const pick = (rating) => scorecard.filter((s) => s.rating === rating).sort((a, b) => b.order - a.order).slice(0, 2)
    .map((s) => ({ key: s.key, label: s.label, text: TEXT[s.key]?.[rating === 'good' ? 'good' : 'bad'] || null }));

  return {
    scorecard: scorecard.map(({ order, ...s }) => s),
    good: pick('good'),
    work: pick('bad'),
    deaths,
    lane,
  };
}

module.exports = { SR_QUEUES, gameCoach };
