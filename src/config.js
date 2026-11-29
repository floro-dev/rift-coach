// Persistente Einstellungen in %APPDATA%/rift-coach/config.json.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  leaguePath: 'C:\\Riot Games\\League of Legends', // Ordner mit der "lockfile"
  alwaysOnTop: true,
  role: 'auto', // 'auto' = Position aus der Champ Select, sonst top | jungle | middle | bottom | utility
  tier: 'd2_plus',
  region: 'all', // Region der Statistiken (lolalytics), 'all' = alle Server // Rang-Filter für alle Statistiken (siehe TIERS in lolalytics.js)
  runeSource: 'stats', // Runen und Build: 'stats' (gewählter Rang) | 'otp' (One-Tricks) | 'pro' (Pro-Spieler)
  useMastery: true,
  useOpgg: false, // op.gg-Profilseite für Peak, echte Bilanz und weltweite Suche (Website-Auslesen, daher aus) // eigene Champion-Mastery als kleinen, begrenzten Bonus einrechnen
  accent: '#ff5f8f', // Akzentfarbe der Oberfläche (Farbrad in den Einstellungen)
  pool: {}, // eigener Champion-Pool pro Rolle: { middle: [championId, …], … }
  useHistory: true, // eigene Bilanz auf dem Champion (letzte Spiele) als kleinen, begrenzten Teil der Bewertung
  weights: {}, // Faktor je Teil der Pick-Bewertung (counter, synergy, meta, balance, comfort, form), 1 = Standard
  layout: null, // eigene Anordnung der Widgets: { zones: { zoneId: [widgetId, …] }, hidden: [widgetId, …] }
};

let file;
let data;

function load() {
  file = path.join(app.getPath('userData'), 'config.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    data = {};
    for (const k of Object.keys(DEFAULTS)) data[k] = raw[k] ?? DEFAULTS[k];
  } catch {
    data = { ...DEFAULTS };
  }
  return data;
}

function get() {
  return { ...data };
}

function set(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULTS) data[k] = v;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  return get();
}

module.exports = { load, get, set, DEFAULTS };
