// Deeper Item Thinking – Spieldaten aus CommunityDragon (Riots eigene Spieldateien, jeden Patch aktuell).
//
//   Champion:  game/data/characters/{name}/{name}.bin.json  -> Fähigkeiten mit Werten pro Rang und Formeln
//   Items:     game/items.cdtb.bin.json (16 MB)             -> Werte und Formeln der Item-Effekte
//
// Data Dragon enthält diese Zahlen nicht mehr (dort stehen nur noch Platzhalter wie {{ totaldamage }}).
// Beide Dateien werden auf das Nötige verkleinert und pro Patch auf der Festplatte gemerkt.
const fs = require('fs');
const path = require('path');

const CDRAGON = 'https://raw.communitydragon.org';
const UA = { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } };
const SLOTS = ['Q', 'W', 'E', 'R'];

// Patch "16.23.1" -> CommunityDragon-Ordner "16.23"; "latest" als Rückfall
const cdPatch = (version) => (version ? version.split('.').slice(0, 2).join('.') : 'latest');

// Werte einer Fähigkeit: Name -> Liste pro Rang (Index 0 ist bei Riot ungenutzt, Rang 1 = Index 1)
function dataValues(list) {
  const out = {};
  for (const d of list || []) {
    const name = d.name || d.mName;
    if (name) out[name] = d.values || d.mValues || [];
  }
  return out;
}

// Champion-Datei -> { passive, Q, W, E, R }, jeweils { key, cooldown[], values{}, calcs{} }
function normalizeKit(bin, champName) {
  const root = Object.entries(bin).find(([k]) => /\/CharacterRecords\/Root$/.test(k))?.[1];
  if (!root) throw new Error(`No character record for ${champName}`);
  const prefix = Object.keys(bin).find((k) => /\/CharacterRecords\/Root$/.test(k)).split('/CharacterRecords/')[0];
  const spell = (name) => {
    const s = bin[`${prefix}/Spells/${name}`]?.mSpell;
    if (!s) return null;
    const out = {
      key: name.split('/').pop(),
      cooldown: s.cooldownTime || null,
      values: dataValues(s.DataValues || s.mDataValues),
      calcs: s.mSpellCalculations || {},
    };
    // ältere Fähigkeiten rechnen mit "Effect Amounts" (Liste pro Rang, Formel-Baustein EffectValue)
    const eff = (s.mEffectAmount || []).map((e) => e.value || []);
    if (eff.some((v) => v.length)) out.effects = eff;
    return out;
  };
  const num = (x) => (typeof x === 'number' ? x : x?.baseValue ?? null);
  const kit = {
    champion: champName,
    // Grundwerte für Angriffsschaden und Auto-Attacks (Wachstum pro Level wie bei Riot)
    base: {
      hp: num(root.baseHPModifiable ?? root.baseHP), hpPerLevel: num(root.hpPerLevelModifiable ?? root.hpPerLevel),
      ad: num(root.baseDamageModifiable ?? root.baseDamage), adPerLevel: num(root.damagePerLevelModifiable ?? root.damagePerLevel),
      armor: num(root.baseArmorModifiable ?? root.baseArmor), armorPerLevel: num(root.armorPerLevelModifiable ?? root.armorPerLevel),
      mr: num(root.baseMR), mrPerLevel: num(root.mrPerLevel),
      attackSpeed: num(root.attackSpeedModifiable ?? root.attackSpeed), attackSpeedPerLevel: num(root.attackSpeedPerLevelModifiable ?? root.attackSpeedPerLevel),
      range: num(root.attackRangeModifiable ?? root.attackRange),
    },
  };
  const spellNames = (root.spellNames || []).slice(0, 4);
  spellNames.forEach((name, i) => { kit[SLOTS[i]] = spell(name); });
  // Passiv: bevorzugt der Eintrag mCharacterPassiveSpell, sonst die Fähigkeit, die nicht zu Q/W/E/R gehört
  const charPassive = root.mCharacterPassiveSpell?.startsWith(`${prefix}/Spells/`) ? root.mCharacterPassiveSpell.slice(`${prefix}/Spells/`.length) : null;
  const spellAbilities = new Set(spellNames.map((n) => n.split('/')[0]));
  const passiveAbility = (root.mAbilities || []).find((a) => !spellAbilities.has(a.split('/').pop()));
  if (charPassive && bin[`${prefix}/Spells/${charPassive}`]?.mSpell) kit.passive = spell(charPassive);
  else if (passiveAbility) {
    const pname = passiveAbility.split('/').pop();
    const passiveSpell = Object.keys(bin).find((k) => k.startsWith(`${prefix}/Spells/${pname}/`) && bin[k]?.mSpell);
    if (passiveSpell) kit.passive = spell(passiveSpell.slice(`${prefix}/Spells/`.length));
  }
  // weitere Fähigkeiten mit Formeln (z. B. Akalis Passiv-Ring steht in "AkaliQSpellPassive"); Combo-Skripte wählen sie mit spell: '<Name>'
  const used = new Set([...SLOTS.map((k) => kit[k]?.key), kit.passive?.key].filter(Boolean));
  kit.extra = {};
  for (const k of Object.keys(bin)) {
    if (!k.startsWith(`${prefix}/Spells/`) || !bin[k]?.mSpell) continue;
    const calcs = bin[k].mSpell.mSpellCalculations || {};
    if (!Object.values(calcs).some((c) => !c.tooltipOnly)) continue;
    const name = k.split('/').pop();
    if (!used.has(name)) kit.extra[name] = spell(k.slice(`${prefix}/Spells/`.length));
  }
  return kit;
}

// Abklingzeiten fehlen bei manchen Fähigkeiten in den Spieldaten (z. B. Lux Q, Veigar W): dann aus Data Dragon.
// Data Dragon listet Rang 1–5 (R: 1–3); hier wie bei Riot mit ungenutztem Index 0.
const missingCd = (s) => !s?.cooldown || !s.cooldown.slice(1, 4).some((x) => x > 0);
function fillCooldowns(kit, ddChampion) {
  const spells = ddChampion?.spells || [];
  SLOTS.forEach((slot, i) => {
    if (kit[slot] && missingCd(kit[slot]) && spells[i]?.cooldown?.length) {
      kit[slot] = { ...kit[slot], cooldown: [0, ...spells[i].cooldown], cooldownSource: 'ddragon' };
    }
  });
  return kit;
}

// Item-Datei -> nur die gewünschten Items, mit Werten und Formeln
function normalizeItems(bin, ids) {
  const out = {};
  for (const id of ids) {
    const x = bin[`Items/${id}`];
    if (!x) continue;
    const values = {};
    for (const d of x.mDataValues || []) if (d.mName) values[d.mName] = d.mValue ?? 0;
    out[id] = {
      id,
      stats: {
        ap: x.mFlatMagicDamageMod || 0,
        ad: x.mFlatPhysicalDamageMod || 0,
        lethality: values.LethalityAmount || 0, // steht bei Riot als Datenwert, nicht als Item-Wert
        armorPenPct: x.mPercentArmorPenetrationMod || 0,
        flatPen: x.mFlatMagicPenetrationMod || 0,
        pctPen: x.mPercentMagicPenetrationMod || 0,
        haste: x.mAbilityHasteMod || 0,
        hp: x.mFlatHPPoolMod || 0,
        mana: x.flatMPPoolMod || 0,
      },
      values,
      calcs: x.mItemCalculations || {},
    };
  }
  return out;
}

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, UA);
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url.replace(CDRAGON, 'communitydragon')})`);
  return res.json();
}

// Zwischenspeicher: ein Ordner pro Patch, kleine JSON-Dateien
class GameData {
  constructor({ cacheDir, fetchImpl = fetch }) {
    this.dir = path.join(cacheDir, 'theorycraft');
    this.fetch = fetchImpl;
    this.mem = new Map();
  }

  file(patch, name) {
    return path.join(this.dir, patch, `${name}.json`);
  }

  read(patch, name) {
    const key = `${patch}/${name}`;
    if (this.mem.has(key)) return this.mem.get(key);
    try {
      const d = JSON.parse(fs.readFileSync(this.file(patch, name), 'utf8'));
      this.mem.set(key, d);
      return d;
    } catch {
      return null;
    }
  }

  write(patch, name, data) {
    fs.mkdirSync(path.dirname(this.file(patch, name)), { recursive: true });
    fs.writeFileSync(this.file(patch, name), JSON.stringify(data));
    this.mem.set(`${patch}/${name}`, data);
  }

  // ddId wie in Data Dragon ("Orianna", "MonkeyKing"); CommunityDragon nutzt den Namen in Kleinbuchstaben
  async kit(ddId, version) {
    const patch = cdPatch(version);
    const name = String(ddId).toLowerCase();
    const cached = this.read(patch, `champ2_${name}`); // 2: mit Grundwerten, Effect Amounts und Zusatz-Fähigkeiten
    if (cached) return cached;
    let bin;
    try {
      bin = await getJson(`${CDRAGON}/${patch}/game/data/characters/${name}/${name}.bin.json`, this.fetch);
    } catch {
      bin = await getJson(`${CDRAGON}/latest/game/data/characters/${name}/${name}.bin.json`, this.fetch);
    }
    const kit = { patch, ...normalizeKit(bin, ddId) };
    if (SLOTS.some((k) => kit[k] && missingCd(kit[k])) && version) {
      try {
        const dd = await getJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion/${ddId}.json`, this.fetch);
        fillCooldowns(kit, dd.data?.[ddId]);
      } catch {} // ohne Abklingzeit: die Fähigkeit wird nur einmal pro Kampf gewirkt
    }
    this.write(patch, `champ2_${name}`, kit);
    return kit;
  }

  async items(ids, version) {
    const patch = cdPatch(version);
    const cached = this.read(patch, 'items2') || {};
    const missing = ids.filter((id) => !cached[id]);
    if (!missing.length) return cached;
    let bin;
    try {
      bin = await getJson(`${CDRAGON}/${patch}/game/items.cdtb.bin.json`, this.fetch);
    } catch {
      bin = await getJson(`${CDRAGON}/latest/game/items.cdtb.bin.json`, this.fetch);
    }
    const merged = { ...cached, ...normalizeItems(bin, missing) };
    this.write(patch, 'items2', merged);
    return merged;
  }
}

module.exports = { GameData, normalizeKit, normalizeItems, fillCooldowns, dataValues, cdPatch, SLOTS };
