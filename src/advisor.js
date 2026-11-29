// Objektive Pick-/Ban-Bewertung für die Champ Select. Rein und ohne Netzwerk, damit testbar.
// Persönliche Daten (Mastery, eigene Ergebnisse) fließen nur optional und begrenzt ein (je höchstens ±1,5).
//
// Jeder Kandidat auf der eigenen Lane bekommt vier getrennte Teilwerte, die sich zum Gesamtscore addieren:
//
//   Counter    Σ über alle gewählten Gegner:  −Δ2(Gegner gegen Kandidat)
//   Synergie   Σ über alle Verbündeten:        Δ2(Verbündeter mit Kandidat)
//   Meta       Winrate des Kandidaten auf der Lane − Durchschnitts-Winrate des Rangs
//   Balance    regelbasiert: schließt der Kandidat eine Lücke im Team (Schadensart, Frontline, Kontrolle)?
//
// Δ2 ist bei lolalytics der Matchup-/Synergie-Effekt in Prozentpunkten, bereinigt um die allgemeine
// Stärke beider Champions. Deshalb zählt die allgemeine Stärke nur einmal (in "Meta") und Counter und
// Synergie messen wirklich nur die konkrete Draft-Situation.
//
// Zuverlässigkeit: Jeder statistische Wert wird mit n / (n + K) gewichtet (n = Spiele). Bei wenigen
// Spielen zieht das den Wert Richtung 0, statt einer zufälligen Winrate zu vertrauen. Fehlende Werte
// zählen als 0 und senken die angezeigte Datenlage. Es wird nichts geschätzt oder erfunden.

const POSITIONS = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const POS_NAME = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };

// Draft-Situation zählt mehr als allgemeine Stärke.
const WEIGHTS = { counter: 1, synergy: 1, meta: 0.6, balance: 1 };
// K = Spiele, ab denen ein Wert zur Hälfte zählt. Hergeleitet aus der Streuung einer Winrate
// (≈ 50 %/√n) im Verhältnis zur typischen Größe des echten Effekts (Matchup ≈ 2, Synergie ≈ 1,3 Punkte).
const K = { matchup: 600, synergy: 1500, meta: 600 };

// Selten gespielte Champions werden überwiegend von Spezialisten gespielt. Ihre Winrate überschätzt
// deshalb die Stärke des Champions selbst. Unter 2 % Pickrate zählt "Meta" entsprechend weniger.
const nicheFactor = (pickRate) => Math.min(1, Math.sqrt(Math.max(0, pickRate || 0) / 2));

const COL = { id: 0, wr: 1, d1: 2, d2: 3, pr: 4, n: 5 };

// Eigene Erfahrung (optional, in den Einstellungen abschaltbar): kleiner Bonus für Champions mit viel Mastery.
// Er ist bewusst begrenzt, damit aus einem schlechten Pick kein Vorschlag wird, nur weil man ihn oft spielt:
//   – höchstens +1,5 Punkte (logarithmisch: unter 20k Punkten 0, ~100k ≈ +0,75, ab 500k +1,5)
//   – voll nur, wenn der Pick objektiv mindestens neutral ist (Draft-Score ≥ 0);
//     darunter schrumpft der Bonus und entfällt ab −2 Punkten ganz
const COMFORT_MAX = 1.5;
function comfortBonus(points) {
  if (!points || points < 20000) return 0;
  return Math.min(COMFORT_MAX, (COMFORT_MAX * Math.log10(points / 20000)) / Math.log10(25));
}
const comfortGate = (objective) => Math.max(0, Math.min(1, (objective + 2) / 2));

// Eigene Ergebnisse (optional): Bilanz auf dem Champion in den letzten Spielen auf Summoner's Rift.
// Bayes-geglättet mit 10 gedachten Spielen bei 50 %, damit 2:0 nicht wie eine sichere Stärke wirkt:
//   7 Siege, 3 Niederlagen -> 60 % -> +1,5 · 3:7 -> −1,5 · ab 3 Spielen, höchstens ±1,5
const FORM_MAX = 1.5;
const FORM_PRIOR = 10;
function formBonus(f) {
  if (!f || f.games < 3) return 0;
  const wr = (f.wins + FORM_PRIOR / 2) / (f.games + FORM_PRIOR);
  return clamp((wr - 0.5) * 15, -FORM_MAX, FORM_MAX);
}
// Gewichte aus den Einstellungen (Faktor je Teil, 1 = Standard)
const PART_KEYS = ['counter', 'synergy', 'meta', 'balance', 'comfort', 'form'];
function weightsFrom(mult) {
  const m = (k) => {
    const v = Number(mult?.[k]);
    return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 1;
  };
  return { counter: WEIGHTS.counter * m('counter'), synergy: WEIGHTS.synergy * m('synergy'), meta: WEIGHTS.meta * m('meta'), balance: WEIGHTS.balance * m('balance'), comfort: m('comfort'), form: m('form') };
}

// Ist ein Matchup-Vorteil statistisch belegt? z-Test der Winrate gegen 50 %.
//   'sicher' = 95 % · 'tendenz' = 80 % · 'offen' = mit dieser Spielzahl nicht von Zufall zu unterscheiden
function certainty(wrPct, n) {
  if (!n) return 'offen';
  const z = Math.abs(wrPct - 50) / (50 / Math.sqrt(n));
  return z >= 1.96 ? 'sicher' : z >= 1.28 ? 'tendenz' : 'offen';
}
const weight = (n, k) => n / (n + k);
const round1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const de1 = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function parseSession(session) {
  const allyBans = new Set(session.bans?.myTeamBans || []);
  const enemyBans = new Set(session.bans?.theirTeamBans || []);
  const picked = new Set();
  let myAction = null;
  let myActionChamp = 0;
  for (const group of session.actions || []) {
    for (const a of group) {
      if (a.type === 'ban' && a.completed && a.championId) (a.isAllyAction ? allyBans : enemyBans).add(a.championId);
      if (a.type === 'pick' && a.completed && a.championId) picked.add(a.championId);
      if (a.actorCellId === session.localPlayerCellId && a.isInProgress && !a.completed) {
        myAction = a.type;
        if (a.type === 'pick') myActionChamp = a.championId || 0;
      }
    }
  }
  for (const m of [...(session.myTeam || []), ...(session.theirTeam || [])]) {
    if (m.championId) picked.add(m.championId);
  }
  const banned = new Set([...allyBans, ...enemyBans]);
  banned.delete(0);
  return { banned, allyBans, enemyBans, picked, myAction, myActionChamp };
}

// Verteilt Champions auf freie Positionen: wahrscheinlichste Gesamtzuordnung nach Lane-Anteilen.
// members: [{ laneDist: { top: %, … } }]  ->  Positionen in gleicher Reihenfolge
function assignPositions(members, free = POSITIONS) {
  const n = Math.min(members.length, free.length);
  if (!n) return members.map(() => null);
  let best = null;
  let bestScore = -Infinity;
  const used = new Array(free.length).fill(false);
  const cur = [];
  const rec = (i, score) => {
    if (i === n) {
      if (score > bestScore) { bestScore = score; best = [...cur]; }
      return;
    }
    for (let k = 0; k < free.length; k++) {
      if (used[k]) continue;
      used[k] = true;
      cur.push(free[k]);
      const share = members[i].laneDist?.[free[k]];
      rec(i + 1, score + Math.log((share ?? 20) + 0.5));
      cur.pop();
      used[k] = false;
    }
  };
  rec(0, 0);
  return members.map((_, i) => best[i] ?? null);
}

// Was fehlt dem Team (ohne den eigenen Pick)? Grundlage ist Riots Einstufung der Champions.
function teamNeeds(traits) {
  const known = traits.filter(Boolean);
  const n = known.length;
  const dmg = known.filter((t) => t.damage);
  const magicShare = dmg.length ? dmg.reduce((s, t) => s + (t.damage === 'magic' ? 1 : t.damage === 'mixed' ? 0.5 : 0), 0) / dmg.length : null;
  const control = known.map((t) => t.control).filter((v) => v != null);
  return {
    n,
    magicShare,
    magic: dmg.length >= 2 && magicShare < 0.25,
    physical: dmg.length >= 2 && magicShare > 0.75,
    frontline: n >= 2 && !known.some((t) => t.durability >= 3),
    control: control.length >= 3 && control.reduce((s, v) => s + v, 0) / control.length < 1.7,
  };
}

function balanceOf(t, needs) {
  const notes = [];
  let value = 0;
  const add = (v, text) => { value += v; notes.push({ value: v, text }); };
  if (!t) return { value: 0, notes };
  if (needs.magic && t.damage === 'magic') add(1.5, 'adds missing magic damage');
  if (needs.magic && t.damage === 'mixed') add(0.8, 'adds some magic damage');
  if (needs.physical && t.damage === 'physical') add(1.5, 'adds missing physical damage');
  if (needs.physical && t.damage === 'mixed') add(0.8, 'adds some physical damage');
  if (needs.frontline && t.durability >= 3) add(1.2, 'adds missing frontline');
  if (needs.control && t.control >= 3) add(0.8, 'adds missing crowd control');
  else if (needs.control && t.control === 2) add(0.3, 'adds some crowd control');
  if (needs.n >= 3 && needs.magicShare != null) {
    if (needs.magicShare <= 0.13 && t.damage === 'physical') add(-1.2, 'team damage becomes all physical');
    if (needs.magicShare >= 0.87 && t.damage === 'magic') add(-1.2, 'team damage becomes all magic');
  }
  return { value: clamp(value, -2, 3), notes };
}

function advise(session, ctx) {
  const { champs, data, trait = () => null, role = 'auto', pickable = null, mastery = null, laneOpponentId = null, pool = null, form = null, weights = null } = ctx;
  const W = weightsFrom(weights);
  const champ = (id) => (id ? champs[id] || null : null);
  const { banned, allyBans, enemyBans, picked, myAction, myActionChamp } = parseSession(session);

  const lists = {};
  for (const p of POSITIONS) lists[p] = data.list(p);
  const laneDist = (id) => {
    const d = {};
    for (const p of POSITIONS) {
      if (lists[p]) d[p] = lists[p].champs[id]?.pctLane ?? 0; // geladene Liste ohne Eintrag = dort nicht gespielt
    }
    return d;
  };

  // ---------- Ich: Champion und Position ----------
  const me = (session.myTeam || []).find((m) => m.cellId === session.localPlayerCellId) || {};
  const myChampId = me.championId || myActionChamp || me.championPickIntent || 0;
  const myLocked = Boolean(me.championId) && !myAction;
  const assigned = (me.assignedPosition || '').toLowerCase();

  let myPos = null;
  let posSource = null;
  if (POSITIONS.includes(role)) { myPos = role; posSource = 'manual'; }
  else if (POSITIONS.includes(assigned)) { myPos = assigned; posSource = 'client'; }
  else if (myChampId) {
    const best = Object.entries(laneDist(myChampId)).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] > 0) { myPos = best[0]; posSource = 'champion'; }
  }

  // ---------- Team ----------
  const allies = (session.myTeam || []).map((m) => {
    const isMe = m.cellId === session.localPlayerCellId;
    const id = isMe ? myChampId : m.championId || m.championPickIntent || 0;
    const pos = (m.assignedPosition || '').toLowerCase();
    return { cellId: m.cellId, isMe, id, champ: champ(id), locked: Boolean(m.championId), pos: isMe ? myPos : POSITIONS.includes(pos) ? pos : null };
  });
  // Ohne zugewiesene Positionen (z. B. Blind Pick): aus den Lane-Anteilen schätzen.
  const unplaced = allies.filter((a) => !a.isMe && !a.pos && a.champ);
  if (unplaced.length) {
    const taken = new Set(allies.map((a) => a.pos).filter(Boolean));
    const guess = assignPositions(unplaced.map((a) => ({ laneDist: laneDist(a.id) })), POSITIONS.filter((p) => !taken.has(p)));
    unplaced.forEach((a, i) => { a.pos = guess[i]; a.posGuessed = true; });
  }
  const mates = allies.filter((a) => !a.isMe && a.champ);

  // ---------- Gegner ----------
  const enemies = (session.theirTeam || []).filter((m) => m.championId && champ(m.championId)).map((m) => ({ cellId: m.cellId, id: m.championId, champ: champ(m.championId) }));
  const enemyPos = assignPositions(enemies.map((e) => ({ laneDist: laneDist(e.id) })));
  enemies.forEach((e, i) => { e.pos = enemyPos[i]; });
  // Vom Spieler gewählter Lane-Gegner: bekommt meine Position, der bisherige Kandidat tauscht mit ihm.
  const chosen = laneOpponentId && myPos ? enemies.find((e) => e.id === laneOpponentId) : null;
  if (chosen && chosen.pos !== myPos) {
    const prev = enemies.find((e) => e.pos === myPos);
    if (prev) prev.pos = chosen.pos;
    chosen.pos = myPos;
  }
  if (chosen) chosen.manual = true;

  let loading = 0;
  const load = (v) => { if (v === undefined) loading++; return v || null; };

  if (myPos) {
    for (const e of enemies) {
      e.build = e.pos ? load(data.build(e.id, e.pos)) : null;
      e.rows = new Map((e.build?.enemy?.[myPos] || []).map((r) => [r[COL.id], r]));
    }
    for (const a of mates) {
      a.team = a.pos ? load(data.team(a.id, a.pos)) : null;
      a.rows = new Map((a.team?.team?.[myPos] || []).map((r) => [r[COL.id], r]));
    }
  }

  // Schadensverteilung der Gegner (echte Spieldaten), sobald ihre Daten geladen sind.
  const dmgKnown = enemies.filter((e) => e.build?.header?.damage);
  const enemyDamage = dmgKnown.length >= 2
    ? ['physical', 'magic', 'true'].reduce((o, k) => ({ ...o, [k]: dmgKnown.reduce((s, e) => s + e.build.header.damage[k], 0) / dmgKnown.length }), { count: dmgKnown.length })
    : null;

  const needs = teamNeeds(mates.map((a) => trait(a.id)));
  const needLabels = [needs.magic && 'Magic damage', needs.physical && 'Physical damage', needs.frontline && 'Frontline', needs.control && 'Crowd control'].filter(Boolean);

  const allyHover = new Set(mates.map((a) => a.id));
  const unavailable = (id) => banned.has(id) || allyHover.has(id) || (picked.has(id) && id !== myChampId) || (pickable && !pickable.has(id) && id !== myChampId);

  // ---------- Picks bewerten ----------
  const list = myPos ? lists[myPos] : null;
  const prevList = myPos ? data.prevList?.(myPos) || null : null;
  const avg = list?.avgWr ?? null;
  let picks = [];
  let pickState = 'ok';
  if (!myPos) pickState = 'no-position';
  else if (lists[myPos] === undefined) pickState = 'loading';
  else if (!list) pickState = 'no-data';
  else {
    // eigener Champion-Pool dieser Rolle: wird immer bewertet, auch wenn er auf der Lane selten gespielt wird
    const poolIds = new Set(pool?.[myPos] || []);
    const ids = Object.keys(list.champs).map(Number).filter((id) => list.champs[id].rank > 0 || id === myChampId || poolIds.has(id));
    for (const id of ids) {
      const c = champ(id);
      const m = list.champs[id];
      if (!c || !m || unavailable(id)) continue;

      const counter = enemies.map((e) => {
        const r = e.rows?.get(id);
        if (!r) return { champ: e.champ, pos: e.pos, missing: true, value: 0, n: 0 };
        const wr = 100 - r[COL.wr];
        return { champ: e.champ, pos: e.pos, wr: round1(wr), n: r[COL.n], sure: certainty(wr, r[COL.n]), value: -r[COL.d2] * weight(r[COL.n], K.matchup) * W.counter };
      });
      const synergy = mates.map((a) => {
        const r = a.rows?.get(id);
        if (!r) return { champ: a.champ, pos: a.pos, missing: true, value: 0, n: 0 };
        return { champ: a.champ, pos: a.pos, wr: round1(r[COL.wr]), n: r[COL.n], value: r[COL.d2] * weight(r[COL.n], K.synergy) * W.synergy };
      });
      const bal = balanceOf(trait(id), needs);
      const prev = prevList?.champs[id];

      const parts = {
        counter: counter.reduce((s, x) => s + x.value, 0),
        synergy: synergy.reduce((s, x) => s + x.value, 0),
        meta: m.wr != null && avg != null ? (m.wr - avg) * weight(m.games, K.meta) * nicheFactor(m.pr) * W.meta : 0,
        balance: bal.value * W.balance,
      };

      // Datenlage: wie viel der Draft-Werte ist durch genug Spiele gedeckt?
      const comps = [...counter.map((x) => weight(x.n, K.matchup)), ...synergy.map((x) => weight(x.n, K.synergy))];
      const coverage = comps.length ? comps.reduce((s, v) => s + v, 0) / comps.length : weight(m.games, K.meta);

      const objective = parts.counter + parts.synergy + parts.meta + parts.balance;
      const ms = mastery ? mastery[id] || null : null;
      const comfort = mastery ? comfortBonus(ms?.points) * comfortGate(objective) * W.comfort : null;
      const fr = form ? form[id] || null : null;
      const formValue = form ? formBonus(fr) * W.form : null;

      picks.push({
        champ: c,
        current: id === myChampId,
        inPool: poolIds.has(id),
        score: round1(objective + (comfort || 0) + (formValue || 0)),
        objective: round1(objective),
        parts: { counter: round1(parts.counter), synergy: round1(parts.synergy), meta: round1(parts.meta), balance: round1(parts.balance), ...(mastery ? { comfort: round1(comfort) } : {}), ...(form ? { form: round1(formValue) } : {}) },
        form: fr && fr.games ? { games: fr.games, wins: fr.wins } : null,
        mastery: ms ? { level: ms.level, points: ms.points, capped: comfortBonus(ms.points) > 0 && comfortGate(objective) < 1 } : null,
        stats: { wr: m.wr, pr: m.pr, br: m.br, games: m.games, trend: prev && prev.games >= 300 && prev.wr != null ? round1(m.wr - prev.wr) : null },
        details: {
          counter: counter.map((x) => ({ ...x, value: round1(x.value) })),
          synergy: synergy.map((x) => ({ ...x, value: round1(x.value) })),
          balance: bal.notes,
        },
        reliability: { level: coverage >= 0.6 ? 3 : coverage >= 0.33 ? 2 : 1, coverage: Math.round(coverage * 100), missing: [...counter, ...synergy].filter((x) => x.missing).length },
      });
    }
    picks.sort((a, b) => b.score - a.score || b.stats.games - a.stats.games);
    picks.forEach((p, i) => { p.rank = i + 1; });
    if (!picks.length) pickState = 'no-data';
  }
  const poolPicks = picks.filter((p) => p.inPool);
  const mine = picks.find((p) => p.current) || null;
  const totalCandidates = picks.length;

  // ---------- Bans ----------
  // Ein Ban lohnt sich, wenn der Champion wahrscheinlich gewählt wird (Pickrate) und dann schadet:
  //   – mit eigenem Hover: um wie viel sinkt die Winrate meines Champions gegen ihn (echte Matchup-Daten)
  //   – allgemein: wie weit liegt seine Winrate über dem Durchschnitt des Rangs
  const banSuggestions = [];
  if (myPos && list) {
    const blocked = new Set([...banned, ...picked, ...allyHover, myChampId]);
    const myBuild = myChampId ? load(data.build(myChampId, myPos)) : null;
    const myWr = myBuild?.header?.wr ?? null;
    const threat = {};
    for (const p of POSITIONS) threat[p] = new Map((myBuild?.enemy?.[p] || []).map((r) => [r[COL.id], r]));

    for (const c of Object.values(champs)) {
      if (blocked.has(c.id)) continue;
      // Hauptlane des Champions: dort, wo er gewertet wird und die meisten Spiele hat.
      let main = null;
      for (const p of POSITIONS) {
        const e = lists[p]?.champs[c.id];
        if (e && e.rank > 0 && (!main || e.games > main.games)) main = { ...e, pos: p };
      }
      if (!main || main.wr == null) continue;
      const power = Math.max(0, (main.wr - (lists[main.pos].avgWr ?? avg)) * weight(main.games, K.meta) * nicheFactor(main.pr));
      const r = myWr != null ? threat[main.pos].get(c.id) : null;
      const harm = r ? Math.max(0, (myWr - r[COL.wr]) * weight(r[COL.n], K.matchup)) : 0;
      const presence = Math.min(1, Math.sqrt((main.pr || 0) / 5));
      const score = presence * (harm + (r ? 0.3 : 0.8) * power) * (main.pos === myPos ? 1 : 0.75);
      if (score < 0.3) continue;
      const reasons = [];
      if (harm >= 0.5) reasons.push(`${champ(myChampId).name} wins only ${de1(r[COL.wr])}% against ${c.name} instead of ${de1(myWr)}%`);
      if (power >= 0.5) reasons.push(`strong this patch in ${POS_NAME[main.pos]}`);
      if (!reasons.length) reasons.push(`often played in ${POS_NAME[main.pos]}`);
      banSuggestions.push({
        champ: c, score: round1(score), pos: main.pos, reasons,
        stats: { wr: main.wr, pr: main.pr, br: main.br, games: main.games },
        matchup: harm >= 0.5 ? { wr: round1(r[COL.wr]), n: r[COL.n] } : null,
      });
    }
    banSuggestions.sort((a, b) => b.score - a.score);
  }

  return {
    phase: session.timer?.phase || '',
    timeLeft: Math.max(0, Math.round((session.timer?.adjustedTimeLeftInPhase || 0) / 1000)),
    myAction,
    position: myPos,
    positionName: POS_NAME[myPos] || '',
    positionSource: posSource,
    myChampion: champ(myChampId),
    myLocked,
    laneOpponent: (() => {
      const e = enemies.find((x) => x.pos === myPos);
      return e ? { id: e.id, champ: e.champ, pos: e.pos, manual: Boolean(e.manual) } : null;
    })(),
    allies: allies.map((a) => ({ cellId: a.cellId, isMe: a.isMe, champ: a.champ, locked: a.locked, pos: a.pos, posGuessed: Boolean(a.posGuessed) })),
    enemyList: enemies.map((e) => ({ id: e.id, champ: e.champ, pos: e.pos })),
    enemies: (session.theirTeam || []).map((m) => {
      const e = enemies.find((x) => x.cellId === m.cellId);
      return { cellId: m.cellId, champ: e?.champ || null, pos: e?.pos || null };
    }),
    bans: { mine: [...allyBans].map(champ).filter(Boolean), theirs: [...enemyBans].map(champ).filter(Boolean) },
    needs: needLabels,
    enemyDamage,
    pickState,
    picks: picks.slice(0, 8),
    poolPicks: poolPicks.slice(0, 8),
    poolSize: (pool?.[myPos] || []).length,
    mine,
    totalCandidates,
    banSuggestions: banSuggestions.slice(0, 6),
    loading,
    avgWr: avg,
  };
}

module.exports = { formBonus, weightsFrom, PART_KEYS, FORM_MAX, advise, parseSession, assignPositions, teamNeeds, balanceOf, nicheFactor, weight, certainty, comfortBonus, comfortGate, COMFORT_MAX, WEIGHTS, K, POSITIONS, POS_NAME };
