// Schreibzugriffe auf den League Client, nur auf ausdrücklichen Klick: Runenseite, Zauber, Item-Set.
const { itemSetFor, mergeItemSets } = require('./itemsets');

async function importRunes(lcu, { champName, page, spells }) {
  if (!lcu.creds) return { ok: false, message: 'League client not connected.' };
  const out = [];
  if (page?.perkIds?.length === 9) {
    const pages = (await lcu.get('/lol-perks/v1/pages').catch(() => null)) || [];
    const editable = pages.filter((p) => p.isDeletable);
    // eigene alte Seite ersetzen, sonst bei vollem Inventar die aktuelle bearbeitbare Seite
    let replace = editable.find((p) => String(p.name || '').startsWith('Rift Coach'));
    if (!replace) {
      const inv = await lcu.get('/lol-perks/v1/inventory').catch(() => null);
      const owned = inv?.ownedPageCount ?? null;
      if (owned != null && editable.length >= owned) replace = editable.find((p) => p.current) || editable[0];
    }
    if (replace) await lcu.request('DELETE', `/lol-perks/v1/pages/${replace.id}`);
    try {
      await lcu.request('POST', '/lol-perks/v1/pages', {
        name: `Rift Coach · ${champName || 'Runes'}`.slice(0, 25),
        primaryStyleId: page.primaryStyleId,
        subStyleId: page.subStyleId,
        selectedPerkIds: page.perkIds,
        current: true,
      });
    } catch (err) {
      // Client lehnt die neue Seite ab: gelöschte eigene Seite zurückschreiben, sonst wäre sie verloren
      if (replace && !String(replace.name || '').startsWith('Rift Coach')) {
        const { name, primaryStyleId, subStyleId, selectedPerkIds, current } = replace;
        await lcu.request('POST', '/lol-perks/v1/pages', { name, primaryStyleId, subStyleId, selectedPerkIds, current }).catch(() => {});
      }
      throw err;
    }
    out.push(replace && !String(replace.name || '').startsWith('Rift Coach') ? `Runes imported (replaced page "${replace.name}")` : 'Runes imported');
  }
  if (spells?.length === 2) {
    const session = await lcu.get('/lol-champ-select/v1/session').catch(() => null);
    const me = session?.myTeam?.find((m) => m.cellId === session.localPlayerCellId);
    if (!me) out.push('spells can only be set in champ select');
    else {
      // Zauber, die schon belegt sind, bleiben auf ihrer Taste (z. B. Flash auf F)
      const want = spells.map(Number);
      let s1 = want.includes(me.spell1Id) ? me.spell1Id : null;
      let s2 = want.includes(me.spell2Id) ? me.spell2Id : null;
      const rest = want.filter((id) => id !== s1 && id !== s2);
      if (s1 == null) s1 = rest.shift();
      if (s2 == null) s2 = rest.shift();
      await lcu.request('PATCH', '/lol-champ-select/v1/session/my-selection', { spell1Id: s1, spell2Id: s2 });
      out.push('spells set');
    }
  }
  return { ok: true, message: out.join(' · ') || 'Nothing to import' };
}

// Item-Set des angezeigten Builds in den Client schreiben (Shop links); altes Rift-Coach-Set wird ersetzt
async function importItemSet(lcu, { champId, champName, posName, build, map }) {
  if (!lcu.creds) return { ok: false, message: 'League client not connected.' };
  const id = Number(champId);
  if (!Number.isInteger(id) || id <= 0 || typeof champName !== 'string') return { ok: false, message: 'No build to import' };
  // Konto frisch lesen: nach einem Kontowechsel nie in die Sets des alten Kontos schreiben
  const me = await lcu.get('/lol-summoner/v1/current-summoner').catch(() => null);
  if (!me?.summonerId) return { ok: false, message: 'Client not ready' };
  const set = itemSetFor({ champId: id, champName, posName: typeof posName === 'string' ? posName : null, build, map: map === 'aram' ? 'aram' : 'sr' });
  if (!set) return { ok: false, message: 'No build to import' };
  const path = `/lol-item-sets/v1/item-sets/${me.summonerId}/sets`;
  // Nur ein echtes "nicht vorhanden" (null) zählt als leer. Bei Zeitüberschreitung oder Fehler abbrechen,
  // sonst würde das Schreiben alle eigenen Sets des Spielers ersetzen.
  let current;
  try {
    current = await lcu.get(path);
  } catch {
    return { ok: false, message: 'Could not read your item sets. Nothing was changed.' };
  }
  const base = current && typeof current === 'object' ? current : { accountId: me.accountId ?? me.summonerId };
  if (current && !Array.isArray(current.itemSets)) return { ok: false, message: 'Could not read your item sets. Nothing was changed.' };
  await lcu.request('PUT', path, { ...base, itemSets: mergeItemSets(base.itemSets || [], set) });
  return { ok: true, message: 'Item set imported', me };
}

module.exports = { importRunes, importItemSet };
