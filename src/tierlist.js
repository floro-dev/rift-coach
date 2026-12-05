// Tier-Liste: Gewinner und Verlierer des Patches (Siegquote-Änderung zum Vorpatch). Reine Logik.

// Noten von lolalytics (1 = S+ … 15 = D-), gleich für Summoner's Rift und ARAM
const GRADES = ['', 'S+', 'S', 'S-', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-'];
const MIN_GAMES = 300; // wie beim Vorpatch: darunter ist die Änderung Zufall

// rows: Zeilen mit numerischem trend (Prozentpunkte); null = kein verlässlicher Vorpatch-Wert
function patchMovers(rows, n = 3) {
  const withTrend = (rows || []).filter((r) => typeof r.trend === 'number' && !(typeof r.games === 'number' && r.games < MIN_GAMES));
  const up = withTrend.filter((r) => r.trend > 0).sort((a, b) => b.trend - a.trend).slice(0, n);
  const down = withTrend.filter((r) => r.trend < 0).sort((a, b) => a.trend - b.trend).slice(0, n);
  return up.length || down.length ? { up, down } : null;
}

module.exports = { patchMovers, GRADES };
