// Stammdaten, die sich nur mit einem Patch ändern. Alles wird pro Patch-Version zwischengespeichert
// und bei einem neuen Patch automatisch neu geladen.
//
//   Riot Data Dragon     – aktuelle Patch-Version, Champion-Namen und Porträts
//   CommunityDragon      – Runen (Namen, Baumstruktur, Original-Icons) und Riots eigene
//                          Champion-Einstufung (Schadensart, Robustheit, Kontrolle)
const fs = require('fs');
const path = require('path');

const DDRAGON = 'https://ddragon.leagueoflegends.com';
const CDRAGON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global';
const UA = { headers: { 'User-Agent': 'RiftCoach (personal champ select tool)' } };

const patchOf = (version) => version.split('.').slice(0, 2).join('.');

// "/lol-game-data/assets/v1/perk-images/Styles/X.png" -> öffentliche CommunityDragon-Adresse
function assetUrl(gamePath) {
  const rel = String(gamePath || '').replace(/^\/lol-game-data\/assets\//i, '').toLowerCase();
  return rel ? `${CDRAGON}/default/${rel}` : '';
}

const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/@[^@]*@/g, '…').replace(/\s+/g, ' ').trim();

// Riots Beschreibungs-HTML (Items, Runen, Fähigkeiten) -> sicheres, schlichtes HTML für die Tooltips.
// Nur eine feste Liste von Tags bleibt erhalten (als <b>, <br> oder farbige <span>), aller Text wird escaped.
const TIP_TAGS = {
  attention: 'b', passive: 'b', active: 'b', unique: 'b', raritymythic: 'b', raritylegendary: 'b', keywordmajor: 'b', rules: 'i', flavortext: 'i',
  physicaldamage: 't-phys', magicdamage: 't-magic', truedamage: 't-true', healing: 't-heal', shield: 't-heal', speed: 't-speed',
  onhit: 't-key', status: 't-key', keywordstealth: 't-key', scalead: 't-phys', scaleap: 't-magic', scalehealth: 't-heal', scalemana: 't-magic',
  font: 't-key',
};
const escHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function richText(html) {
  let out = '';
  for (const m of String(html || '').matchAll(/<(\/?)([a-zA-Z-]+)[^>]*>|[^<]+|</g)) {
    if (m[2] === undefined) {
      out += escHtml(m[0].replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/@[^@\s]*@/g, '…'));
      continue;
    }
    const tag = m[2].toLowerCase();
    if (tag === 'br' || tag === 'li') { out += '<br>'; continue; }
    const t = TIP_TAGS[tag];
    if (!t) continue;
    if (t === 'b' || t === 'i') out += m[1] ? `</${t}>` : `<${t}>`;
    else out += m[1] ? '</span>' : `<span class="${t}">`;
  }
  return out.replace(/\s*(<br>\s*){3,}/g, '<br><br>').replace(/^(\s*<br>)+|(<br>\s*)+$/g, '').replace(/[ 	]+/g, ' ').trim();
}
function itemTip(it) {
  const html = String(it.description || '');
  const stats = (html.match(/<stats>([\s\S]*?)<\/stats>/i) || [])[1] || '';
  return {
    stats: richText(stats).split('<br>').map((x) => x.trim()).filter(Boolean),
    text: richText(html.replace(/<stats>[\s\S]*?<\/stats>/i, '')),
    plain: it.plaintext || '',
  };
}

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, UA);
  if (!res.ok) throw new Error(`HTTP ${res.status} (${new URL(url).host})`);
  return res.json();
}

function normalizeChampions(raw, version) {
  const champs = {};
  for (const c of Object.values(raw.data)) {
    champs[c.key] = {
      id: Number(c.key),
      ddId: c.id,
      name: c.name,
      title: c.title,
      // lolalytics nutzt den Data-Dragon-Namen in Kleinbuchstaben, einzige Ausnahme ist Wukong
      slug: c.id === 'MonkeyKing' ? 'wukong' : c.id.toLowerCase().replace(/[^a-z0-9]/g, ''),
      tags: c.tags,
      info: c.info,
      range: c.stats?.attackrange ?? null,
      moveSpeed: c.stats?.movespeed ?? null,
      // Grundwerte für Deeper Item Thinking (Zielprofile der Gegner)
      base: c.stats ? { hp: c.stats.hp, hpperlevel: c.stats.hpperlevel, mr: c.stats.spellblock, mrperlevel: c.stats.spellblockperlevel, armor: c.stats.armor, armorperlevel: c.stats.armorperlevel } : null,
      icon: `${DDRAGON}/cdn/${version}/img/champion/${c.image.full}`,
    };
  }
  return champs;
}

function normalizeRunes(perksRaw, stylesRaw) {
  const perks = {};
  for (const p of perksRaw) perks[p.id] = { id: p.id, name: p.name, icon: assetUrl(p.iconPath), desc: stripTags(p.shortDesc), tip: richText(p.longDesc || p.shortDesc) };
  const styles = (stylesRaw.styles || []).map((s) => ({
    id: s.id,
    name: s.name,
    icon: assetUrl(s.iconPath),
    tip: richText(s.tooltip || ''),
    slots: s.slots.map((slot) => ({ type: slot.type, label: slot.slotLabel || '', perks: slot.perks })),
  }));
  return { perks, styles };
}

function normalizeItems(raw, version) {
  const items = {};
  for (const [id, it] of Object.entries(raw.data || {})) {
    items[id] = {
      id: Number(id), name: it.name, icon: `${DDRAGON}/cdn/${version}/img/item/${it.image.full}`, gold: it.gold?.total ?? null,
      from: (it.from || []).map(Number), // Einzelteile, aus denen das Item gebaut wird
      tip: itemTip(it),
    };
  }
  return items;
}

function normalizeSpells(raw, version) {
  const spells = {};
  for (const s of Object.values(raw.data || {})) {
    spells[s.key] = { id: Number(s.key), name: s.name, icon: `${DDRAGON}/cdn/${version}/img/spell/${s.image.full}`, tip: { text: richText(s.description), cd: s.cooldownBurn || null } };
  }
  return spells;
}

// Lädt Patch, Champions und Runen. Ohne Internet: letzter gespeicherter Stand mit offline = true.
async function loadStatic(cacheDir, fetchImpl = fetch) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const newestCached = () => {
    const files = fs.readdirSync(cacheDir).filter((f) => /^static[678]-[\d.]+\.json$/.test(f)); // 6/7 = ältere Versionen ohne (alle) Grundwerte, nur als Notlösung offline
    files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return files.length ? JSON.parse(fs.readFileSync(path.join(cacheDir, files[files.length - 1]), 'utf8')) : null;
  };

  let versions;
  try {
    versions = await getJson(`${DDRAGON}/api/versions.json`, fetchImpl);
  } catch (err) {
    const cached = newestCached();
    if (cached) return { ...cached, offline: true };
    throw new Error(`Could not load patch data (internet?): ${err.message}`);
  }

  const version = versions[0];
  const patches = [...new Set(versions.map(patchOf))];
  const file = path.join(cacheDir, `static8-${version}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}

  const [champRaw, perksRaw, stylesRaw, itemRaw, spellRaw] = await Promise.all([
    getJson(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`, fetchImpl),
    getJson(`${CDRAGON}/default/v1/perks.json`, fetchImpl),
    getJson(`${CDRAGON}/default/v1/perkstyles.json`, fetchImpl),
    getJson(`${DDRAGON}/cdn/${version}/data/en_US/item.json`, fetchImpl),
    getJson(`${DDRAGON}/cdn/${version}/data/en_US/summoner.json`, fetchImpl),
  ]);
  const data = {
    version,
    patch: patches[0],
    prevPatch: patches[1] || null,
    loadedAt: Date.now(),
    champs: normalizeChampions(champRaw, version),
    runes: normalizeRunes(perksRaw, stylesRaw),
    items: normalizeItems(itemRaw, version),
    spells: normalizeSpells(spellRaw, version),
  };
  fs.writeFileSync(file, JSON.stringify(data));
  for (const f of fs.readdirSync(cacheDir)) {
    if (/^static\d?-[\d.]+\.json$/.test(f) && f !== path.basename(file)) fs.unlinkSync(path.join(cacheDir, f));
  }
  return data;
}

// Details eines Champions (Riots Tipps, Fähigkeiten). Eine Datei pro Champion, pro Patch zwischengespeichert.
const detailCache = new Map();
const detailPending = new Set();
function championDetail(cacheDir, version, champ, onLoad, fetchImpl = fetch) {
  if (!champ?.ddId) return null;
  const key = `${version}_${champ.ddId}`;
  if (detailCache.has(key)) return detailCache.get(key);
  const file = path.join(cacheDir, 'champions-en2', `${key}.json`);
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    detailCache.set(key, d);
    return d;
  } catch {}
  if (!detailPending.has(key)) {
    detailPending.add(key);
    getJson(`${DDRAGON}/cdn/${version}/data/en_US/champion/${champ.ddId}.json`, fetchImpl)
      .then((raw) => {
        const c = raw.data[champ.ddId];
        const d = {
          allyTips: (c.allytips || []).map(stripTags),
          enemyTips: (c.enemytips || []).map(stripTags),
          lore: c.blurb || '',
          passive: { name: c.passive.name, icon: `${DDRAGON}/cdn/${version}/img/passive/${c.passive.image.full}`, desc: stripTags(c.passive.description), tip: { text: richText(c.passive.description) } },
          spells: c.spells.map((s, i) => ({
            key: 'QWER'[i], name: s.name, icon: `${DDRAGON}/cdn/${version}/img/spell/${s.image.full}`, desc: stripTags(s.description),
            tip: {
              text: richText(s.description),
              cd: s.cooldownBurn && s.cooldownBurn !== '0' ? s.cooldownBurn : null,
              cost: s.costBurn && s.costBurn !== '0' ? `${s.costBurn} ${/\{\{/.test(s.costType || '') ? c.partype || '' : String(s.costType || '').trim()}`.trim() : null,
              range: s.rangeBurn && !/self|25000/i.test(s.rangeBurn) ? s.rangeBurn : null,
            },
          })),
        };
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(d));
        detailCache.set(key, d);
        onLoad?.();
      })
      .catch(() => detailCache.set(key, false))
      .finally(() => detailPending.delete(key));
  }
  return undefined;
}

// Nur die Versionsnummer prüfen (für die regelmäßige Patch-Kontrolle).
async function latestVersion(fetchImpl = fetch) {
  return (await getJson(`${DDRAGON}/api/versions.json`, fetchImpl))[0];
}

// ---------- Champion-Eigenschaften (Riots Einstufung) ----------

const DAMAGE = { kMagic: 'magic', kPhysical: 'physical', kMixed: 'mixed' };

function normalizeTrait(raw) {
  const p = raw.playstyleInfo || {};
  return {
    damage: DAMAGE[raw.tacticalInfo?.damageType] || null,
    durability: p.durability ?? null,   // 1–3
    control: p.crowdControl ?? null,    // 1–3
    mobility: p.mobility ?? null,
    attackType: raw.tacticalInfo?.attackType || null, // 'melee' | 'ranged'
    roles: raw.roles || [],
  };
}

// Ersatz, solange die Einstufung noch lädt: grob aus den Data-Dragon-Werten abgeleitet.
function fallbackTrait(champ) {
  const { attack = 5, magic = 5, defense = 5 } = champ.info || {};
  return {
    damage: Math.abs(attack - magic) <= 1 ? 'mixed' : magic > attack ? 'magic' : 'physical',
    durability: defense >= 7 ? 3 : defense >= 5 ? 2 : 1,
    control: null,
    mobility: null,
    attackType: champ.range ? (champ.range <= 350 ? 'melee' : 'ranged') : null,
    roles: (champ.tags || []).map((t) => t.toLowerCase()),
    approx: true,
  };
}

// Eine Datei pro Champion, deshalb einmal pro Patch im Hintergrund und danach aus dem Cache.
async function loadTraits(cacheDir, patch, champs, fetchImpl = fetch) {
  const file = path.join(cacheDir, `traits2-${patch}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}

  const ids = Object.keys(champs);
  const traits = {};
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        traits[id] = normalizeTrait(await getJson(`${CDRAGON}/default/v1/champions/${id}.json`, fetchImpl));
      } catch {} // fehlende Einträge nutzen fallbackTrait
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));

  if (Object.keys(traits).length >= ids.length * 0.95) {
    fs.writeFileSync(file, JSON.stringify(traits));
    for (const f of fs.readdirSync(cacheDir)) {
      if (/^traits2?-[\d.]+\.json$/.test(f) && f !== path.basename(file)) fs.unlinkSync(path.join(cacheDir, f));
    }
  }
  return traits;
}

module.exports = { richText, itemTip, championDetail, loadStatic, latestVersion, loadTraits, fallbackTrait, normalizeChampions, normalizeRunes, normalizeItems, normalizeSpells, normalizeTrait, assetUrl, patchOf };
