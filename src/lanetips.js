// Lane-Tipps für genau ein Matchup: wann traden, wann sicher spielen. Jede Regel schreibt nur dann einen Satz,
// wenn die Fähigkeiten-Fakten (abilities.js) ihn tragen; jede Zahl stammt aus Riots Daten (Rang 1 für die Lane-Phase).

const MAX_LINES = 3;
const KEY_TAGS = ['cc', 'dash', 'untargetable', 'block', 'unstoppable']; // Fähigkeiten, nach denen ein Fenster offen ist

// kurze Beschreibung der Art: "pull", "dash", "untargetable" …
function kind(a) {
  if (a.cc) return a.cc;
  if (a.tags.includes('dash')) return 'dash';
  if (a.tags.includes('untargetable')) return 'untargetable';
  if (a.tags.includes('block')) return 'blocks projectiles';
  if (a.tags.includes('unstoppable')) return 'unstoppable';
  return null;
}
const cd1 = (a) => a.cd?.[1] || 0;
const label = (a) => `${a.key} (${a.name})`;
// "E (Apprehend, pull)", aber "E (Charm)" statt "E (Charm, charm)"
const labelKind = (a) => (kind(a) && kind(a) !== a.name.toLowerCase() ? `${a.key} (${a.name}, ${kind(a)})` : label(a));
const MAX_REACH = 1000; // weiter ist meist eine Zone oder ein Wurf, keine Engage-Reichweite
const icon = (a) => ({ key: a.key, icon: a.icon, name: a.name, tip: a.tip || null }); // tip: offizielles Hover-Fenster
const has = (a, tags) => tags.some((t) => a.tags.includes(t));

// me, opp: Ergebnis von abilityFacts; early: 'pos' | 'neg' | 'even' (aus der Statistik); pos: Lane
function laneTips({ me, opp, early = 'even' }) {
  const trade = [];
  const safe = [];
  const O = opp.champ.name;
  const M = me.champ.name;
  const oBasic = opp.abilities.filter((a) => a.key !== 'R');
  const oR = opp.abilities.find((a) => a.key === 'R');

  // 1. Fenster nach einer wichtigen Fähigkeit mit langer Abklingzeit (Kontrolle, Sprung, Flucht)
  oBasic.filter((a) => has(a, KEY_TAGS) && cd1(a) >= 8).sort((a, b) => cd1(b) - cd1(a)).slice(0, 2).forEach((a, i) => {
    trade.push({ text: `After ${O} uses ${labelKind(a)}, you have about ${cd1(a)} s at rank 1 to trade.`, icons: [icon(a)], weight: 5 - i * 0.5 });
  });

  // 2. Reichweite, die man respektieren muss: weitester Kontrolleffekt oder Sprung
  const reach = oBasic.filter((a) => has(a, ['cc', 'dash']) && a.range && a.range <= MAX_REACH).sort((a, b) => b.range - a.range)[0];
  if (reach) safe.push({ text: `Stay more than ${reach.range} away while ${O}'s ${label(reach)} is up.`, icons: [icon(reach)], weight: 4 });

  // 3. Fernkampf gegen Nahkampf
  if (me.champ.ranged && !opp.champ.ranged && me.champ.range && opp.champ.range) {
    trade.push({ text: `Auto-attack ${O} when they walk up for a last hit (your range ${me.champ.range} vs ${opp.champ.range}).`, icons: [], weight: 4 });
  } else if (!me.champ.ranged && opp.champ.ranged) {
    const gate = oBasic.filter((a) => has(a, ['cc'])).sort((a, b) => cd1(b) - cd1(a))[0]
      || oBasic.filter((a) => a.tags.includes('poke')).sort((a, b) => cd1(b) - cd1(a))[0];
    if (gate) {
      trade.push({ text: `Walk up only after ${O}'s ${label(gate)} is used${cd1(gate) ? ` (${cd1(gate)} s at rank 1)` : ''}; until then last-hit near your tower.`, icons: [icon(gate)], weight: 4 });
    }
  }

  // 4. Eigene Antwort auf den gegnerischen Sprung
  const oDash = opp.abilities.filter((a) => a.tags.includes('dash')).sort((a, b) => (b.key === 'R') - (a.key === 'R') || cd1(b) - cd1(a))[0];
  const answer = me.abilities.filter((a) => a.key !== 'R' && has(a, ['cc', 'untargetable', 'block'])).sort((a, b) => cd1(a) - cd1(b))[0];
  if (oDash && answer) {
    safe.push({ text: `Hold ${M}'s ${label(answer)} for ${O}'s ${label(oDash)}.`, icons: [icon(answer), icon(oDash)], weight: 3 });
  }

  // 5. Schild oder Heilung des Gegners
  const used = new Set(trade.flatMap((l) => l.icons.map((i) => i.key)));
  const sustain = oBasic.filter((a) => has(a, ['shield', 'heal']) && cd1(a) > 0 && !used.has(a.key)).sort((a, b) => cd1(b) - cd1(a))[0];
  if (sustain) {
    const what = sustain.tags.includes('shield') ? 'shields' : 'heals';
    trade.push({ text: `${O}'s ${label(sustain)} ${what}: trade while it is on cooldown (${cd1(sustain)} s at rank 1).`, icons: [icon(sustain)], weight: 2 });
  }

  // 6. Ab Level 6: gefährliche R
  if (oR && has(oR, ['cc', 'dash']) && cd1(oR)) {
    safe.push({ text: `From level 6, respect ${O}'s ${labelKind(oR)}: back off when you are low while it is up (${cd1(oR)} s at rank 1).`, icons: [icon(oR)], weight: 3 });
  }

  const pick = (list) => list.map((l, i) => ({ ...l, i })).sort((a, b) => b.weight - a.weight || a.i - b.i).slice(0, MAX_LINES).map(({ i, ...l }) => l);
  return { trade: pick(trade), safe: pick(safe), order: early === 'neg' ? ['safe', 'trade'] : ['trade', 'safe'] };
}

module.exports = { laneTips };
