// Pro-Builds von pros.lol: die letzten Solo-Queue-Spiele von Profispielern mit einem Champion,
// mit Runen, Items, Beschwörerzaubern, KDA und Gegner. pros.lol gehört zu lolalytics.
//
// Die Seite liefert ihre Daten im Qwik-Format ("q-data.json"): Werte stehen in einer Liste und
// werden über Basis-36-Verweise zusammengesetzt. resolveQwik baut daraus normale Objekte.
// Die Schnittstelle ist nicht offiziell dokumentiert. Ändert sie sich, zeigt die App eine Meldung.

const { timedFetch } = require('./net');

const TTL = 3 * 60 * 60 * 1000;
const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR = 5 * 60 * 1000;

function resolveQwik(json) {
  const objs = json?._objs;
  if (!Array.isArray(objs) || json._entry == null) throw new Error('not in Qwik format');
  const cache = new Map();
  const res = (ref) => {
    if (typeof ref !== 'string') return ref;
    if (ref === '\u0001') return undefined;
    const raw = ref.startsWith('\u0012') ? ref.slice(1) : ref;
    const idx = parseInt(raw, 36);
    if (Number.isNaN(idx) || idx >= objs.length) return ref;
    if (cache.has(idx)) return cache.get(idx);
    const o = objs[idx];
    if (o === null || typeof o !== 'object') {
      const v = typeof o === 'string' && o.startsWith('\u0012') ? res(o) : o === '\u0001' ? undefined : o;
      cache.set(idx, v);
      return v;
    }
    const out = Array.isArray(o) ? [] : {};
    cache.set(idx, out);
    if (Array.isArray(o)) for (const v of o) out.push(res(v));
    else for (const [k, v] of Object.entries(o)) out[k] = res(v);
    return out;
  };
  return res(json._entry);
}

const toLane = (pos) => (pos === 'utility' ? 'support' : pos);
const fromLane = (lane) => (lane === 'support' ? 'utility' : lane);

function transform(root) {
  const loader = Object.values(root?.loaders || {}).find((l) => l?.data?.matches);
  if (!loader) throw new Error('no pro games found in data');
  const d = loader.data;
  const matches = (d.matches || []).map((m) => ({
    id: Number(m.matchId),
    pro: m.proName,
    team: m.teamTag || '',
    teamName: m.teamName || '',
    league: m.leagueName || '',
    region: m.proRegion || '',
    win: Boolean(Number(m.win)),
    k: Number(m.kills), d: Number(m.deaths), a: Number(m.assists),
    vs: Number(m.vsChampion) || null,
    pos: fromLane(m.lane),
    items: (m.items || []).map(Number).filter((x) => x > 0),
    spells: [m.spell1, m.spell2].map(Number).filter(Boolean),
    runes: {
      pri: [m.keystone, m.rune1, m.rune2, m.rune3].map(Number),
      sec: [m.rune4, m.rune5].map(Number),
      mod: [m.statMod1, m.statMod2, m.statMod3].map(Number),
    },
    duration: Number(m.duration) || null,
    patch: m.version || null,
    at: m.timestamp ? Number(m.timestamp) * 1000 : null,
  }));
  return {
    count: Number(d.count) || matches.length,
    matches,
    // Anteile in den letzten Spielen: [Schlüsselrune, Sekundärpfad, %] und [Item, %]
    keystones: (d.stats?.keystoneSecondary || []).map((x) => ({ keystone: Number(x[0]), secondary: Number(x[1]), pct: Number(x[2]) })),
    items: (d.stats?.items || []).map((x) => ({ id: Number(x[0]), pct: Number(x[1]) })),
    statsCount: Number(d.stats?.statsCount) || null,
  };
}

class Pros {
  constructor({ cache, slugOf, fetchImpl = timedFetch, now = Date.now }) {
    this.cache = cache;
    this.slugOf = slugOf;
    this.fetch = fetchImpl;
    this.now = now;
    this.pending = new Set();
    this.retryAt = new Map();
    this.lastError = null;
    this.onUpdate = null;
  }

  // undefined = lädt · { data: null } = keine Daten · { data, at }
  get(id, pos) {
    const slug = this.slugOf(id);
    if (!slug) return { data: null };
    const key = `pros_${id}_${pos || 'all'}`;
    const entry = this.cache.read(key);
    const age = entry ? this.now() - entry.at : Infinity;
    if (age > TTL) this.load(key, slug, pos);
    if (!entry || age > MAX_AGE) return undefined;
    return { data: entry.data, at: entry.at, stale: age > TTL };
  }

  load(key, slug, pos) {
    if (this.pending.has(key) || (this.retryAt.get(key) || 0) > this.now()) return;
    this.pending.add(key);
    const url = `https://pros.lol/champion/${slug}/probuilds/q-data.json${pos ? `?lane=${toLane(pos)}` : ''}`;
    this.fetch(url, { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } })
      .then(async (res) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        let json;
        try {
          json = JSON.parse(await res.text());
        } catch {
          throw new Error('unexpected response (not JSON)');
        }
        return transform(resolveQwik(json));
      })
      .then((data) => {
        if (data && pos) data.matches = data.matches.filter((m) => !m.pos || m.pos === pos);
        this.cache.write(key, data, this.now());
        this.lastError = null;
        this.onUpdate?.();
      })
      .catch((err) => {
        this.lastError = { at: this.now(), message: `pros.lol: ${err.message}` };
        this.retryAt.set(key, this.now() + RETRY_AFTER_ERROR);
      })
      .finally(() => this.pending.delete(key));
  }

  isLoading() {
    return this.pending.size > 0;
  }
}

module.exports = { Pros, resolveQwik, transform };
