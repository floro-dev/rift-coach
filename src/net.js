// Netzabrufe mit Zeitlimit: ein hängender Server soll keinen Lade-Platz blockieren (Node gibt sonst erst nach ~5 min auf).
const UA = { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } };

const timedFetch = (url, opts = {}) => fetch(url, { signal: AbortSignal.timeout(15000), ...opts });

async function getJson(url, fetchImpl = timedFetch) {
  const res = await fetchImpl(url, UA);
  if (!res.ok) throw new Error(`HTTP ${res.status} (${new URL(url).host})`);
  return res.json();
}

module.exports = { timedFetch, getJson };
