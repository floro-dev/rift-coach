// Item-Sets für den Client (Shop links): aus dem angezeigten Build, nur auf Knopfdruck geschrieben.
// Reine Logik, ohne Netzwerk; das Schreiben macht main.js über die LCU.

const ids = (items) => (items || []).map((x) => String(x.id));
const block = (type, list) => ({ type, items: list.map((id) => ({ id, count: 1 })) });

// build: { start: { items }, core: { items }, options: [{ slot, items }] } aus einer Runen-Variante
// map: 'sr' (Summoner's Rift) oder 'aram' (Howling Abyss, eigenes Set je Champion)
function itemSetFor({ champId, champName, posName, build, map = 'sr' }) {
  const aram = map === 'aram';
  if (!build?.core?.items?.length) return null; // ohne Kern-Build kein Set
  const core = ids(build.core.items);
  const options = [];
  for (const o of build.options || []) {
    const first = o.items?.[0] && String(o.items[0].id);
    if (first && !core.includes(first) && !options.includes(first)) options.push(first);
  }
  const blocks = [block('Start', ids(build.start?.items)), block('Core', core), block('Options', options)].filter((b) => b.items.length);
  return {
    title: `Rift Coach ${champName}${posName ? ` ${posName}` : ''}`,
    uid: aram ? `rift-coach-aram-${champId}` : `rift-coach-${champId}`,
    associatedChampions: [champId],
    associatedMaps: [aram ? 12 : 11],
    map: aram ? 'HA' : 'SR', mode: 'any', type: 'custom', sortrank: 0, startedFrom: 'blank',
    blocks,
  };
}

// Altes Rift-Coach-Set desselben Champions (gleiche uid) ersetzen, alle anderen behalten – auch eigene mit gleichem Titel
function mergeItemSets(existing, set) {
  return [...(existing || []).filter((s) => s.uid !== set.uid), set];
}

module.exports = { itemSetFor, mergeItemSets };
