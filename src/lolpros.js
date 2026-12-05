// Profi- und Semi-Profi-Erkennung über lolpros.gg (Schwerpunkt: europäische Server).
// Pro Riot-ID eine Suche; ein Treffer zählt nur, wenn ein Account des Profils GENAU diese Riot-ID
// (Name und Tag) und denselben Server hat. Alte Namen zählen nicht, weil sie neu vergeben sein können.
// Für das Team ein zweiter Abruf des Profils. Alles 24 h zwischengespeichert.

const { timedFetch } = require('./net');

const API = 'https://api.lolpros.gg';
const TTL = 24 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR = 10 * 60 * 1000;
const UA = { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)', Accept: 'application/json' } };
const POSITION = { '10_top': 'Top', '20_jungle': 'Jungle', '30_mid': 'Mid', '40_adc': 'ADC', '50_support': 'Support' };
const TIER = { '00_challenger': 'Challenger', '10_grandmaster': 'Grandmaster', '20_master': 'Master', '30_diamond': 'Diamond' };
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
// "20_master" -> "MASTER" (Schreibweise des Clients)
const tierKey = (t) => String(t || '').replace(/^\d+_/, '').toUpperCase();

// Höchster Rang dieses Accounts über alle Saisons, die lolpros erfasst hat
function accountPeak(account) {
  const cands = [account?.peak, ...(account?.seasons || []).flatMap((s) => [s.peak, s.end])].filter((x) => x && x.tier);
  if (!cands.length) return null;
  const best = cands.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a));
  const year = best.created_at ? new Date(best.created_at).getFullYear() : null;
  return { tier: tierKey(best.tier), division: ROMAN[best.division] || 'I', lp: best.league_points ?? null, when: `all-time${year ? ` · ${year}` : ''} · lolpros` };
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

// Server aus der Client-Region (z. B. "EUW1" -> "EUW")
const serverOf = (region) => String(region || '').toUpperCase().replace(/\d+$/, '');

function matchProfile(results, gameName, tagLine, server) {
  for (const p of Array.isArray(results) ? results : []) {
    for (const a of p.league_player?.accounts || []) {
      if (norm(a.gamename) === norm(gameName) && norm(a.tagline) === norm(tagLine) && (!server || !a.server || a.server === server)) {
        return { profile: p, account: a };
      }
    }
  }
  return null;
}

function currentTeam(profile) {
  const teams = profile?.league_player?.teams || profile?.teams || [];
  const now = Date.now();
  const cur = teams.find((t) => !t.leave_date || Date.parse(t.leave_date) > now);
  if (cur) return { name: cur.name || cur.team?.name || null, tag: cur.tag || cur.team?.tag || null, role: cur.role || null, former: false };
  // kein aktuelles Team: das zuletzt verlassene nennen ("ehemals …")
  const prev = [...(profile?.previous_teams || [])].sort((a, b) => Date.parse(b.leave_date || 0) - Date.parse(a.leave_date || 0))[0];
  return prev ? { name: prev.name || null, tag: prev.tag || null, role: prev.role || null, former: true } : null;
}

class LolPros {
  constructor({ cache, fetchImpl = timedFetch, now = Date.now }) {
    this.cache = cache;
    this.fetch = fetchImpl;
    this.now = now;
    this.pending = new Set();
    this.retryAt = new Map();
    this.onUpdate = null;
    this.lastError = null;
  }

  // undefined = lädt · null = kein Pro · { name, team, position, … }
  get(gameName, tagLine, server) {
    if (!gameName || !tagLine) return null;
    const key = `pro2_${norm(gameName)}_${norm(tagLine)}_${server || ''}`;
    const e = this.cache.read(key);
    if (e && this.now() - e.at < TTL) return e.data;
    this.load(key, gameName, tagLine, server);
    return e ? e.data : undefined;
  }

  async load(key, gameName, tagLine, server) {
    if (this.pending.has(key) || (this.retryAt.get(key) || 0) > this.now()) return;
    this.pending.add(key);
    try {
      const q = encodeURIComponent(`${gameName}#${tagLine}`);
      const res = await this.fetch(`${API}/es/search?query=${q}`, UA);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hit = matchProfile(await res.json(), gameName, tagLine, server);
      let data = null;
      if (hit) {
        const p = hit.profile;
        let team = null;
        try {
          const r2 = await this.fetch(`${API}/es/profiles/${encodeURIComponent(p.slug)}`, UA);
          if (r2.ok) team = currentTeam(await r2.json());
        } catch {}
        const rank = hit.account.rank;
        data = {
          name: p.name,
          slug: p.slug,
          country: p.country || null,
          position: POSITION[p.league_player?.position] || null,
          team,
          rank: rank ? `${TIER[rank.tier] || rank.tier}${rank.league_points != null ? ` ${rank.league_points} LP` : ''}` : null,
          twitch: p.social_media?.twitch || null,
          peak: accountPeak(hit.account),
          url: `https://lolpros.gg/player/${p.slug}`,
        };
      }
      this.cache.write(key, data, this.now());
      this.lastError = null;
      this.onUpdate?.();
    } catch (err) {
      this.lastError = { at: this.now(), message: `lolpros: ${err.message}` };
      this.retryAt.set(key, this.now() + RETRY_AFTER_ERROR);
    } finally {
      this.pending.delete(key);
    }
  }
}

module.exports = { LolPros, matchProfile, currentTeam, serverOf, accountPeak };
