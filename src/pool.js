// Champion-Pool: eigene Champions pro Rolle, wie gut sie zusammen die häufigen Gegner abdecken,
// und welche Champions die Lücken schließen. Rein und ohne Netzwerk, damit testbar.
//
// Matchups kommen aus den Builds der häufigsten Gegner (lolalytics "enemy"-Tabelle): Dort steht, wie der
// Gegner gegen jeden Champion der Lane abschneidet. Kandidat gegen Gegner = 100 − Gegner gegen Kandidat.
// So reichen ~12 Abrufe pro Rolle, egal wie viele Kandidaten bewertet werden.
//
// Wie in der Pick-Bewertung wird jede Matchup-Winrate mit n / (n + K) Richtung 50 % gezogen,
// damit wenige Spiele keinen Zufallswert als Stärke ausgeben.

const { weight, nicheFactor, comfortBonus, K, POS_NAME } = require('./advisor');

const COL = { id: 0, wr: 1, d1: 2, d2: 3, pr: 4, n: 5 };
const THREATS = 12;          // so viele häufigste Picks der Lane gelten als "häufige Gegner"
const GOOD = 50.8;           // bereinigte Winrate ab der ein Champion eine gute Antwort ist
const BAD = 49.2;            // darunter: schlechte Antwort
const MAX_POOL = 8;          // mehr pro Rolle wird nicht gespeichert
const round1 = (v) => Math.round(v * 10) / 10;
const num1 = (v) => (v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1));

const adjWr = (wr, n) => 50 + (wr - 50) * weight(n, K.matchup);
const answerState = (adj) => (adj == null ? 'unknown' : adj >= GOOD ? 'good' : adj >= BAD ? 'even' : 'bad');

// Pool aus der Konfiguration bereinigen: nur bekannte Rollen, Zahlen, keine Doppelten, höchstens MAX_POOL
function cleanPool(raw, positions) {
  const out = {};
  for (const p of positions) {
    const ids = Array.isArray(raw?.[p]) ? raw[p].map(Number).filter((x) => Number.isInteger(x) && x > 0) : [];
    out[p] = [...new Set(ids)].slice(0, MAX_POOL);
  }
  return out;
}

// input:
//   pos, pool: [championId], list: Tier-Liste der Lane (undefined = lädt, null = keine Daten),
//   buildOf(id): Build des Champions auf der Lane (undefined = lädt), champ(id), trait(id),
//   mastery: { championId: { level, points } } oder null (Einstellung "Factor in my champion mastery" aus)
// Eigene Mastery zählt bei den Vorschlägen mit: Erfahrung auf einem Champion ist im Draft der größte Einzelfaktor.
// Der Bonus ist wie in der Pick-Bewertung begrenzt (höchstens +1,5 bei sehr viel Mastery), hier mit 0,6 gewichtet.
const MASTERY_WEIGHT = 0.6;
const MASTERY_MIN = 30000; // ab so vielen Punkten gilt ein Champion als "spielst du schon"
function analyzePool({ pos, pool = [], list, buildOf, champ, trait = () => null, mastery = null }) {
  const base = { pos, posName: POS_NAME[pos] || pos, poolIds: pool };
  if (list === undefined) return { ...base, state: 'loading' };
  if (!list) return { ...base, state: 'no-data' };
  const avg = list.avgWr ?? 50;
  const entry = (id) => list.champs[id] || null;

  // häufigste Gegner der Lane
  const threatIds = Object.entries(list.champs)
    .filter(([, c]) => c.rank > 0 && c.pr != null)
    .sort((a, b) => b[1].pr - a[1].pr)
    .slice(0, THREATS)
    .map(([id]) => Number(id));
  let loading = 0;
  const rows = new Map();
  const pending = new Set();
  for (const id of threatIds) {
    const b = buildOf(id);
    if (b === undefined) { loading++; pending.add(id); }
    rows.set(id, b ? new Map((b.enemy?.[pos] || []).map((r) => [r[COL.id], r])) : null);
  }
  const threatPr = (id) => entry(id)?.pr || 0;
  // bereinigte Winrate von Kandidat c gegen Gegner t (null = unbekannt oder Spiegel-Matchup)
  const vs = (c, t) => {
    if (c === t) return null;
    const r = rows.get(t)?.get(c);
    if (!r || !r[COL.n]) return null;
    return { wr: round1(100 - r[COL.wr]), n: r[COL.n], adj: adjWr(100 - r[COL.wr], r[COL.n]) };
  };
  const strength = (id) => {
    const e = entry(id);
    return e?.wr != null ? (e.wr - avg) * weight(e.games || 0, K.meta) * nicheFactor(e.pr) : 0;
  };
  // Blind-Sicherheit: nach Pickrate gewichteter Schnitt gegen die häufigen Gegner, und das schlechteste Matchup
  const safety = (id) => {
    let sum = 0, w = 0, worst = null, known = 0;
    for (const t of threatIds) {
      const m = vs(id, t);
      if (!m) continue;
      known++;
      sum += (m.adj - 50) * threatPr(t);
      w += threatPr(t);
      if (!worst || m.adj < worst.adj) worst = { id: t, ...m };
    }
    return { avg: w ? sum / w : 0, worst, known };
  };
  const stat = (id) => {
    const e = entry(id);
    const m = mastery?.[id];
    return { wr: e?.wr ?? null, pr: e?.pr ?? null, games: e?.games ?? 0, grade: e?.grade || 0, ranked: Boolean(e && e.rank > 0), mastery: m ? { level: m.level, points: m.points } : null };
  };
  const comfort = (id) => (mastery ? comfortBonus(mastery[id]?.points) * MASTERY_WEIGHT : 0);

  // ---------- eigene Champions ----------
  const members = pool.filter((id) => champ(id)).map((id) => {
    const s = safety(id);
    const vsList = threatIds.map((t) => ({ t, m: vs(id, t) })).filter((x) => x.m);
    vsList.sort((a, b) => b.m.adj - a.m.adj);
    return {
      id, champ: champ(id), ...stat(id),
      damage: trait(id)?.damage || null,
      safety: round1(s.avg),
      worst: s.worst && s.worst.adj < BAD ? { champ: champ(s.worst.id), wr: s.worst.wr } : null,
      strongVs: vsList.filter((x) => x.m.adj >= GOOD).slice(0, 3).map((x) => ({ champ: champ(x.t), wr: x.m.wr })),
      weakVs: vsList.filter((x) => x.m.adj < BAD).slice(-2).reverse().map((x) => ({ champ: champ(x.t), wr: x.m.wr })),
    };
  });

  // ---------- Abdeckung der häufigen Gegner ----------
  const bestAnswer = (t, ids) => {
    let best = null;
    for (const id of ids) {
      const m = vs(id, t);
      if (m && (!best || m.adj > best.adj)) best = { id, ...m };
    }
    return best;
  };
  const threats = threatIds.map((t) => {
    let best = bestAnswer(t, pool);
    // Gegner ist selbst im Pool: das Spiegel-Matchup ist ausgeglichen (50 %), falls niemand besser antwortet
    if (pool.includes(t) && rows.get(t) && (!best || best.adj < 50)) best = { id: t, wr: 50, n: 0, adj: 50 };
    return {
      champ: champ(t), pr: threatPr(t), loading: pending.has(t),
      answer: best ? { champ: champ(best.id), wr: best.wr, n: best.n, mirror: best.id === t } : null,
      state: pool.length ? (rows.get(t) ? answerState(best?.adj ?? null) : 'unknown') : 'none',
      adj: best?.adj ?? null,
    };
  }).filter((t) => t.champ);
  const known = threats.filter((t) => t.state !== 'unknown' && t.state !== 'none');
  const prSum = known.reduce((s, t) => s + t.pr, 0);
  const coverage = {
    good: known.filter((t) => t.state === 'good').length,
    total: threats.length,
    share: prSum ? Math.round((known.filter((t) => t.state === 'good').reduce((s, t) => s + t.pr, 0) / prSum) * 100) : null,
  };

  // ---------- Vorschläge ----------
  const inPool = new Set(pool);
  const candidates = Object.entries(list.champs)
    .map(([id, c]) => [Number(id), c])
    .filter(([id, c]) => c.rank > 0 && (c.games || 0) >= 500 && !inPool.has(id) && champ(id));
  const blindScore = (id) => {
    const s = safety(id);
    return strength(id) + s.avg + (s.worst ? Math.min(0, s.worst.adj - 47) * 0.5 : 0) + comfort(id);
  };
  const item = (id, extra = {}) => ({ id, champ: champ(id), ...stat(id), damage: trait(id)?.damage || null, ...extra });
  const groups = [];

  // 0) Champions, die du schon spielst: viel Mastery, auf der Lane gewertet und nicht schwach
  if (mastery) {
    const own = candidates
      .filter(([id]) => (mastery[id]?.points || 0) >= MASTERY_MIN)
      .map(([id]) => ({ id, s: safety(id), str: strength(id) }))
      .filter((x) => x.str + x.s.avg > -3) // nur klar schwache Champions fallen raus; Erfahrung wiegt viel
      .sort((a, b) => (mastery[b.id].points - mastery[a.id].points))
      .slice(0, 6)
      .map(({ id, s, str }) => {
        const weak = str + s.avg < -0.5;
        const why = weak ? `weaker this patch (${num1(entry(id)?.wr)}% win rate)`
          : s.worst && s.worst.adj < BAD ? `weakest vs ${champ(s.worst.id)?.name} (${s.worst.wr}%)`
          : `blind safety ${s.avg >= 0 ? '+' : '−'}${Math.abs(round1(s.avg))}`;
        return item(id, { reason: `you know this champion · ${why}` });
      });
    if (own.length) {
      groups.push({
        kind: 'mastery',
        title: 'Champions you already play',
        text: `Your champions with the most mastery that are played in ${POS_NAME[pos] || 'this lane'}. Experience on a champion is the biggest single factor in a draft.`,
        items: own,
      });
    }
  }

  // 1) Blind Picks: stark im Patch und selten gekontert. Mit genau einem Champion im Pool: anderer Spielstil.
  const blindPool = members.length < 2;
  if (blindPool) {
    const style = (id) => trait(id)?.roles?.[0] || null;
    const firstStyle = members.length === 1 ? style(members[0].id) : null;
    const firstDamage = members.length === 1 ? members[0].damage : null;
    const list1 = candidates
      .filter(([id]) => !firstStyle || style(id) !== firstStyle)
      .map(([id]) => ({ id, score: blindScore(id) + (firstDamage && trait(id)?.damage && trait(id).damage !== firstDamage ? 0.4 : 0) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(({ id }) => {
        const s = safety(id);
        return item(id, { reason: s.worst && s.worst.adj < BAD ? `strong this patch · weakest vs ${champ(s.worst.id)?.name} (${s.worst.wr}%)` : 'strong this patch and rarely countered' });
      });
    if (list1.length) {
      groups.push({
        kind: 'blind',
        title: members.length ? 'Second blind pick, different style' : 'Start with a blind pick',
        text: members.length
          ? `Another champion you can pick early, but with a different playstyle than ${members[0].champ.name}.`
          : 'A champion you are happy to pick first: strong this patch and not easily countered by common picks.',
        items: list1,
      });
    }
  }

  // 2) Lücken schließen: wer schlägt die Gegner, gegen die der Pool noch keine gute Antwort hat?
  const open = threats.filter((t) => pool.length && (t.state === 'bad' || t.state === 'even'));
  if (open.length && members.length >= 1) {
    const openW = open.reduce((s, t) => s + t.pr, 0) || 1;
    const scored = candidates.map(([id]) => {
      let gain = 0;
      const covers = [];
      for (const t of open) {
        const m = vs(id, t.champ.id);
        if (!m) continue;
        gain += (t.pr / openW) * Math.max(0, m.adj - Math.max(50, t.adj ?? 50));
        if (m.adj >= GOOD) covers.push({ champ: t.champ, wr: m.wr });
      }
      return { id, covers, score: gain * 3 + 0.3 * strength(id) + comfort(id) };
    }).filter((x) => x.covers.length).sort((a, b) => b.score - a.score || b.covers.length - a.covers.length).slice(0, 6);
    if (scored.length) {
      groups.push({
        kind: 'cover',
        title: 'Covers your gaps',
        text: `Good answers to common ${POS_NAME[pos] || ''} picks your pool struggles with.`,
        items: scored.map(({ id, covers }) => item(id, { covers, reason: `good vs ${covers.slice(0, 3).map((c) => c.champ.name).join(', ')}` })),
      });
    }
  }

  // 3) Schadensart: nur AD oder nur AP im Pool -> die andere Seite ergänzen (gegen Rüstung/Magieresistenz-Stacking)
  const dmg = members.map((m) => m.damage).filter(Boolean);
  const onlyPhys = dmg.length >= 2 && dmg.every((d) => d === 'physical');
  const onlyMagic = dmg.length >= 2 && dmg.every((d) => d === 'magic');
  if (onlyPhys || onlyMagic) {
    const want = onlyPhys ? 'magic' : 'physical';
    const list3 = candidates.filter(([id]) => trait(id)?.damage === want)
      .map(([id]) => ({ id, score: blindScore(id) })).sort((a, b) => b.score - a.score).slice(0, 4)
      .map(({ id }) => item(id, { reason: `${want} damage · ${safety(id).avg >= 0 ? 'safe blind' : 'situational'}` }));
    if (list3.length) {
      groups.push({
        kind: 'damage', title: onlyPhys ? 'Add magic damage' : 'Add physical damage',
        text: `Your pool deals only ${onlyPhys ? 'physical' : 'magic'} damage. One ${want} champion helps when your team lacks it.`,
        items: list3,
      });
    }
  }

  // mit kleinem Pool zuerst die eigenen Champions, danach Blind Picks und Lücken
  if (members.length >= 3) groups.sort((a, b) => (a.kind === 'mastery') - (b.kind === 'mastery'));
  return { ...base, state: 'ok', avgWr: avg, members, threats, coverage, groups, loading, maxPool: MAX_POOL, usesMastery: Boolean(mastery) };
}

module.exports = { analyzePool, cleanPool, adjWr, answerState, GOOD, BAD, MAX_POOL, THREATS };
