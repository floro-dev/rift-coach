// Deeper Item Thinking für die Champion-Seite: baut aus Build-Reihenfolge, Runenseite und Skill-Priorität die
// Vergleichsfrage (welche Items, welche Items davor, welches Level, welche Runen) und rechnet sie.
// Rein und ohne Netzwerk; die Spieldaten (kit, itemData) werden übergeben.
const { COMBOS } = require('./combos');
const { compareItems } = require('./compare');
const { explain, matchLine, tipLines } = require('./explain');
const { enemyProfile, teamLabel } = require('./enemies');
const { MODELED } = require('./items');
const { RUNE } = require('./runes');

const LEVELS = [9, 11, 13, 16];
const DEFAULT_LEVEL = [9, 11, 13]; // 1., 2., 3. Item
// Items ohne Schadens-Passiv: zählen korrekt nur mit ihren Werten
const STATS_ONLY = new Set([
  3089, 3135, 3137, 3157, 3165, 3116, 3102, 4629, 4628, 3020, 3003, 3040, 4633, 4644,
  // Assassinen: Effekte ohne Schaden (Tempo, Schild, Spell Shield, nach Kills) zählen nur mit Werten
  3142, 6692, 6694, 6695, 6696, 6697, 3814, 3179, 6333, 3026, 3033, 3158, 3111, 3047, 3006, 3009,
]);

const supported = (champ) => Boolean(champ && COMBOS[champ.ddId || champ.name]);
const comboFor = (champ) => COMBOS[champ.ddId || champ.name] || null;

// Item-Status für die Anzeige: Effekt modelliert, nur Werte nötig, oder Passiv fehlt im Modell
const modelState = (id) => (MODELED.includes(id) ? 'modeled' : STATS_ONLY.has(id) ? 'stats' : 'partial');

// Optionen der Build-Schritte (1.–3. Item), mindestens zwei Kandidaten pro Schritt
function slotsFrom(order) {
  return (order?.steps || []).map((s, index) => ({
    index,
    key: s.key,
    label: s.label,
    options: (s.options || []).map((o) => ({ id: o.id, name: o.name, icon: o.icon, gold: o.gold ?? null, minute: o.min ?? null, pr: o.pr ?? null, model: modelState(o.id) })),
  })).filter((s) => s.options.length >= 2);
}

// Runen aus der Seite des Runen-Panels: Keystone, Scorch als Nebenrune, Anzahl Adaptive-Force-Splitter
function runesFrom(page, runeData) {
  if (!page?.perkIds?.length) return null;
  const ids = page.perkIds;
  const keystone = runeData[ids[0]] ? ids[0] : null;
  return {
    keystone,
    secondary: ids.slice(1, 6).filter((id) => id === RUNE.SCORCH && runeData[id]),
    shards: ids.slice(6).filter((id) => id === RUNE.ADAPTIVE).length,
    data: runeData,
    unmodeledKeystone: keystone ? null : ids[0],
  };
}

// Auswahl prüfen und mit Standardwerten auffüllen
function normalizeSelection(slots, sel = {}) {
  if (!slots.length) return null;
  const slot = slots.find((s) => s.index === sel.slot) || slots[0];
  const ids = slot.options.map((o) => o.id);
  const a = ids.includes(sel.a) ? sel.a : ids[0];
  const b = ids.includes(sel.b) && sel.b !== a ? sel.b : ids.find((x) => x !== a);
  const level = LEVELS.includes(sel.level) ? sel.level : DEFAULT_LEVEL[slot.index] ?? 11;
  return { slot: slot.index, a, b, level };
}

// Welche Spieldaten werden für diese Auswahl gebraucht (Items der Optionen, davor gekaufte Items, Stiefel)
function neededItems(order, slots, selection) {
  const slot = slots.find((s) => s.index === selection.slot);
  const before = slots.filter((s) => s.index < selection.slot).map((s) => s.options[0].id);
  // Stiefel zählen nur, wenn sie meist vor diesem Item fertig sind (Kaufminute aus den Statistiken)
  const boots = order?.boots?.[0];
  const slotMinute = slot.options[0]?.minute;
  const bootsFirst = boots && (boots.min == null || slotMinute == null ? selection.slot > 0 : boots.min <= slotMinute);
  return { base: [...(bootsFirst ? [boots.id] : []), ...before], candidates: slot.options.map((o) => o.id) };
}

// Vergleich für einen Build-Schritt rechnen (gemeinsam für Champion-Seite und Champ Select)
function compareFor({ champ, slot, sel, base, kit, itemData, runes, priority, patch, enemies = null }) {
  const opt = (id) => slot.options.find((o) => o.id === id);
  const combo = comboFor(champ);
  const prio = (priority || '').replace(/[^QWE]/g, '');
  return compareItems({
    kit, combo: prio.length === 3 ? { ...combo, priority: prio } : combo, level: sel.level, champion: { id: champ.id, name: champ.name }, patch,
    baseItems: base.map((id) => itemData[id]).filter(Boolean), runes, enemies,
    a: { item: itemData[sel.a], name: opt(sel.a).name, gold: opt(sel.a).gold, spikeMinute: opt(sel.a).minute },
    b: { item: itemData[sel.b], name: opt(sel.b).name, gold: opt(sel.b).gold, spikeMinute: opt(sel.b).minute },
  });
}

// input: { champ, order, runePage, priority, kit, itemData, runeData, selection, patch }
function deepView({ champ, order, runePage, priority, kit, itemData, runeData = {}, selection = null, patch = null }) {
  if (!supported(champ)) return { state: 'unsupported', supportedChampions: Object.keys(COMBOS) };
  const slots = slotsFrom(order);
  if (!slots.length) return { state: 'no-options' };
  const sel = normalizeSelection(slots, selection || {});
  const need = neededItems(order, slots, sel);
  if (kit === undefined || itemData === undefined) return { state: 'loading', slots, selection: sel, levels: LEVELS };
  if (!kit || !itemData) return { state: 'no-data', slots, selection: sel, levels: LEVELS };
  if (!itemData[sel.a] || !itemData[sel.b]) return { state: 'no-data', slots, selection: sel, levels: LEVELS };
  const slot = slots.find((s) => s.index === sel.slot);
  const opt = (id) => slot.options.find((o) => o.id === id);
  const runes = runesFrom(runePage, runeData);
  const cmp = compareFor({ champ, slot, sel, base: need.base, kit, itemData, runes, priority, patch });
  const ex = explain(cmp);
  const partial = [opt(sel.a), opt(sel.b)].filter((o) => o.model === 'partial');
  if (partial.length) ex.warnings.unshift(`${partial.map((o) => o.name).join(' and ')}: passive not modeled yet, only stats count.`);
  if (runes?.unmodeledKeystone) ex.warnings.push('Your keystone is not modeled yet and is left out.');
  return {
    state: 'ok', slots, selection: sel, levels: LEVELS,
    baseItems: need.base,
    runes: runes ? { keystone: runes.keystone, secondary: runes.secondary, shards: runes.shards } : null,
    result: cmp, explanation: ex,
  };
}

// Alle Items, die die Champ-Select-Ansicht braucht (jeder Build-Schritt mit seinen Items davor)
function matchNeeded(order, slots) {
  const ids = new Set();
  for (const slot of slots) {
    const need = neededItems(order, slots, normalizeSelection(slots, { slot: slot.index }));
    for (const id of [...need.base, ...need.candidates]) ids.add(id);
  }
  return [...ids];
}

// Champ Select / Spielplan: pro Build-Schritt eine Zeile gegen die echten Gegner (meistgebautes Item gegen das zweite).
// enemyChamps: Champions der Gegner aus den statischen Daten (mit Grundwerten); leer = Gegner noch unbekannt
function deepMatch({ champ, order, runePage, priority, kit, itemData, runeData = {}, enemyChamps = [], patch = null }) {
  if (!supported(champ)) return { state: 'unsupported' };
  const slots = slotsFrom(order);
  if (!slots.length) return { state: 'no-options' };
  if (kit === undefined || itemData === undefined) return { state: 'loading' };
  if (!kit || !itemData) return { state: 'no-data' };
  const runes = runesFrom(runePage, runeData);
  const info = (o) => ({ id: o.id, name: o.name, icon: o.icon, gold: o.gold, model: o.model });
  const rows = [];
  let team = null;
  let enemiesKnown = 0;
  for (const slot of slots) {
    const sel = normalizeSelection(slots, { slot: slot.index });
    if (!itemData[sel.a] || !itemData[sel.b]) continue;
    // Gegner haben etwa so viele fertige Items wie du nach diesem Kauf
    const enemies = enemyChamps.map((c) => enemyProfile(c, { level: sel.level, items: slot.index + 1 })).filter(Boolean);
    enemiesKnown = enemies.length;
    team = teamLabel(enemies);
    const cmp = compareFor({ champ, slot, sel, base: neededItems(order, slots, sel).base, kit, itemData, runes, priority, patch, enemies: enemies.length ? enemies : null });
    const ml = matchLine(cmp);
    const ex = ml ? null : explain(cmp);
    const opt = (id) => slot.options.find((o) => o.id === id);
    rows.push({
      slot: slot.index, label: slot.label, level: sel.level,
      a: info(opt(sel.a)), b: info(opt(sel.b)),
      pick: ml ? ml.pick : ex.recommendation,
      text: ml ? ml.text : ex.headline,
      kills: ml ? ml.kills : null,
      tips: tipLines(cmp),
      enemyItems: enemies.length ? slot.index + 1 : null,
    });
  }
  if (!rows.length) return { state: 'no-data' };
  return { state: 'ok', team, enemiesKnown, rows, patch };
}

module.exports = { deepView, deepMatch, matchNeeded, slotsFrom, runesFrom, normalizeSelection, neededItems, supported, LEVELS };
