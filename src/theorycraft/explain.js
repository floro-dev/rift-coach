// Deeper Item Thinking – Texte aus dem Vergleichs-JSON (compare.js). Feste Vorlagen statt Sprachmodell:
// jede Zahl im Text steht so im Vergleich, nichts wird geschätzt oder erfunden.

const pct = (x) => `${x >= 10 ? Math.round(x) : Math.round(x * 10) / 10}%`;
const int = (x) => Math.round(x).toLocaleString('en-US');

// Kategorien, in denen argumentiert wird, mit den Szenarien, die sie belegen
const CATEGORIES = [
  { key: 'poke_vs_allin', label: 'Poke vs. all-in', scenarios: ['poke', 'instance_r', 'combo_1t'] },
  { key: 'targets', label: 'One target vs. teamfight', scenarios: ['rot1_2t', 'rot1_4t', 'rot2_4t'] },
  { key: 'rhythm', label: 'Fight rhythm', scenarios: ['rot3_2t_break0', 'rot3_2t_break6', 'rot3_2t_break12'] },
];

function explain(cmp) {
  const name = { a: cmp.items[0].name, b: cmp.items[1].name };
  const sc = Object.fromEntries(cmp.scenarios.map((s) => [s.key, s]));
  const line = (s) => {
    if (!s) return null;
    const w = s.winner;
    const nums = `${int(s.damage.a)} vs ${int(s.damage.b)}`;
    return {
      scenarioKey: s.key,
      winner: w,
      text: w === 'tie' ? `${s.label}: even (${nums}).` : `${s.label}: ${name[w]} +${pct(s.damage.diffPct)} (${nums}).`,
    };
  };

  const categories = CATEGORIES.map((c) => {
    const points = c.scenarios.map((k) => line(sc[k])).filter(Boolean);
    const wins = { a: points.filter((p) => p.winner === 'a').length, b: points.filter((p) => p.winner === 'b').length };
    const leader = wins.a > wins.b ? 'a' : wins.b > wins.a ? 'b' : null;
    return { key: c.key, label: c.label, leader, points };
  });

  // Kill-Schwellen (bei AD-Champions zählt Rüstung statt MR)
  const res = (b) => (cmp.damageProfile === 'physical' ? `${b.armor} armor` : `${b.mr} MR`);
  const bp = cmp.breakpoints.map((b) => {
    const both = b.comboKillsA && b.comboKillsB;
    const none = !b.comboKillsA && !b.comboKillsB;
    let text;
    if (both) text = `${b.label} (${int(b.hp)} HP, ${res(b)}): the full combo kills with both.`;
    else if (none) text = `${b.label} (${int(b.hp)} HP, ${res(b)}): no kill with either (${int(b.hpLeftA)} vs ${int(b.hpLeftB)} HP left).`;
    else {
      const w = b.comboKillsA ? 'a' : 'b';
      const l = w === 'a' ? 'b' : 'a';
      text = `${b.label} (${int(b.hp)} HP, ${res(b)}): only ${name[w]} kills; ${name[l]} leaves ${int(l === 'a' ? b.hpLeftA : b.hpLeftB)} HP.`;
    }
    return { profile: b.profile, winner: both || none ? 'tie' : b.comboKillsA ? 'a' : 'b', text };
  });

  // Gold
  const g = cmp.gold;
  const goldPoints = [];
  if (g.diff) goldPoints.push(`${name[g.diff < 0 ? 'a' : 'b']} is ${int(Math.abs(g.diff))} gold cheaper.`);
  if (g.damagePer1000?.a && g.damagePer1000?.b) goldPoints.push(`Full combo per 1000 gold: ${name.a} ${int(g.damagePer1000.a)}, ${name.b} ${int(g.damagePer1000.b)}.`);
  const sa = g.spikeMinute?.a;
  const sb = g.spikeMinute?.b;
  if (sa && sb && Math.abs(sa - sb) >= 1) goldPoints.push(`${name[sa < sb ? 'a' : 'b']} is usually finished ${Math.round(Math.abs(sa - sb))} min earlier.`);

  // Fazit
  const winsA = cmp.scenarios.filter((s) => s.winner === 'a').length;
  const winsB = cmp.scenarios.filter((s) => s.winner === 'b').length;
  const bpEdge = bp.filter((b) => b.winner === 'a').length - bp.filter((b) => b.winner === 'b').length;
  const cat = Object.fromEntries(categories.map((c) => [c.key, c.leader]));
  let headline;
  let recommendation = null;
  const situ = (k, w) => (w ? { a: `${name.a} for ${k}`, b: `${name.b} for ${k}` }[w] : null);
  if (winsA >= 7 && bpEdge >= 0) { headline = `${name.a} is the stronger item in almost every fight here.`; recommendation = 'a'; }
  else if (winsB >= 7 && bpEdge <= 0) { headline = `${name.b} is the stronger item in almost every fight here.`; recommendation = 'b'; }
  else {
    const parts = [
      situ('burst and poke', cat.poke_vs_allin),
      situ('teamfights', cat.targets),
      situ('long fights without breaks', sc.rot3_2t_break0?.winner === 'tie' ? null : sc.rot3_2t_break0?.winner),
    ].filter(Boolean);
    const uniq = [...new Set(parts)];
    headline = uniq.length ? `${uniq.join(', ')}.` : 'Both items deal about the same damage here; pick by stats and gold.';
    if (winsA - winsB >= 3) recommendation = 'a';
    else if (winsB - winsA >= 3) recommendation = 'b';
  }
  const killEdge = bp.find((b) => b.winner !== 'tie');
  const winsWhen = {
    a: cmp.winsWhen.a.map((w) => w.text),
    b: cmp.winsWhen.b.map((w) => w.text),
  };
  return {
    headline,
    recommendation,
    situational: recommendation == null,
    killNote: killEdge ? killEdge.text : null,
    categories,
    breakpoints: bp,
    gold: goldPoints,
    winsWhen,
    warnings: cmp.warnings.map((w) => w.text),
  };
}

// "Zed, Jinx and Lux"
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// Szenarien für Kurzvergleiche (Hover-Zeile, Begründung in der Champ-Select-Zeile)
const TIP_SCENARIOS = [['poke', 'poke'], ['combo_1t', 'all-in'], ['rot2_4t', 'teamfights']];
// Kurzname für Fließtext: "Rabadon's Deathcap" -> "Rabadon's", "Blackfire Torch" bleibt
const shortName = (n) => (/^\S+'s\s/.test(n) ? n.split(' ')[0] : n);

// Eine Zeile für die Champ Select: welches Item gegen genau diese Gegner, mit Kills und Teamfight.
// pick = 'a' | 'b' | null (beide etwa gleich gut)
function matchLine(cmp) {
  if (!cmp.vsEnemies?.length) return null;
  const name = { a: shortName(cmp.items[0].name), b: shortName(cmp.items[1].name) };
  const K = {
    a: cmp.vsEnemies.filter((e) => e.comboKillsA).map((e) => e.label),
    b: cmp.vsEnemies.filter((e) => e.comboKillsB).map((e) => e.label),
  };
  const winsA = cmp.scenarios.filter((s) => s.winner === 'a').length;
  const winsB = cmp.scenarios.filter((s) => s.winner === 'b').length;
  const tf = cmp.teamfight;
  const score = (winsA - winsB) + 2 * (K.a.length - K.b.length) + (tf?.winner === 'a' ? 2 : tf?.winner === 'b' ? -2 : 0);
  const pick = score >= 2 ? 'a' : score <= -2 ? 'b' : null;
  // Die Zeile steht hinter dem fett gedruckten empfohlenen Item: dessen Name entfällt im Satz
  const who = (side) => (side === pick ? '' : `${name[side]} `);

  const parts = [];
  // warum das empfohlene Item: seine größten Vorsprünge bei Poke, All-in, Teamfight
  if (pick) {
    const sc = Object.fromEntries(cmp.scenarios.map((s) => [s.key, s]));
    // Teamfight steht schon gegen die echten Gegner in der Zeile, dann nicht noch einmal gegen Puppen
    const leads = TIP_SCENARIOS.filter(([k]) => !(tf && k === 'rot2_4t')).map(([k, label]) => [sc[k], label]).filter(([s]) => s?.winner === pick)
      .sort((x, y) => y[0].damage.diffPct - x[0].damage.diffPct).slice(0, 2).map(([s, label]) => `+${pct(s.damage.diffPct)} ${label}`);
    if (leads.length) parts.push(leads.join(', '));
  }
  if (!K.a.length && !K.b.length) parts.push('no solo kill with either');
  else if (K.a.length === K.b.length && K.a.every((x) => K.b.includes(x))) parts.push(`both kill ${list(K.a)} with the full combo`);
  else {
    const w = K.a.length >= K.b.length ? 'a' : 'b';
    const l = w === 'a' ? 'b' : 'a';
    const subset = K[l].every((x) => K[w].includes(x));
    parts.push(`${who(w)}kills ${list(K[w])} with the full combo${!K[l].length ? `, ${name[l]} nobody` : subset ? `, ${name[l]} only ${list(K[l])}` : `, ${name[l]} ${list(K[l])}`}`);
  }
  if (tf) parts.push(tf.winner === 'tie' ? `even in a ${tf.targets}-target teamfight` : `${who(tf.winner)}+${pct(tf.damage.diffPct)} in a ${tf.targets}-target teamfight`);
  return { pick, score, text: parts.join(' · '), kills: K };
}

// Mini-Zeile fürs Hover-Fenster eines Items: "vs Blackfire Torch: +28% poke, −2% teamfights"
function tipLines(cmp) {
  const name = { a: cmp.items[0].name, b: cmp.items[1].name };
  const sc = Object.fromEntries(cmp.scenarios.map((s) => [s.key, s]));
  const line = (side) => {
    const parts = TIP_SCENARIOS.filter(([k]) => sc[k]).map(([k, label]) => {
      const s = sc[k];
      if (s.winner === 'tie') return `±0% ${label}`;
      return `${s.winner === side ? '+' : '−'}${pct(s.damage.diffPct)} ${label}`;
    });
    return `vs ${name[side === 'a' ? 'b' : 'a']}: ${parts.join(', ')}`;
  };
  return { a: line('a'), b: line('b') };
}

module.exports = { explain, matchLine, tipLines, shortName, CATEGORIES };
