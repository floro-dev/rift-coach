// Lädt Spieldaten für Deeper Item Thinking im Hintergrund und meldet, wenn etwas neu da ist.
// get…() liefert sofort: undefined = lädt noch, null = nicht verfügbar, sonst die Daten.
const { GameData } = require('./gamedata');

class TheoryService {
  constructor({ cacheDir, fetchImpl, onUpdate = null }) {
    this.gd = new GameData({ cacheDir, fetchImpl });
    this.onUpdate = onUpdate;
    this.kits = new Map();     // `${version}/${ddId}` -> kit | null
    this.itemSets = new Map(); // `${version}/${id}` -> Item | null
    this.pending = new Set();
  }

  kit(ddId, version) {
    const key = `${version}/${ddId}`;
    if (this.kits.has(key)) return this.kits.get(key);
    if (!this.pending.has(key)) {
      this.pending.add(key);
      this.gd.kit(ddId, version)
        .then((k) => this.kits.set(key, k))
        .catch(() => this.kits.set(key, null))
        .finally(() => { this.pending.delete(key); this.onUpdate?.(); });
    }
    return undefined;
  }

  items(ids, version) {
    const keys = ids.map((id) => `${version}/${id}`);
    if (keys.every((k) => this.itemSets.has(k))) {
      const out = {};
      ids.forEach((id, i) => { const it = this.itemSets.get(keys[i]); if (it) out[id] = it; });
      return ids.every((id) => out[id]) ? out : Object.keys(out).length ? out : null;
    }
    const pkey = `items/${version}/${[...ids].sort().join(',')}`;
    if (!this.pending.has(pkey)) {
      this.pending.add(pkey);
      this.gd.items(ids, version)
        .then((all) => ids.forEach((id) => this.itemSets.set(`${version}/${id}`, all[id] || null)))
        .catch(() => ids.forEach((id) => this.itemSets.set(`${version}/${id}`, null)))
        .finally(() => { this.pending.delete(pkey); this.onUpdate?.(); });
    }
    return undefined;
  }
}

module.exports = { TheoryService };
