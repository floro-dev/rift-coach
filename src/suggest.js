// Vorschläge für die Spielersuche: Spieler, die der Client schon kennt.
// Quellen: Freundesliste, zuletzt mitgespielte Spieler, Spieler aus geladenen Profilen, man selbst.
// Eine weltweite Namenssuche bietet der Client nicht an.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');

// Liste ohne Doppelte (nach puuid, sonst Name#Tag); frühere Quellen gewinnen, fehlende Felder werden ergänzt.
function collectKnown({ me = null, friends = [], recent = [], cached = [] }) {
  const out = new Map();
  const add = (p, source) => {
    if (!p?.gameName || !p.tagLine) return;
    const key = p.puuid || `${norm(p.gameName)}#${norm(p.tagLine)}`;
    const prev = out.get(key);
    if (prev) {
      if (prev.icon == null && p.icon != null) prev.icon = p.icon;
      return;
    }
    out.set(key, { puuid: p.puuid || null, gameName: p.gameName, tagLine: p.tagLine, icon: p.icon ?? null, source, at: p.at || 0 });
  };
  if (me) add({ ...me, tagLine: me.tagLine }, 'you');
  for (const f of friends) add({ puuid: f.puuid, gameName: f.gameName, tagLine: f.gameTag || f.tagLine, icon: f.icon > 0 ? f.icon : null }, 'friend');
  for (const r of recent) add({ puuid: r.puuid, gameName: r.gameName, tagLine: r.tagLine, at: Date.parse(r.gameCreationDate) || 0 }, 'recent');
  for (const c of cached) add(c, 'seen');
  return [...out.values()];
}

// Treffer für die Eingabe "name" oder "name#tag": Namensanfang vor Teiltreffer, Freunde vor anderen.
function matchPlayers(list, query, limit = 6) {
  const [rawName, rawTag] = String(query || '').split('#');
  const qn = norm(rawName);
  const qt = rawTag != null ? norm(rawTag) : null;
  if (qn.length < 2) return [];
  const rankSource = { you: 0, friend: 1, recent: 2, seen: 3 };
  const hits = [];
  for (const p of list) {
    const n = norm(p.gameName);
    const at = n.indexOf(qn);
    if (at < 0) continue;
    if (qt && !norm(p.tagLine).startsWith(qt)) continue;
    hits.push({ p, score: (at === 0 ? 0 : 10) + (n === qn ? -5 : 0) + rankSource[p.source] });
  }
  hits.sort((a, b) => a.score - b.score || (b.p.at || 0) - (a.p.at || 0) || a.p.gameName.localeCompare(b.p.gameName));
  return hits.slice(0, limit).map((h) => h.p);
}

module.exports = { collectKnown, matchPlayers, norm };
