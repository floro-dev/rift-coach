// Statistik-Daten von lolalytics.com für einen einstellbaren Rang (Standard: Diamond II und höher),
// Ranked Solo/Duo, gewählter Rang und gewählte Region (Standard: alle), jeweils für einen bestimmten Patch.
// Zusätzlich "1trick": nur Spieler, die hauptsächlich diesen einen Champion spielen (One-Tricks).
//
//   list   – Tier-Liste einer Lane: Winrate, Pickrate, Banrate, Spiele, Lane-Anteil je Champion
//   build  – ein Champion auf einer Lane: Kennzahlen, Schadensverteilung, Lane-Verteilung,
//            Runen-Sets und die Matchups gegen alle Champions aller fünf Gegner-Lanes
//   team   – Synergie eines Champions mit allen Champions der vier anderen eigenen Lanes
//   vs     – ein konkretes Matchup: Spiele, Winrate und Runen-Sets nur für dieses Matchup
//
// Die Schnittstelle ist die, die auch die Website selbst benutzt. Sie ist nicht offiziell dokumentiert
// und kann sich ändern. Abrufe sind deshalb sparsam: Cache auf der Festplatte, höchstens zwei
// gleichzeitig, nach einem Fehler fünf Minuten Pause für diese Abfrage.
//
// Zeilenformat der Matchup-/Synergie-Tabellen: [championId, Winrate, Δ1, Δ2, Pickrate, Spiele].
// Δ2 ist der um die allgemeine Stärke beider Champions bereinigte Vorteil in Prozentpunkten.

const { timedFetch } = require('./net');

const HOSTS = { a1: 'https://a1.lolalytics.com/mega/', a3: 'https://a3.lolalytics.com/mega/' };
// Rang-Filter von lolalytics. Reihenfolge = Anzeige in der Auswahl.
const TIERS = [
  { id: 'all', label: 'All ranks' },
  { id: 'gold_plus', label: 'Gold+' },
  { id: 'platinum_plus', label: 'Platinum+' },
  { id: 'emerald_plus', label: 'Emerald+' },
  { id: 'diamond_plus', label: 'Diamond+' },
  { id: 'd2_plus', label: 'Diamond II+' },
  { id: 'master_plus', label: 'Master+' },
  { id: 'grandmaster_plus', label: 'Grandmaster+' },
  { id: 'challenger', label: 'Challenger' },
  { id: 'iron', label: 'Iron' },
  { id: 'bronze', label: 'Bronze' },
  { id: 'silver', label: 'Silver' },
  { id: 'gold', label: 'Gold' },
  { id: 'platinum', label: 'Platinum' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'master', label: 'Master' },
  { id: 'grandmaster', label: 'Grandmaster' },
];
const DEFAULT_TIER = 'd2_plus';
const OTP_TIER = '1trick';
// Regionen, für die lolalytics Statistiken hat ("all" = alle Server zusammen)
const REGIONS = [
  { id: 'all', label: 'World', short: 'World' },
  { id: 'euw', label: 'EU West', short: 'EUW' }, { id: 'eune', label: 'EU Nordic & East', short: 'EUNE' },
  { id: 'na', label: 'North America', short: 'NA' }, { id: 'kr', label: 'Korea', short: 'KR' },
  { id: 'br', label: 'Brazil', short: 'BR' }, { id: 'lan', label: 'Latin America North', short: 'LAN' },
  { id: 'las', label: 'Latin America South', short: 'LAS' }, { id: 'oce', label: 'Oceania', short: 'OCE' },
  { id: 'tr', label: 'Turkey', short: 'TR' }, { id: 'ru', label: 'Russia', short: 'RU' },
  { id: 'jp', label: 'Japan', short: 'JP' }, { id: 'vn', label: 'Vietnam', short: 'VN' },
  { id: 'sg', label: 'Singapore', short: 'SG' }, { id: 'tw', label: 'Taiwan', short: 'TW' },
];
const DEFAULT_REGION = 'all';
const validRegion = (r) => (REGIONS.some((x) => x.id === r) ? r : DEFAULT_REGION);
const regionLabel = (r) => REGIONS.find((x) => x.id === r)?.short || r; // Kürzel (EUW, KR …)

const tierLabel = (id) => (id === OTP_TIER ? 'One-Tricks' : TIERS.find((t) => t.id === id)?.label || id);
const validTier = (id) => (TIERS.some((t) => t.id === id) ? id : DEFAULT_TIER);

const HOUR = 60 * 60 * 1000;
// ttl: danach wird neu geladen. maxAge: älter wird nicht mehr als Empfehlung benutzt.
const POLICY = {
  list: { ttl: 6 * HOUR, maxAge: 7 * 24 * HOUR },
  build: { ttl: 12 * HOUR, maxAge: 7 * 24 * HOUR },
  team: { ttl: 12 * HOUR, maxAge: 7 * 24 * HOUR },
  vs: { ttl: 12 * HOUR, maxAge: 7 * 24 * HOUR },
};
const RETRY_AFTER_ERROR = 5 * 60 * 1000;
const CONCURRENCY = 2;

const LANES = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const toLola = (pos) => (pos === 'utility' ? 'support' : pos);
const fromLola = (lane) => (lane === 'support' ? 'utility' : lane);
const num = (v) => (v == null || v === '' ? null : Number(v));

function convertLaneKeys(obj, mapValue = (v) => v) {
  const out = {};
  for (const [lane, v] of Object.entries(obj || {})) out[fromLola(lane)] = mapValue(v);
  return out;
}

const rows = (list) => (list || []).map((r) => r.map(Number));

function itemBuild(it) {
  if (!it) return null;
  const set = (s) => (s?.set?.length ? { set: s.set.map(Number), wr: num(s.wr), n: num(s.n) || 0 } : null);
  const opts = (list) => (list || []).map((x) => ({ id: Number(x.id), wr: num(x.wr), n: num(x.n) || 0 }));
  return { start: set(it.start), core: set(it.core), item4: opts(it.item4), item5: opts(it.item5), item6: opts(it.item6) };
}

function perkStats(stats) {
  if (!stats) return null;
  const out = {};
  for (const [id, rowsList] of Object.entries(stats)) {
    const r = rowsList?.[0];
    if (r) out[id] = { pr: num(r[0]), wr: num(r[1]), n: num(r[2]) || 0 };
  }
  return out;
}

// Tagesverlauf (letzte ~5 Wochen) je Rang-Gruppe. "wrs" ist die geglättete Winrate.
function graphData(g) {
  if (!g?.dates?.length) return null;
  const pick = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, (v || []).map(Number)]));
  return { dates: g.dates, wr: pick(g.wrs || g.wr), pr: pick(g.pr), n: pick(g.n) };
}

// Kaufreihenfolge: Start, frühe Käufe (bis 10 min), 1./2./3. Item, Schuhe. Zeilen: [id, wr, pr, n, Minute]
function orderData(j) {
  const items = (list, max) => (list || []).slice(0, max).map((r) => ({ id: Number(r[0]), wr: num(r[1]), pr: num(r[2]), n: num(r[3]) || 0, min: r[4] != null ? num(r[4]) : null }));
  const sets = (list, max) => (list || []).slice(0, max).filter((r) => r[0]).map((r) => ({ ids: String(r[0]).split('_').map(Number), wr: num(r[1]), pr: num(r[2]), n: num(r[3]) || 0 }));
  return {
    start: sets(j.startSet, 3),
    early: items(j.earlyItem, 8),
    item1: items(j.item1, 4), item2: items(j.item2, 4), item3: items(j.item3, 4),
    boots: items(j.boots, 3),
    spells: (j.spells || []).slice(0, 3).map((r) => ({ ids: String(r[0]).split('_').map(Number), wr: num(r[1]), pr: num(r[2]), n: num(r[3]) || 0 })),
    skillPriority: (j.skillOrder || []).slice(0, 3).map((r) => ({ id: r[0], wr: num(r[1]), pr: num(r[2]), n: num(r[3]) || 0 })),
  };
}

function runeSet(r) {
  if (!r?.set?.pri?.length) return null;
  return { wr: num(r.wr), n: num(r.n), pri: r.set.pri.map(Number), sec: (r.set.sec || []).map(Number), mod: (r.set.mod || []).map(Number) };
}

// ---------- Rohantwort -> kompaktes Format (nur das wird gespeichert) ----------

const TRANSFORM = {
  list(j) {
    if (!j?.cid) return null;
    const champs = {};
    for (const [id, c] of Object.entries(j.cid)) {
      champs[id] = {
        wr: num(c.wr), pr: num(c.pr), br: num(c.br), games: num(c.games) || 0,
        pctLane: num(c.pctLane) || 0, rank: num(c.rank) || 0, grade: num(c.tier) || 0, defaultLane: fromLola(c.defaultLane),
      };
    }
    return { avgWr: num(j.avgWr), analysed: num(j.analysed) || 0, champs };
  },
  build(j) {
    const h = j?.header;
    if (!h) return null;
    const dmg = h.damage || {};
    const total = (dmg.physical || 0) + (dmg.magic || 0) + (dmg.true || 0);
    return {
      header: {
        wr: num(h.wr), pr: num(h.pr), br: num(h.br), n: num(h.n) || 0,
        lane: fromLola(h.lane), defaultLane: fromLola(h.defaultLane),
        damage: total ? { physical: dmg.physical / total, magic: dmg.magic / total, true: dmg.true / total } : null,
      },
      avgWr: num(j.avgWr),
      lanes: convertLaneKeys(j.nav?.lanes, Number),
      enemy: convertLaneKeys(j.enemy, rows),
      runes: { pick: runeSet(j.summary?.pick?.runes), win: runeSet(j.summary?.win?.runes) },
      items: { pick: itemBuild(j.summary?.pick?.items), win: itemBuild(j.summary?.win?.items) },
      // Für die Champion-Seite: Verlauf, Kaufreihenfolge, Skills, Zauber, Stärke nach Spiellänge
      rank: num(h.rank), rankTotal: num(h.rankTotal), tierGrade: h.tier || null,
      graph: graphData(j.graph),
      order: orderData(j),
      skills: j.summary?.pick?.skillorder ? {
        order: String(j.summary.pick.skillorder.id), orderWr: num(j.summary.pick.skillorder.wr), orderN: num(j.summary.pick.skillorder.n) || 0,
        priority: j.summary.pick.skillpriority?.id || null, priorityWr: num(j.summary.pick.skillpriority?.wr), priorityN: num(j.summary.pick.skillpriority?.n) || 0,
      } : null,
      time: j.sidebar?.time?.time ? { time: j.sidebar.time.time, timeWin: j.sidebar.time.timeWin || {} } : null,
      // [Anteil gesichert, Winrate wenn gesichert, Anteil verloren, Winrate wenn verloren]
      objective: j.sidebar?.objective ? { blood1: j.sidebar.objective.blood1 || null, tower1: j.sidebar.objective.tower1 || null } : null,
      // je Rune: [Pickrate, Winrate, Spiele] (erste Zeile = als Primär-/Schlüsselrune)
      perks: perkStats(j.runes?.stats),
      spells: j.summary?.pick?.sums?.ids ? { ids: j.summary.pick.sums.ids.map(Number), wr: num(j.summary.pick.sums.wr), n: num(j.summary.pick.sums.n) || 0 } : null,
    };
  },
  team(j) {
    if (!j?.team) return null;
    return { team: convertLaneKeys(j.team, rows) };
  },
  vs(j) {
    const h = j?.header;
    if (!h) return null;
    const t = j.sidebar?.time;
    const o = j.sidebar?.objective;
    return {
      header: { n: num(h.n) || 0, wr: num(h.wr), delta2: num(h.delta2) },
      runes: { pick: runeSet(j.summary?.pick?.runes), win: runeSet(j.summary?.win?.runes) },
      // Spiele und Siege nach Spiellänge (1 = 0–15 min … 7 = 40+ min)
      time: t?.time ? { time: t.time, timeWin: t.timeWin || {} } : null,
      // [Anteil gesichert, Winrate wenn gesichert, Anteil verloren, Winrate wenn verloren]
      objective: o ? { blood1: o.blood1 || null, tower1: o.tower1 || null } : null,
    };
  },
};

class Lolalytics {
  // slugOf(championId) -> lolalytics-Name des Champions
  constructor({ cache, slugOf, fetchImpl = timedFetch, now = Date.now, tier = DEFAULT_TIER, region = DEFAULT_REGION }) {
    this.cache = cache;
    this.tier = validTier(tier);
    this.region = validRegion(region);
    this.slugOf = slugOf;
    this.fetch = fetchImpl;
    this.now = now;
    this.queue = [];
    this.pending = new Set();
    this.active = 0;
    this.retryAt = new Map();
    this.lastError = null;     // { at, message }
    this.lastSuccessAt = null;
    this.onUpdate = null;      // wird nach jedem erfolgreichen Abruf aufgerufen
    this.resetTracker();
  }

  setTier(tier) {
    this.tier = validTier(tier);
  }

  setRegion(region) {
    this.region = validRegion(region);
  }

  // Teil des Cache-Schlüssels: Rang, bei einer Region zusätzlich "@region" (Schlüssel für "alle" bleiben gleich)
  scope(tier = this.tier) {
    return this.region === DEFAULT_REGION ? tier : `${tier}@${this.region}`;
  }

  // ---------- Öffentliche Abfragen: liefern sofort, laden im Hintergrund ----------
  // Rückgabe: undefined = noch nicht geladen · { data: null } = geladen, aber keine Daten vorhanden
  //           { data, at, stale } = Daten mit Abrufzeit

  list(patch, pos) {
    return this.peek('list', `lola_${patch}_${this.scope()}_list2_${pos}`, 'a1', { ep: 'list', patch, lane: toLola(pos), tier: this.tier, region: this.region });
  }

  // tier: optional, z. B. OTP_TIER für die One-Trick-Builds
  build(patch, id, pos, tier = this.tier) {
    const c = this.slugOf(id);
    if (!c) return { data: null };
    return this.peek('build', `lola_${patch}_${this.scope(tier)}_build3_${id}_${pos}`, 'a1', { ep: 'build-full', patch, c, lane: toLola(pos), tier, region: this.region });
  }

  team(patch, id, pos) {
    const c = this.slugOf(id);
    if (!c) return { data: null };
    return this.peek('team', `lola_${patch}_${this.scope()}_team_${id}_${pos}`, 'a1', { ep: 'build-team', patch, c, lane: toLola(pos), tier: this.tier, region: this.region });
  }

  vs(patch, id, pos, vsId, vsPos) {
    const c = this.slugOf(id);
    const vs = this.slugOf(vsId);
    if (!c || !vs) return { data: null };
    return this.peek('vs', `lola_${patch}_${this.scope()}_vs2_${id}_${pos}_${vsId}_${vsPos}`, 'a3', {
      ep: 'build-full', patch, c, lane: toLola(pos), vs, vslane: toLola(vsPos), tier: this.tier, region: this.region,
    });
  }

  // ARAM (Queue 450): ohne Lane und immer über alle Ränge – Ranked-Ränge passen nicht zur ARAM-Wertung
  aramScope() {
    return this.region === DEFAULT_REGION ? 'aram' : `aram@${this.region}`;
  }

  aramList(patch) {
    return this.peek('list', `lola_${patch}_${this.aramScope()}_list`, 'a1', { ep: 'list', patch, tier: 'all', region: this.region, queue: 'aram' });
  }

  aramBuild(patch, id) {
    const c = this.slugOf(id);
    if (!c) return { data: null };
    return this.peek('build', `lola_${patch}_${this.aramScope()}_abuild_${id}`, 'a1', { ep: 'build-full', patch, c, tier: 'all', region: this.region, queue: 'aram' });
  }

  // ---------- Buchführung für die Anzeige "Daten von …" ----------

  resetTracker() {
    this.tracker = { oldest: null, newest: null, stale: 0, missing: 0, used: 0 };
  }

  takeTracker() {
    const t = this.tracker;
    this.resetTracker();
    return t;
  }

  status() {
    return { loading: this.pending.size, lastError: this.lastError, lastSuccessAt: this.lastSuccessAt };
  }

  // Erzwingt beim nächsten Zugriff ein Neuladen (Schaltfläche "Aktualisieren").
  forceRefresh() {
    this.forceBefore = this.now();
    this.retryAt.clear();
  }

  // Alte Patches aus dem Cache entfernen.
  prune(keepPatches) {
    return this.cache.prune('lola_', (name) => keepPatches.some((p) => name.startsWith(`lola_${p}_`)));
  }

  // ---------- intern ----------

  peek(kind, key, host, params) {
    const policy = POLICY[kind];
    const entry = this.cache.read(key);
    const now = this.now();
    const age = entry ? now - entry.at : Infinity;
    const forced = entry && this.forceBefore && entry.at < this.forceBefore;
    if (age > policy.ttl || forced) this.enqueue(kind, key, host, params);

    if (!entry || age > policy.maxAge) {
      this.tracker.missing++;
      return undefined;
    }
    const stale = age > policy.ttl;
    const t = this.tracker;
    t.used++;
    if (stale) t.stale++;
    if (entry.data) {
      t.oldest = t.oldest == null ? entry.at : Math.min(t.oldest, entry.at);
      t.newest = t.newest == null ? entry.at : Math.max(t.newest, entry.at);
    }
    return { data: entry.data, at: entry.at, stale };
  }

  enqueue(kind, key, host, params) {
    if (this.pending.has(key)) return;
    if ((this.retryAt.get(key) || 0) > this.now()) return;
    this.pending.add(key);
    this.queue.push({ kind, key, host, params });
    this.pump();
  }

  pump() {
    while (this.active < CONCURRENCY && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      this.run(job).finally(() => {
        this.active--;
        this.pending.delete(job.key);
        this.pump();
      });
    }
  }

  async run({ kind, key, host, params }) {
    const query = new URLSearchParams({ ep: params.ep, v: '1', patch: params.patch });
    for (const k of ['c', 'lane', 'vs', 'vslane']) if (params[k]) query.set(k, params[k]);
    query.set('tier', params.tier || this.tier);
    query.set('queue', params.queue || 'ranked');
    query.set('region', params.region || this.region);
    try {
      const res = await this.fetch(`${HOSTS[host]}?${query}`, { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('unexpected response (not JSON)');
      }
      // {"status":404} heißt: für diese Kombination gibt es keine Daten. Das ist ein gültiges Ergebnis.
      const data = json?.status === 404 ? null : TRANSFORM[kind](json);
      if (data === null && json?.status !== 404) throw new Error('unexpected data format');
      this.cache.write(key, data, this.now());
      this.lastSuccessAt = this.now();
      this.lastError = null;
      this.retryAt.delete(key);
      this.onUpdate?.();
    } catch (err) {
      this.lastError = { at: this.now(), message: `lolalytics: ${err.message}` };
      this.retryAt.set(key, this.now() + RETRY_AFTER_ERROR);
    }
  }
}

module.exports = { Lolalytics, TRANSFORM, POLICY, LANES, TIERS, DEFAULT_TIER, OTP_TIER, tierLabel, validTier, toLola, fromLola, REGIONS, DEFAULT_REGION, validRegion, regionLabel };
