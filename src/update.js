// Update-Hinweis: vergleicht die neueste GitHub-Version mit der laufenden (reine Logik).

// "v0.18.0" / "0.18.0" -> [0, 18, 0]; alles andere -> null
function parse(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || "").trim());
  return m ? m.slice(1).map(Number) : null;
}

function isNewer(latest, current) {
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

module.exports = { isNewer };
