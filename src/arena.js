// Arena: Augments, Prismatic-Items, Kern-Build, Skills und Partner pro Champion.
// Zahlen von op.gg (lol-api-champion.op.gg, global), Namen, Icons und Beschreibungen von CommunityDragon.
// lolalytics hat für Arena keine Schnittstelle (nur auf dem Server gebaute Seiten).
const fs = require('fs');
const path = require('path');
const { assetUrl, itemTip } = require('./static-data');

const OPGG = 'https://lol-api-champion.op.gg/api/global/champions/arena';
const CDRAGON = 'https://raw.communitydragon.org/latest';
const UA = { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } };
const CHAMP_TTL = 12 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR = 10 * 60 * 1000;
const TOP = 3;
const RARITY = { kSilver: 'silver', kGold: 'gold', kPrismatic: 'prismatic' };
const OPGG_RARITY = { 1: 'silver', 4: 'gold', 8: 'prismatic' }; // Rückfall, falls CommunityDragon ein Augment nicht kennt

const round1 = (x) => Math.round(x * 10) / 10;
const plain = (s) => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// "Gain <healing>@HealShieldAmp*100@% Heal …" -> "Gain 20% Heal …" (erster Wert der Liste; unbekannt -> "?")
function fillDesc(text, values = {}) {
  const filled = String(text || '').replace(/@([A-Za-z0-9_]+)(?:\*(-?[\d.]+))?@/g, (_, name, mult) => {
    const v = Array.isArray(values[name]) ? values[name][0] : values[name];
    if (typeof v !== 'number') return '?';
    return String(round1(v * (mult ? Number(mult) : 1)));
  });
  return plain(filled.replace(/%i:[A-Za-z0-9_]+%/g, '')); // Icon-Platzhalter wie %i:scaleAP%
}

// CommunityDragon-Dateien -> { augments: {id: …}, items: {id: …} }
function normalizeArenaStatic({ cherry = [], arena = { augments: [] }, items = [] }) {
  const desc = new Map((arena.augments || []).map((a) => [a.id, fillDesc(a.desc || a.tooltip, a.dataValues)]));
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
  const order = mostPlayed(mastery?.builds)?.order || mostPlayed(d.skills)?.order || [];

  // Partner
  const partner = (s) => ({ champ: champs[s.champion_id] || null, ...stat(s, total), teammate: teammates.includes(s.champion_id) });
  const all = (d.synergies || []).map(partner).filter((s) => s.champ);
  const core = mostPlayed(d.core_items);
  const boots = mostPlayed(d.boots);

  return {
    summary: {
      games: total, winRate: round1((avg.win / total) * 100), avgPlace: avg.total_place / total,
      firstRate: round1((avg.first_place / total) * 100), pickRate: avg.pick_rate != null ? round1(avg.pick_rate * 100) : null, tier: avg.tier ?? null,
    },
    skills: { priority: mastery?.ids || [], order },
    augments: aug,
    prismatic: best((d.prism_items || []).map((x) => ({ ...item(x.ids[0]), ...stat(x, total) })), min),
    core: core ? { items: core.ids.map(item), ...stat(core, total) } : null,
    boots: boots ? { ...item(boots.ids[0]), ...stat(boots, total) } : null,
    synergies: best(all, min),
    partners: all.filter((s) => s.teammate), // eigene Mitspieler, egal wie viele Spiele
    minGames: min,
  };
}

// Lädt und speichert op.gg- und CommunityDragon-Daten. get…() liefert sofort: undefined = lädt, null = nicht verfügbar.
class ArenaService {
  constructor({ cacheDir, fetchImpl = fetch, onUpdate = null }) {
    this.dir = path.join(cacheDir, 'arena');
    this.fetch = fetchImpl;
    this.onUpdate = onUpdate;
    this.mem = new Map();
    this.pending = new Set();
  }

  async json(url) {
    const res = await this.fetch(url, UA);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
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
      const [cherry, arena, items] = await Promise.all([this.json(`${base}/cherry-augments.json`), this.json(`${CDRAGON}/cdragon/arena/en_us.json`), this.json(`${base}/items.json`)]);
      return normalizeArenaStatic({ cherry, arena, items });
    });
  }

  champion(id) {
    return this.load(`champ:${id}`, `champ-${id}`, CHAMP_TTL, () => this.json(`${OPGG}/${id}`));
  }
}

module.exports = { arenaView, normalizeArenaStatic, fillDesc, ArenaService };
