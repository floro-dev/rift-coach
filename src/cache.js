// Kleiner Festplatten-Cache: ein JSON pro Schlüssel, mit Zeitstempel des Abrufs.
// Der Zeitstempel wird in der Oberfläche angezeigt und entscheidet über "aktuell" oder "veraltet".
const fs = require('fs');
const path = require('path');

class DiskCache {
  constructor(dir) {
    this.dir = dir;
    this.mem = new Map();
    fs.mkdirSync(dir, { recursive: true });
  }

  file(key) {
    return path.join(this.dir, `${key.replace(/[^a-z0-9._-]/gi, '_')}.json`);
  }

  // -> { at, data } oder null
  read(key) {
    if (this.mem.has(key)) return this.mem.get(key);
    let entry = null;
    try {
      entry = JSON.parse(fs.readFileSync(this.file(key), 'utf8'));
      if (typeof entry?.at !== 'number') entry = null;
    } catch {}
    this.mem.set(key, entry);
    return entry;
  }

  write(key, data, at = Date.now()) {
    const entry = { at, data };
    this.mem.set(key, entry);
    try {
      fs.writeFileSync(this.file(key), JSON.stringify(entry));
    } catch {} // Cache ist optional: ohne Schreibrecht läuft die App weiter
    return entry;
  }

  // Löscht alle Dateien, deren Name mit prefix beginnt und für die keep(name) falsch ist.
  prune(prefix, keep) {
    let removed = 0;
    try {
      for (const name of fs.readdirSync(this.dir)) {
        if (!name.startsWith(prefix) || keep(name)) continue;
        fs.unlinkSync(path.join(this.dir, name));
        removed++;
      }
    } catch {}
    for (const key of [...this.mem.keys()]) {
      const name = path.basename(this.file(key));
      if (name.startsWith(prefix) && !keep(name)) this.mem.delete(key);
    }
    return removed;
  }
}

// Ordner der App-Daten. Früher "cache": Unter Windows ist das derselbe Ordner wie Chromiums "Cache"
// (Groß-/Kleinschreibung zählt nicht), Electrons HTTP-Cache lag also mitten in den App-Daten.
// Beim ersten Start mit dem neuen Namen werden die noch gültigen Daten übernommen, Reste alter Versionen
// gelöscht. Chromiums eigene Dateien (Cache_Data …) bleiben unberührt.
const DATA_DIR = 'coach-data';
const KEEP = [/^stats$/, /^pros$/, /^lolpros$/, /^opgg$/, /^champions-en\d*$/, /^static\d*-[\d.]+\.json$/, /^traits\d*-[\d.]+\.json$/];
const OBSOLETE = [/^lolalytics$/, /^champions$/, /^champions\.json$/];
// Cache-Schlüssel alter Formate, die keine Version mehr liest
const OBSOLETE_KEYS = { stats: /^lola_.*_(list|build|build2|vs)_/, lolpros: /^pro_/ };

// Eintrag übernehmen: verschieben, sonst (z. B. gesperrt) kopieren. Vorhandene Dateien im Ziel gewinnen.
function moveInto(from, to) {
  if (!fs.existsSync(to)) {
    try {
      fs.renameSync(from, to);
      return;
    } catch {}
  }
  if (fs.statSync(from).isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) if (!fs.existsSync(path.join(to, f))) fs.copyFileSync(path.join(from, f), path.join(to, f));
  } else if (!fs.existsSync(to)) fs.copyFileSync(from, to);
  fs.rmSync(from, { recursive: true, force: true });
}

function prepareDataDir(userData) {
  const dir = path.join(userData, DATA_DIR);
  const old = path.join(userData, 'cache');
  fs.mkdirSync(dir, { recursive: true });
  // jeder Eintrag einzeln: schlägt einer fehl, wird er beim nächsten Start erneut versucht
  if (fs.existsSync(old)) {
    for (const name of fs.readdirSync(old)) {
      const from = path.join(old, name);
      try {
        if (KEEP.some((re) => re.test(name))) moveInto(from, path.join(dir, name));
        else if (OBSOLETE.some((re) => re.test(name))) fs.rmSync(from, { recursive: true, force: true });
      } catch (err) {
        console.error(`App-Daten übernehmen (${name}):`, err.message);
      }
    }
  }
  for (const [sub, re] of Object.entries(OBSOLETE_KEYS)) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      try {
        if (re.test(f)) fs.unlinkSync(path.join(d, f));
      } catch {}
    }
  }
  return dir;
}

module.exports = { DiskCache, prepareDataDir, DATA_DIR, OBSOLETE_KEYS };
