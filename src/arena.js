// Arena: Augments, Prismatic-Items, Kern-Build, Skills und Partner pro Champion.
// Zahlen von op.gg (lol-api-champion.op.gg, global), Namen, Icons und Beschreibungen von CommunityDragon.
// lolalytics hat für Arena keine Schnittstelle (nur auf dem Server gebaute Seiten).
const fs = require('fs');
const path = require('path');
const { assetUrl, itemTip } = require('./static-data');
const { timedFetch, getJson } = require('./net');

const OPGG = 'https://lol-api-champion.op.gg/api/global/champions/arena';
const CDRAGON = 'https://raw.communitydragon.org/latest';
const CHAMP_TTL = 12 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR = 10 * 60 * 1000;
const TOP = 3;
const RARITY = { kSilver: 'silver', kGold: 'gold', kPrismatic: 'prismatic' };
const OPGG_RARITY = { 1: 'silver', 4: 'gold', 8: 'prismatic' }; // Rückfall, falls CommunityDragon ein Augment nicht kennt

const round1 = (x) => Math.round(x * 10) / 10;
const plain = (s) => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const first = (v) => (Array.isArray(v) ? v[0] : v);
const DROP = '\u0000'; // Marke für einen Wert, den wir nicht kennen

// Wert einer Berechnung, wenn sie nur aus benannten Datenwerten besteht (Summe); sonst null
function calcValue(calc, values) {
  const parts = calc?.mFormulaParts;
  if (!Array.isArray(parts) || !parts.length) return null;
  let sum = 0;
  for (const p of parts) {
    if (p?.__type !== 'NamedDataValueCalculationPart') return null; // hängt z. B. von Champion-Stats ab
    const v = first(values[p.mDataValue]);
    if (typeof v !== 'number') return null;
    sum += v;
  }
  return { value: sum, percent: Boolean(calc.mDisplayAsPercent) };
}

// "Gain <healing>@HealShieldAmp*100@% Heal …" -> "Gain 20% Heal …" (erster Wert der Liste).
// Unbekannte Werte fallen samt "%" und einem davorstehenden "by"/"of" weg, statt ein "?" zu zeigen.
function fillDesc(text, values = {}, calcs = {}) {
  const filled = String(text || '').replace(/@([A-Za-z0-9_]+)(?:\*(-?[\d.]+))?@/g, (_, name, mult) => {
    const v = first(values[name]);
    if (typeof v === 'number') return String(round1(v * (mult ? Number(mult) : 1)));
    const c = calcValue(calcs[name], values);
    if (!c) return DROP;
    if (mult) return String(round1(c.value * Number(mult)));
    return c.percent ? `${round1(c.value * 100)}%` : String(round1(c.value));
  }).replace(/%%/g, '%'); // Prozent aus der Berechnung plus Prozent im Text
  const cleaned = plain(filled.replace(/%i:[A-Za-z0-9_]+%/g, '')) // Icon-Platzhalter wie %i:scaleAP%
    .replace(new RegExp(`\\s*(?:\\b(?:by|of)\\s+)?${DROP}%?`, 'g'), '')
    .replace(/\s+([.,;:!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

// Beschreibung eines Augments: desc, sonst tooltip; noch vorhandene {{…}}-Schlüssel -> leer
function augmentDesc(a) {
  for (const t of [a.desc, a.tooltip]) {
    if (!t) continue;
    const s = fillDesc(t, a.dataValues || {}, a.calculations || {});
    if (s && !/\{\{|@/.test(s)) return s;
  }
  return '';
}

// CommunityDragon-Dateien -> { augments: {id: …}, items: {id: …} }
function normalizeArenaStatic({ cherry = [], arena = { augments: [] }, items = [] }) {
  const desc = new Map((arena.augments || []).map((a) => [a.id, augmentDesc(a)]));
  const augments = {};
  for (const a of cherry) {
    if (!RARITY[a.rarity]) continue;
    augments[a.id] = { id: a.id, name: a.nameTRA, icon: assetUrl(a.augmentSmallIconPath || a.augmentLargeIconPath), rarity: RARITY[a.rarity], desc: desc.get(a.id) || '' };
  }
  const out = {};
  for (const it of items) out[it.id] = { id: it.id, name: it.name, icon: assetUrl(it.iconPath), gold: it.priceTotal || null, tip: itemTip({ description: it.description }) };
  return { augments, items: out };
}

const stat = (x, total) => ({ games: x.play, winRate: round1((x.win / x.play) * 100), avgPlace: x.total_place ? Math.round((x.total_place / x.play) * 100) / 100 : null, pickRate: total ? round1((x.play / total) * 100) : null });
const best = (list, min) => list.filter((x) => x.games >= min).sort((a, b) => b.winRate - a.winRate).slice(0, TOP);
const mostPlayed = (list) => [...(list || [])].sort((a, b) => b.play - a.play)[0] || null;

// raw: Antwort von op.gg für einen Champion; teammates: Champion-IDs der eigenen Mitspieler
function arenaView(raw, { augments = {}, items = {}, champs = {}, teammates = [] } = {}) {
  const d = raw?.data;
  const avg = d?.summary?.average_stats;
  if (!d || !avg?.play) return null;
  const total = avg.play;
  const min = Math.max(50, Math.round(total * 0.01)); // Zufallstreffer mit wenigen Spielen fallen raus
  const item = (id) => items[id] || { id, name: `Item ${id}`, icon: null };

  // Augments je Stufe
  const byTier = { silver: [], gold: [], prismatic: [] };
  for (const g of d.augment_group || []) {
    for (const a of g.augments || []) {
      const info = augments[a.id];
      const rarity = info?.rarity || OPGG_RARITY[g.rarity];
      if (!rarity || !info) continue;
      byTier[rarity].push({ ...info, ...stat(a, total) });
    }
  }
  const aug = Object.fromEntries(Object.entries(byTier).map(([k, list]) => [k, best(list, min)]));

  // Skills: häufigste Priorität und die häufigste Reihenfolge dazu
  const mastery = mostPlayed(d.skill_masteries);
  const orderBuild = mostPlayed(mastery?.builds) || mostPlayed(d.skills);
  const order = orderBuild?.order || [];
  const wr = (x) => (x?.play ? round1((x.win / x.play) * 100) : null);

  // Partner
  const partner = (s) => ({ champ: champs[s.champion_id] || null, ...stat(s, total), teammate: teammates.includes(s.champion_id) });
  const all = (d.synergies || []).map(partner).filter((s) => s.champ);
  const core = mostPlayed(d.core_items);
  const boots = mostPlayed(d.boots);

  return {
    summary: {
      games: total, winRate: round1((avg.win / total) * 100), avgPlace: avg.total_place / total,
      firstRate: round1((avg.first_place / total) * 100), pickRate: avg.pick_rate != null ? round1(avg.pick_rate * 100) : null, tier: avg.tier ?? null,
      grade: ARENA_GRADES[avg.tier] || null, rank: avg.rank ?? null, // wie in der Arena-Tierliste
    },
    skills: { priority: mastery?.ids || [], order, priorityWr: wr(mastery), priorityN: mastery?.play || null, orderWr: wr(orderBuild), orderN: orderBuild?.play || null },
    augments: aug,
    prismatic: best((d.prism_items || []).map((x) => ({ ...item(x.ids[0]), ...stat(x, total) })), min),
    core: core ? { items: core.ids.map(item), ...stat(core, total) } : null,
    boots: boots ? { ...item(boots.ids[0]), ...stat(boots, total) } : null,
    synergies: best(all, min),
    partners: all.filter((s) => s.teammate), // eigene Mitspieler, egal wie viele Spiele
    minGames: min,
  };
}

// op.gg-Stufen 0 (OP) bis 5 auf die Noten der Summoner's-Rift-Tierliste
const ARENA_GRADES = ['S+', 'S', 'A', 'B', 'C', 'D'];

// raw: op.gg-Liste aller Champions (Arena); Champions ohne Werte oder unbekannt fallen raus
function arenaTierView(raw, champs = {}) {
  const rows = [];
  for (const x of raw?.data || []) {
    const s = x.average_stats;
    const champ = champs[x.id];
    if (!s?.play || !champ) continue;
    rows.push({
      champ, rank: s.rank ?? null, tier: s.tier ?? null, gradeLabel: ARENA_GRADES[s.tier] || null,
      wr: round1((s.win / s.play) * 100), avgPlace: s.total_place ? Math.round((s.total_place / s.play) * 100) / 100 : null,
      firstRate: s.first_place != null ? round1((s.first_place / s.play) * 100) : null,
      pr: s.pick_rate != null ? round1(s.pick_rate * 100) : null, br: s.ban_rate != null ? round1(s.ban_rate * 100) : null, games: s.play,
    });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));
  return { rows, patch: raw.meta?.version || null };
}

// Eingelockter eigener Champion in der Champ Select (nur abgeschlossene Pick-Aktion, Hover zählt nicht); sonst null
function arenaLockedChampion(session) {
  const me = session?.localPlayerCellId;
  for (const group of session?.actions || []) {
    for (const a of group || []) {
      if (a.type === 'pick' && a.actorCellId === me && a.completed && a.championId) return a.championId;
    }
  }
  return null;
}

// Lädt und speichert op.gg- und CommunityDragon-Daten. get…() liefert sofort: undefined = lädt, null = nicht verfügbar.
class ArenaService {
  constructor({ cacheDir, fetchImpl = timedFetch, onUpdate = null }) {
    this.dir = path.join(cacheDir, 'arena');
    this.fetch = fetchImpl;
    this.onUpdate = onUpdate;
    this.mem = new Map();
    this.pending = new Set();
  }

  file(name) { return path.join(this.dir, `${name}.json`); }

  load(key, file, ttl, fetcher) {
    const now = Date.now();
    const m = this.mem.get(key);
    if (m && now - m.at < (m.value ? ttl : RETRY_AFTER_ERROR)) return m.value;
    if (!m) {
      try {
        const disk = JSON.parse(fs.readFileSync(this.file(file), 'utf8'));
        this.mem.set(key, disk);
        if (now - disk.at < ttl) return disk.value;
      } catch {}
    }
    if (!this.pending.has(key)) {
      this.pending.add(key);
      fetcher()
        .then((value) => {
          const entry = { at: Date.now(), value };
          this.mem.set(key, entry);
          fs.mkdirSync(this.dir, { recursive: true });
          fs.writeFileSync(this.file(file), JSON.stringify(entry));
        })
        .catch(() => { if (!this.mem.get(key)?.value) this.mem.set(key, { at: Date.now(), value: null }); })
        .finally(() => { this.pending.delete(key); this.onUpdate?.(); });
    }
    return this.mem.get(key)?.value ?? undefined; // alte Daten, solange neue laden
  }

  // Namen, Icons, Beschreibungen (pro Patch)
  statics(version) {
    return this.load(`static:${version}`, `static-${version}`, 30 * 24 * 60 * 60 * 1000, async () => {
      const base = `${CDRAGON}/plugins/rcp-be-lol-game-data/global/default/v1`;
      const [cherry, arena, items] = await Promise.all([getJson(`${base}/cherry-augments.json`, this.fetch), getJson(`${CDRAGON}/cdragon/arena/en_us.json`, this.fetch), getJson(`${base}/items.json`, this.fetch)]);
      return normalizeArenaStatic({ cherry, arena, items });
    });
  }

  champion(id) {
    return this.load(`champ:${id}`, `champ-${id}`, CHAMP_TTL, () => getJson(`${OPGG}/${id}`, this.fetch));
  }

  // Alle Champions mit Arena-Werten (Tierliste)
  list() {
    return this.load('list', 'list', CHAMP_TTL, () => getJson(OPGG, this.fetch));
  }
}

module.exports = { arenaView, arenaTierView, arenaLockedChampion, normalizeArenaStatic, fillDesc, ArenaService };
