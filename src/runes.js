// Runenempfehlung für den aktuell gewählten Champion. In den Client übernommen wird nur auf Klick (Import).
//
// Quelle sind die Runen-Sets von lolalytics (gewählter Rang und Region, aktueller Patch, Champion + Lane):
//   "pick" – das meistgespielte Set          "win" – das Set mit der höchsten Winrate
// Ist der Lane-Gegner bekannt und gibt es für genau dieses Matchup genug Spiele, kommt das
// meistgespielte Set aus diesem Matchup dazu. Höchstens drei Varianten.
//
// Reihenfolge: Das meistgespielte Set steht vorn. Das Set mit der höchsten Winrate rückt nur dann
// nach vorn, wenn es auch nach Abzug der statistischen Unsicherheit (untere 99-%-Grenze) besser ist.
// Eine hohe Winrate aus wenigen Spielen allein reicht also nicht.

const MIN_GAMES = 100;          // darunter wird ein Set nicht als Empfehlung gezeigt
const MIN_MATCHUP_GAMES = 150;  // Spiele im Matchup, damit die Matchup-Variante erscheint
const Z99 = 2.576;

// Untere Grenze des Wilson-Intervalls für eine Winrate (in Prozent).
function lowerBound(wrPct, n, z = Z99) {
  if (!n) return 0;
  const p = wrPct / 100;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return ((centre - margin) / denom) * 100;
}

// Seite im Format der Client-API (/lol-perks/v1/pages)
const pageOf = (set, tree) => ({ primaryStyleId: tree.primary.id, subStyleId: tree.secondary.id, perkIds: [...set.pri, ...set.sec, ...set.mod].map(Number) });

// Beschwörerzauber: die häufigsten Kombinationen (mit Namen und Icons)
const MIN_SPELL_GAMES = 100;
function spellView(list, spells) {
  return (list || [])
    .filter((x) => x.n >= MIN_SPELL_GAMES && x.ids?.length === 2 && x.ids.every((id) => spells?.[id]))
    .slice(0, 2)
    .map((x) => ({ ids: x.ids.map(Number), spells: x.ids.map((id) => ({ id: Number(id), name: spells[id].name, icon: spells[id].icon })), wr: x.wr, pr: x.pr, n: x.n }));
}

const sameSet = (a, b) => a && b && [a.pri, a.sec, a.mod].every((x, i) => String(x) === String([b.pri, b.sec, b.mod][i]));

// Baut aus den Runen-IDs die Ansicht wie im Client: komplette Reihen, gewählte Rune markiert.
function buildTree(set, runes) {
  const styleOf = (perkId) => runes.styles.find((s) => s.slots.some((slot) => slot.type !== 'kStatMod' && slot.perks.includes(perkId)));
  const primary = styleOf(set.pri[0]);
  const secondary = styleOf(set.sec[0]);
  if (!primary || !secondary || set.pri.length !== 4 || set.sec.length !== 2 || set.mod.length !== 3) return null;

  const perk = (id, selected) => {
    const p = runes.perks[id];
    return p ? { id, name: p.name, icon: p.icon, desc: p.desc, selected } : null;
  };
  const regular = (style) => style.slots.filter((s) => s.type !== 'kStatMod');
  const shardSlots = primary.slots.filter((s) => s.type === 'kStatMod');

  const priRows = regular(primary).map((slot, i) => slot.perks.map((id) => perk(id, id === set.pri[i])));
  // Sekundärpfad: keine Schlüsselrune, zwei gewählte Runen aus drei Reihen.
  const secRows = regular(secondary).slice(1).map((slot) => slot.perks.map((id) => perk(id, set.sec.includes(id))));
  const shards = shardSlots.map((slot, i) => ({ label: slot.label, perks: slot.perks.map((id) => perk(id, id === set.mod[i])) }));

  const rows = [...priRows, ...secRows, ...shards.map((s) => s.perks)];
  const complete =
    rows.every((r) => r.every(Boolean)) &&
    priRows.length === 4 && priRows.every((r) => r.filter((p) => p.selected).length === 1) &&
    secRows.flat().filter((p) => p.selected).length === 2 &&
    shards.length === 3 && shards.every((s) => s.perks.filter((p) => p.selected).length === 1);
  if (!complete) return null; // unvollständige oder unbekannte Runen nie als Empfehlung zeigen

  return {
    primary: { id: primary.id, name: primary.name, icon: primary.icon, rows: priRows },
    secondary: { id: secondary.id, name: secondary.name, icon: secondary.icon, rows: secRows },
    shards,
  };
}

// Item-Build aus lolalytics-Daten in Anzeigeform (Namen und Icons aus Data Dragon).
const MIN_BUILD_GAMES = 50;
function itemView(b, items) {
  if (!b || !items) return null;
  const it = (id) => (items[id] ? { id, name: items[id].name, icon: items[id].icon } : null);
  const list = (ids) => ids.map(it).filter(Boolean);
  const start = b.start && b.start.n >= MIN_BUILD_GAMES ? { items: list(b.start.set), wr: b.start.wr, n: b.start.n } : null;
  const core = b.core && b.core.n >= MIN_BUILD_GAMES ? { items: list(b.core.set), wr: b.core.wr, n: b.core.n } : null;
  const options = [4, 5, 6]
    .map((slot) => ({ slot, items: (b[`item${slot}`] || []).filter((x) => x.n >= 30 && items[x.id]).slice(0, 3).map((x) => ({ ...it(x.id), wr: x.wr, n: x.n })) }))
    .filter((o) => o.items.length);
  if (!start && !core && !options.length) return null;
  return { start, core, options };
}

// input: { champ, pos, posName, build, vs, opponent, runes, defaultPos }
//   build / vs: undefined = lädt noch · null = keine Daten · sonst Daten von lolalytics
function runeAdvice({ champ, posName, build, vs, opponent, runes, items = null, spells = null, laneNote = null }) {
  if (!champ) return { state: 'none' };
  const base = { champ, positionName: posName, laneNote };
  if (build === undefined) return { ...base, state: 'loading' };
  if (!build || !build.header?.n) return { ...base, state: 'no-data' };

  const total = build.header.n;
  const variants = [];
  const add = (kind, label, set, games) => {
    if (!set || set.n < MIN_GAMES) return;
    const existing = variants.find((v) => sameSet(v.set, set));
    if (existing) return existing;
    const tree = buildTree(set, runes);
    if (!tree) return;
    const v = { kind, label, set, tree, page: pageOf(set, tree), wr: set.wr, games: set.n, pickRate: Math.round((set.n / games) * 1000) / 10, lowerBound: lowerBound(set.wr, set.n), build: itemView(build.items?.[kind] || build.items?.pick, items) };
    variants.push(v);
    return v;
  };

  const pick = add('pick', 'Most played', build.runes?.pick, total);
  const win = add('win', 'Highest win rate', build.runes?.win, total);
  if (pick && win && win !== pick && win.lowerBound > pick.wr) variants.reverse();

  // Matchup-Variante
  let matchup = null;
  if (opponent && vs && vs.header?.n >= MIN_MATCHUP_GAMES && vs.runes?.pick?.n >= MIN_GAMES) {
    const set = vs.runes.pick;
    const same = variants.find((v) => sameSet(v.set, set));
    matchup = { opponent, wr: set.wr, games: set.n, total: vs.header.n };
    if (same) same.matchup = matchup;
    else {
      const tree = buildTree(set, runes);
      if (tree) {
        variants.push({
          kind: 'matchup', label: `vs ${opponent.name}`, set, tree, page: pageOf(set, tree), wr: set.wr, games: set.n,
          pickRate: Math.round((set.n / vs.header.n) * 1000) / 10, lowerBound: lowerBound(set.wr, set.n), matchupOnly: true,
          build: itemView(build.items?.pick, items),
        });
      }
    }
  }

  if (!variants.length) return { ...base, state: 'no-data', totalGames: total };
  return {
    ...base,
    state: 'ok',
    totalGames: total,
    championWr: build.header.wr,
    variants: variants.slice(0, 3).map(({ set, lowerBound: lb, ...v }) => v),
    spells: spellView(build.order?.spells?.length ? build.order.spells : build.spells ? [build.spells] : [], spells),
    matchupPending: Boolean(opponent) && vs === undefined,
  };
}

// Pro-Spieler (pros.lol): häufigste Runenseiten der letzten Spiele plus die Spiele selbst.
// Die Stichprobe ist klein (meist 15 Spiele). Gezeigt werden deshalb Anzahlen, keine Winrate-Aussagen.
function proAdvice({ champ, posName, pros, runes, items, spells, champs, laneNote = null }) {
  if (!champ) return { state: 'none' };
  const base = { champ, positionName: posName, laneNote, source: 'pro' };
  if (pros === undefined) return { ...base, state: 'loading' };
  const matches = pros?.matches || [];
  if (!matches.length) return { ...base, state: 'no-data' };

  const pages = new Map();
  for (const m of matches) {
    const key = [m.runes.pri, [...m.runes.sec].sort(), m.runes.mod].join('|');
    const p = pages.get(key) || { set: m.runes, games: 0, wins: 0, players: new Set() };
    p.games++;
    if (m.win) p.wins++;
    p.players.add(m.pro);
    pages.set(key, p);
  }
  const variants = [...pages.values()]
    .sort((a, b) => b.games - a.games)
    .map((p) => ({ p, tree: buildTree(p.set, runes) }))
    .filter((x) => x.tree)
    .slice(0, 3)
    .map(({ p, tree }, i) => ({
      kind: 'pro', label: i === 0 ? 'Most common page' : `Variant ${i + 1}`, tree, page: pageOf(p.set, tree),
      games: p.games, wins: p.wins, players: [...p.players].slice(0, 4), share: Math.round((p.games / matches.length) * 100),
    }));
  if (!variants.length) return { ...base, state: 'no-data' };

  const it = (id) => (items?.[id] ? { id, name: items[id].name, icon: items[id].icon } : null);
  const sp = (id) => (spells?.[id] ? { id, name: spells[id].name, icon: spells[id].icon } : null);
  const keystoneIcon = (id) => runes.perks[id] ? { name: runes.perks[id].name, icon: runes.perks[id].icon } : null;
  const styleOf = (perkId) => runes.styles.find((s) => s.slots.some((slot) => slot.type !== 'kStatMod' && slot.perks.includes(perkId)));
  // häufigste Zauber-Kombination der Pro-Spiele
  const spellCount = new Map();
  for (const m of matches) {
    if (m.spells?.length !== 2) continue;
    const key = [...m.spells].map(Number).sort((a, b) => a - b).join('_');
    spellCount.set(key, (spellCount.get(key) || 0) + 1);
  }
  const proSpells = [...spellCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
    .map(([key, n]) => ({ ids: key.split('_').map(Number), n }))
    .filter((x) => x.ids.every((id) => spells?.[id]))
    .map((x) => ({ ...x, spells: x.ids.map((id) => ({ id, name: spells[id].name, icon: spells[id].icon })), share: Math.round((x.n / matches.length) * 100) }));
  return {
    ...base,
    state: 'ok',
    totalGames: matches.length,
    count: pros.count,
    spells: proSpells,
    variants,
    popularItems: (pros.items || []).map((x) => ({ ...it(x.id), pct: x.pct })).filter((x) => x.id),
    statsCount: pros.statsCount,
    matches: matches.slice(0, 8).map((m) => {
      const sec = styleOf(m.runes.sec[0]);
      return {
        id: m.id, pro: m.pro, team: m.team, league: m.league, region: m.region, win: m.win, k: m.k, d: m.d, a: m.a,
        vs: m.vs && champs?.[m.vs] ? champs[m.vs] : null,
        keystone: keystoneIcon(m.runes.pri[0]), secondary: sec ? { name: sec.name, icon: sec.icon } : null,
        items: m.items.map(it).filter(Boolean), spells: m.spells.map(sp).filter(Boolean),
        at: m.at, patch: m.patch, duration: m.duration,
      };
    }),
  };
}

module.exports = { runeAdvice, proAdvice, itemView, spellView, pageOf, buildTree, lowerBound, sameSet, MIN_GAMES, MIN_MATCHUP_GAMES };
