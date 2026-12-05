// Ränge aller Saisons über die öffentliche Profilseite von op.gg (alle Server).
// Wofür: Der League-Client kennt nur die aktuelle und die letzte Saison und verbirgt bei fremden Spielern
// die Niederlagen. op.gg hat die Saison-Historie (höchster und End-Rang je Saison) und die echte Bilanz.
// Die Seite ist keine offizielle Schnittstelle: Ändert sie sich, liefert das Modul null und die App
// zeigt nur die Daten aus dem Client. Ein Abruf pro Spieler, 24 h zwischengespeichert.

const { timedFetch } = require('./net');

const TTL = 24 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR = 30 * 60 * 1000;
const HEADERS = { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.8' } };

// Server-Kürzel im Client -> op.gg-Pfad
const REGIONS = {
  EUW: 'euw', EUNE: 'eune', NA: 'na', KR: 'kr', BR: 'br', LAN: 'lan', LAS: 'las', OCE: 'oce', TR: 'tr', RU: 'ru',
  JP: 'jp', PH: 'ph', SG: 'sg', TH: 'th', TW: 'tw', VN: 'vn', ME: 'me',
};
const REGION_LIST = Object.keys(REGIONS);
const regionPath = (r) => REGIONS[String(r || '').toUpperCase().replace(/\d+$/, '')] || null;

// Tag sieht wie ein Server aus (KR1, NA1, EUW …): diesen Server zuerst versuchen
function regionFromTag(tag) {
  const t = String(tag || '').toUpperCase().replace(/\d+$/, '');
  return REGIONS[t] ? t : t === 'EU' ? 'EUW' : null;
}

const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Eine Saison-Liste aus dem Seiten-Code: [{ season, high: {tier, division, lp}, end: {…} }]
function parseSeasonList(text) {
  const out = [];
  const V = '("[^"]*"|[^,}]*)'; // Wert mit oder ohne Anführungszeichen ("1,093" enthält ein Komma)
  const info = `\{"tier":"[^"]*","value":"([^"]*)","division":${V},"lp":${V}[^}]*\}`;
  const re = new RegExp(`\{"season":"([^"]*)","rank_entries":\{"high_rank_info":${info}(?:,"rank_info":${info})?`, 'g');
  let m;
  while ((m = re.exec(text))) {
    const entry = (value, division, lp) => {
      const tier = String(value || '').toUpperCase();
      if (!tier || tier === 'UNRANKED') return null;
      return { tier, division: APEX.has(tier) ? 'I' : ROMAN[num(division)] || 'IV', lp: num(lp) };
    };
    out.push({ season: m[1].trim(), high: entry(m[2], m[3], m[4]), end: entry(m[5], m[6], m[7]) });
  }
  return out;
}

// Ganze Seite auswerten: Saison-Historie für Solo/Duo und Flex, aktuelle Bilanz und aktueller Rang
function parsePage(html) {
  const s = String(html || '').replace(/\\"/g, '"');
  const result = { solo: null, flex: null };
  const marker = '"data":[{"season"';
  const starts = [];
  let i = -1;
  while ((i = s.indexOf(marker, i + 1)) >= 0) starts.push(i);
  starts.forEach((start, k) => {
    const before = s.slice(Math.max(0, start - 8000), start);
    const labels = [...before.matchAll(/Ranked (Solo\/Duo|Flex)/g)];
    const label = labels.length ? labels[labels.length - 1][1] : null;
    const queue = label === 'Flex' ? 'flex' : label === 'Solo/Duo' ? 'solo' : k === 0 ? 'solo' : 'flex';
    if (result[queue]) return;
    const end = starts[k + 1] || start + 30000;
    const seasons = parseSeasonList(s.slice(start, end));
    // aktuelle Bilanz und Rang stehen direkt vor der Liste (nicht vor der vorherigen Liste suchen)
    const own = s.slice(Math.max(k ? starts[k - 1] + marker.length : 0, start - 8000), start);
    const wl = [...own.matchAll(/"children":\[(\d+),"W"," ",(\d+),"L"\]/g)].pop();
    const tierText = [...own.matchAll(/"className":"text-sm","children":"([A-Za-z]+(?: [1-4])?)"\}\],\["\$","span",null,\{"className":"text-xs text-gray-500","children":\["([\d,]+)"," LP"\]/g)].pop();
    let current = null;
    if (tierText) {
      const [name, div] = tierText[1].split(' ');
      const tier = name.toUpperCase();
      current = { tier, division: APEX.has(tier) ? 'I' : ROMAN[num(div)] || 'IV', lp: num(tierText[2]) };
    }
    result[queue] = { seasons, wins: wl ? Number(wl[1]) : null, losses: wl ? Number(wl[2]) : null, current };
  });
  return result.solo || result.flex ? result : null;
}

// Höchster Rang über alle Saisons (Solo/Duo)
const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const DIV = { I: 4, II: 3, III: 2, IV: 1 };
const value = (r) => (r && TIER_ORDER.includes(r.tier) ? TIER_ORDER.indexOf(r.tier) * 10000 + (APEX.has(r.tier) ? r.lp || 0 : (DIV[r.division] || 0) * 100 + (r.lp || 0)) : -1);

function allTimePeak(page) {
  const list = page?.solo?.seasons || [];
  let best = null;
  for (const s of list) {
    for (const r of [s.high, s.end]) if (r && value(r) > value(best?.rank)) best = { rank: r, season: s.season };
  }
  if (page?.solo?.current && value(page.solo.current) > value(best?.rank)) best = { rank: page.solo.current, season: 'this season' };
  return best ? { tier: best.rank.tier, division: best.rank.division, lp: best.rank.lp, when: `all-time · ${best.season} · op.gg` } : null;
}

class OpGG {
  constructor({ cache, fetchImpl = timedFetch, now = Date.now }) {
    this.cache = cache;
    this.fetch = fetchImpl;
    this.now = now;
    this.pending = new Set();
    this.retryAt = new Map();
    this.onUpdate = null;
  }

  static url(gameName, tagLine, region) {
    const r = regionPath(region);
    return r ? `https://op.gg/lol/summoners/${r}/${encodeURIComponent(gameName)}-${encodeURIComponent(tagLine)}` : null;
  }

  // undefined = lädt · null = nicht verfügbar · { solo, flex, url }
  get(gameName, tagLine, region) {
    if (!gameName || !tagLine || !regionPath(region)) return null;
    const key = `og1_${String(gameName).toLowerCase().replace(/\s+/g, '')}_${String(tagLine).toLowerCase()}_${regionPath(region)}`;
    const e = this.cache.read(key);
    if (e && this.now() - e.at < TTL) return e.data;
    this.load(key, gameName, tagLine, region);
    return e ? e.data : undefined;
  }

  async load(key, gameName, tagLine, region) {
    if (this.pending.has(key) || (this.retryAt.get(key) || 0) > this.now()) return;
    this.pending.add(key);
    try {
      const url = OpGG.url(gameName, tagLine, region);
      const res = await this.fetch(url, HEADERS);
      if (res.status === 404) {
        this.cache.write(key, null, this.now());
      } else {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const page = parsePage(await res.text());
        this.cache.write(key, page ? { ...page, url } : null, this.now());
      }
      this.onUpdate?.();
    } catch {
      this.retryAt.set(key, this.now() + RETRY_AFTER_ERROR);
    } finally {
      this.pending.delete(key);
    }
  }
}

module.exports = { OpGG, parsePage, parseSeasonList, allTimePeak, regionFromTag, regionPath, REGION_LIST };
