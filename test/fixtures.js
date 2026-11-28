// Testdaten im Format der echten Quellen (Data Dragon, CommunityDragon, lolalytics).
// Die Zahlen sind für die Tests gewählt, nicht echt. Die App selbst nutzt diese Datei nie.
const { normalizeChampions, normalizeRunes } = require('../src/static-data');

const C = {
  Ahri: 103, Syndra: 134, Orianna: 61, Zed: 238, Yasuo: 157, Lux: 99, Garen: 86, Darius: 122, LeeSin: 64, Vi: 254,
  Jinx: 222, Caitlyn: 51, Thresh: 412, Blitzcrank: 53, Malphite: 54, Katarina: 55, Malzahar: 90, Gragas: 79, Talon: 91, MonkeyKing: 62,
};

const raw = { data: {} };
for (const [id, key] of Object.entries(C)) {
  raw.data[id] = { id, key: String(key), name: id === 'MonkeyKing' ? 'Wukong' : id, tags: ['Mage'], info: { attack: 3, magic: 8, defense: 3, difficulty: 5 }, image: { full: `${id}.png` } };
}
const champs = normalizeChampions(raw, '16.22.1');

// Riots Einstufung (Schadensart, Robustheit 1–3, Kontrolle 1–3)
const T = (damage, durability, control) => ({ damage, durability, control, mobility: 2, roles: [] });
const traits = {
  [C.Ahri]: T('magic', 1, 2), [C.Syndra]: T('magic', 1, 2), [C.Orianna]: T('magic', 1, 2), [C.Malzahar]: T('magic', 1, 3),
  [C.Lux]: T('magic', 1, 3), [C.Katarina]: T('magic', 1, 1), [C.Gragas]: T('magic', 3, 3),
  [C.Zed]: T('physical', 1, 1), [C.Yasuo]: T('physical', 1, 2), [C.Talon]: T('physical', 1, 1),
  [C.Garen]: T('physical', 2, 1), [C.Vi]: T('physical', 2, 2), [C.Jinx]: T('physical', 1, 1),
  [C.Darius]: T('physical', 2, 2), [C.LeeSin]: T('physical', 2, 2),
};

// ---------- Runen (zwei Pfade, aufgebaut wie perks.json und perkstyles.json) ----------
const perk = (id) => ({ id, name: `Rune ${id}`, iconPath: `/lol-game-data/assets/v1/perk-images/Styles/R${id}.png`, shortDesc: `<b>Text</b> ${id}` });
const shardRows = [
  { type: 'kStatMod', slotLabel: 'Angriff', perks: [5008, 5005, 5007] },
  { type: 'kStatMod', slotLabel: 'Flexibel', perks: [5008, 5010, 5001] },
  { type: 'kStatMod', slotLabel: 'Verteidigung', perks: [5011, 5013, 5001] },
];
const style = (id, name, base) => ({
  id, name, iconPath: `/lol-game-data/assets/v1/perk-images/Styles/${name}.png`,
  slots: [
    { type: 'kKeyStone', slotLabel: '', perks: [base + 1, base + 2, base + 3] },
    { type: 'kMixedRegularSplashable', slotLabel: 'A', perks: [base + 11, base + 12, base + 13] },
    { type: 'kMixedRegularSplashable', slotLabel: 'B', perks: [base + 21, base + 22, base + 23] },
    { type: 'kMixedRegularSplashable', slotLabel: 'C', perks: [base + 31, base + 32, base + 33] },
    ...shardRows,
  ],
});
const stylesRaw = { styles: [style(8100, 'Dominanz', 8100), style(8200, 'Zauberei', 8200)] };
const perksRaw = [5001, 5005, 5007, 5008, 5010, 5011, 5013].map(perk);
for (const s of stylesRaw.styles) for (const slot of s.slots.slice(0, 4)) perksRaw.push(...slot.perks.map(perk));
const runes = normalizeRunes(perksRaw, stylesRaw);

const SET_A = { pri: [8101, 8111, 8121, 8131], sec: [8211, 8222], mod: [5005, 5008, 5001] };
const SET_B = { pri: [8202, 8212, 8221, 8233], sec: [8113, 8131], mod: [5008, 5010, 5011] };
const SET_C = { pri: [8103, 8112, 8122, 8132], sec: [8221, 8231], mod: [5007, 5001, 5013] };

module.exports = { C, champs, traits, runes, SET_A, SET_B, SET_C };
