// Prüft Datenschicht, Bewertung und Runen ohne Internet und ohne League.
const assert = require('assert/strict');
const { C, champs, traits, runes, SET_A, SET_B, SET_C } = require('./fixtures');
const { Lolalytics, TRANSFORM, POLICY } = require('../src/lolalytics');
const { advise, assignPositions, teamNeeds, balanceOf, nicheFactor, WEIGHTS } = require('../src/advisor');
const { runeAdvice, proAdvice, itemView, buildTree, lowerBound } = require('../src/runes');
const { resolveQwik, transform: prosTransform } = require('../src/pros');
const { tierLabel, validTier } = require('../src/lolalytics');
const { assetUrl, normalizeTrait, fallbackTrait } = require('../src/static-data');
const { analyzeMatchup, matchupSummary, verdict, phaseStats } = require('../src/matchup');
const { championView, components } = require('../src/champion');
const mock = require('../mock/mock-lcu');

const near = (a, b, eps = 0.051) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

(async () => {
  // ================= Stammdaten =================
  assert.equal(champs[C.MonkeyKing].slug, 'wukong');
  assert.equal(champs[C.LeeSin].slug, 'leesin');
  assert.equal(
    assetUrl('/lol-game-data/assets/v1/perk-images/Styles/7204_Resolve.png'),
    'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/perk-images/styles/7204_resolve.png'
  );
  assert.deepEqual(
    normalizeTrait({ roles: ['mage'], tacticalInfo: { damageType: 'kMagic', attackType: 'ranged' }, playstyleInfo: { durability: 1, crowdControl: 2, mobility: 3 } }),
    { damage: 'magic', durability: 1, control: 2, mobility: 3, attackType: 'ranged', roles: ['mage'] }
  );
  assert.equal(fallbackTrait({ info: { attack: 8, magic: 2, defense: 7 }, tags: ['Tank'] }).damage, 'physical');
  assert.equal(runes.perks[5008].desc, 'Text 5008', 'HTML aus Beschreibungen entfernt');

  // ================= lolalytics: Umwandlung der Antworten =================
  const list = TRANSFORM.list({
    avgWr: 51.4,
    analysed: 8882477,
    cid: {
      103: { rank: 3, tier: 2, lane: 'middle', defaultLane: 'middle', pctLane: 94.84, wr: 52.71, pr: 11.09, br: 3.41, games: 98503 },
      412: { rank: 0, defaultLane: 'support', pctLane: 0.1, wr: 40, pr: 0, br: 1, games: 12 },
    },
  });
  assert.deepEqual(list.champs[103], { wr: 52.71, pr: 11.09, br: 3.41, games: 98503, pctLane: 94.84, rank: 3, grade: 2, defaultLane: 'middle' });
  assert.equal(list.champs[412].grade, 0, 'ohne Einstufung: 0');
  assert.equal(list.champs[412].defaultLane, 'utility', 'support heißt intern utility');
  assert.equal(TRANSFORM.list({ status: 404 }), null);

  const build = TRANSFORM.build({
    header: { wr: 52.71, pr: '11.03', br: 3.41, n: 98503, lane: 'middle', defaultLane: 'middle', damage: { physical: 100, magic: 800, true: 100 } },
    avgWr: 51.4,
    nav: { lanes: { top: 3.6, middle: 94.8, support: 0.8 } },
    enemy: { support: [[412, 50.1, 1, -0.5, 2, 1500]], middle: [[238, 50.63, 1.89, -2.78, 4.4, 4381]] },
    summary: {
      pick: {
        runes: { wr: 52.62, n: 86111, set: SET_A },
        sums: { ids: [4, 14], n: 65000, wr: 53.2 },
        items: { start: { n: 97000, wr: 52.7, set: [1056, 2003, 2003] }, core: { set: [3118, 3020, 4645], wr: 53.6, n: 14700 }, item4: [{ id: 3157, n: 19000, wr: 57.2 }] },
      },
      win: { runes: { wr: 53.31, n: 11002, set: SET_B } },
    },
  });
  assert.equal(build.header.pr, 11.03);
  assert.deepEqual(build.items.pick.core, { set: [3118, 3020, 4645], wr: 53.6, n: 14700 });
  assert.deepEqual(build.items.pick.item4, [{ id: 3157, wr: 57.2, n: 19000 }]);
  assert.equal(build.items.win, null);
  assert.deepEqual(build.spells, { ids: [4, 14], wr: 53.2, n: 65000 });
  near(build.header.damage.magic, 0.8, 0.0001);
  assert.deepEqual(build.enemy.utility, [[412, 50.1, 1, -0.5, 2, 1500]]);
  assert.equal(build.lanes.utility, 0.8);
  assert.deepEqual(build.runes.pick, { wr: 52.62, n: 86111, ...SET_A });
  assert.deepEqual(TRANSFORM.team({ team: { support: [[412, 53, 1, 0.8, 3, 900]] } }).team.utility, [[412, 53, 1, 0.8, 3, 900]]);
  const vsT = TRANSFORM.vs({
    header: { n: 3979, wr: 52.25, delta2: 0.86 },
    summary: { pick: { runes: { wr: 52.06, n: 3513, set: SET_A } } },
    sidebar: { time: { time: { 1: 10, 2: 100 }, timeWin: { 1: 4, 2: 45 } }, objective: { blood1: [51.3, 60, 48.7, 43.8], tower1: [48.1, 71, 51.1, 34.8], dragon1: [1, 2, 3, 4] } },
  });
  assert.equal(vsT.runes.win, null);
  assert.deepEqual(vsT.time, { time: { 1: 10, 2: 100 }, timeWin: { 1: 4, 2: 45 } });
  assert.deepEqual(vsT.objective, { blood1: [51.3, 60, 48.7, 43.8], tower1: [48.1, 71, 51.1, 34.8] });
  assert.equal(TRANSFORM.vs({ header: { n: 5, wr: 50 } }).time, null, 'fehlende Verlaufsdaten bleiben leer');

  // ================= lolalytics: Cache, Fehler, Aktualität =================
  let clock = 1_000_000;
  const store = new Map();
  const cache = { read: (k) => store.get(k) || null, write: (k, data, at) => store.set(k, { at, data }), prune: () => 0 };
  let mode = 'ok';
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (mode === 'down') throw new Error('offline');
    if (mode === '404') return { ok: true, text: async () => '{"status":404}' };
    if (mode === 'html') return { ok: true, text: async () => '<html>Just a moment</html>' };
    return {
      ok: true,
      text: async () => JSON.stringify({ avgWr: 51.4, analysed: 9e6, cid: { 103: { rank: 3, wr: 52.7, pr: 11, br: 3, games: 98000, pctLane: 95, defaultLane: 'middle' } } }),
    };
  };
  const lola = new Lolalytics({ cache, slugOf: (id) => champs[id]?.slug, fetchImpl, now: () => clock });
  const settle = () => new Promise((r) => setTimeout(r, 5));

  assert.equal(lola.list('16.22', 'utility'), undefined, 'erster Zugriff: noch nicht geladen');
  await settle();
  assert.match(calls[0], /ep=list&v=1&patch=16\.22&lane=support&tier=d2_plus&queue=ranked&region=all$/, 'Standard: Diamond II+');
  assert.ok(store.has('lola_16.22_d2_plus_list2_utility'), 'Rang ist Teil des Cache-Schlüssels');
  {
    // Region: eigener Cache-Schlüssel und Parameter, "alle" bleibt unverändert (eigene Instanz)
    const st2 = new Map();
    const calls2 = [];
    const l2 = new Lolalytics({ cache: { read: (k) => st2.get(k) || null, write: (k, data, at) => st2.set(k, { at, data }), prune: () => 0 }, slugOf: (id) => champs[id]?.slug, fetchImpl: async (u) => { calls2.push(u); return fetchImpl(u); }, now: () => clock, region: 'kr' });
    calls.length = 1;
    l2.list('16.22', 'utility');
    await settle();
    assert.match(calls2[0], /tier=d2_plus&queue=ranked&region=kr$/, 'Region wird mitgeschickt');
    assert.ok(st2.has('lola_16.22_d2_plus@kr_list2_utility'), 'Region ist Teil des Cache-Schlüssels');
    l2.setRegion('xx');
    assert.equal(l2.region, 'all', 'unbekannte Region = alle');
    l2.list('16.22', 'utility');
    await settle();
    assert.ok(st2.has('lola_16.22_d2_plus_list2_utility'), 'alle Regionen: Schlüssel ohne Zusatz');
    // ARAM: eigene Queue, ohne Lane, immer alle Ränge
    l2.setRegion('euw');
    calls2.length = 0;
    l2.aramList('16.22');
    l2.aramBuild('16.22', 103);
    await settle();
    assert.match(calls2[0], /^[^?]+\?ep=list&v=1&patch=16\.22&tier=all&queue=aram&region=euw$/, 'ARAM-Liste');
    assert.match(calls2[1], /ep=build-full&v=1&patch=16\.22&c=ahri&tier=all&queue=aram&region=euw$/, 'ARAM-Build ohne Lane');
    assert.ok(st2.has('lola_16.22_aram@euw_list'), 'eigener Cache-Schlüssel');
    // ARAM-Schlüssel dürfen nicht unter die Aufräumregel für alte Formate fallen (sonst bei jedem Start gelöscht)
    const { OBSOLETE_KEYS } = require('../src/cache');
    for (const k of ['lola_16.22_aram_list', 'lola_16.22_aram@euw_list', 'lola_16.22_aram_abuild_103', 'lola_16.22_aram@euw_abuild_103']) assert.ok(!OBSOLETE_KEYS.stats.test(k), k);
    assert.match(calls2[1], /c=ahri/);
    calls.length = 1;
  }
  lola.resetTracker();
  const e1 = lola.list('16.22', 'utility');
  assert.equal(e1.data.champs[103].wr, 52.7);
  assert.equal(e1.stale, false);
  assert.equal(lola.takeTracker().oldest, 1_000_000, 'Zeitstempel des Abrufs');
  lola.list('16.22', 'utility');
  await settle();
  assert.equal(calls.length, 1, 'aus dem Cache, kein zweiter Abruf');

  // Nach Ablauf der Frist: alter Stand wird als "veraltet" markiert und neu geladen.
  clock += POLICY.list.ttl + 1;
  mode = 'down';
  lola.resetTracker();
  assert.equal(lola.list('16.22', 'utility').stale, true);
  await settle();
  assert.equal(calls.length, 2);
  assert.match(lola.status().lastError.message, /offline/);
  assert.equal(lola.takeTracker().stale, 1);
  lola.list('16.22', 'utility');
  await settle();
  assert.equal(calls.length, 2, 'nach einem Fehler 5 Minuten Pause');
  // Zu alt: wird nicht mehr als Empfehlung benutzt.
  clock += POLICY.list.maxAge;
  assert.equal(lola.list('16.22', 'utility'), undefined);
  await settle();

  mode = 'html';
  assert.equal(lola.list('16.22', 'top'), undefined);
  await settle();
  assert.match(lola.status().lastError.message, /not JSON/, 'Sperrseite wird als Fehler erkannt, nicht als Daten');
  mode = '404';
  lola.build('16.22', C.Ahri, 'jungle');
  await settle();
  assert.deepEqual(lola.build('16.22', C.Ahri, 'jungle').data, null, '404 = keine Daten, gültiges Ergebnis');
  assert.match(calls.at(-1), /ep=build-full.*c=ahri&lane=jungle/);
  mode = 'ok';
  // Rang umstellen: neuer Abruf mit neuem Filter, alte Daten bleiben getrennt erhalten
  lola.setTier('master_plus');
  assert.equal(lola.list('16.22', 'utility'), undefined);
  await settle();
  assert.match(calls.at(-1), /tier=master_plus/);
  lola.setTier('kein_rang');
  assert.equal(lola.tier, 'd2_plus', 'unbekannter Rang fällt auf den Standard zurück');
  lola.build('16.22', C.Ahri, 'middle', '1trick');
  await settle();
  assert.match(calls.at(-1), /c=ahri&lane=middle&tier=1trick/, 'One-Trick-Builds unabhängig vom gewählten Rang');
  assert.equal(tierLabel('1trick'), 'One-Tricks');
  assert.equal(tierLabel('emerald_plus'), 'Emerald+');
  assert.equal(validTier('challenger'), 'challenger');
  lola.vs('16.22', C.Ahri, 'middle', C.Zed, 'middle');
  await settle();
  assert.match(calls.at(-1), /^https:\/\/a3\.lolalytics\.com\/mega\/\?ep=build-full.*c=ahri&lane=middle&vs=zed&vslane=middle/);

  // ================= Positionen =================
  assert.deepEqual(
    assignPositions([
      { laneDist: { top: 5, jungle: 90, middle: 3, bottom: 0, utility: 0 } },
      { laneDist: { top: 60, jungle: 30, middle: 8, bottom: 0, utility: 0 } },
      { laneDist: { top: 70, jungle: 20, middle: 8, bottom: 0, utility: 0 } },
    ]),
    ['jungle', 'middle', 'top']
  );
  assert.deepEqual(assignPositions([{ laneDist: { bottom: 90 } }], ['top', 'utility']), ['top'], 'nur freie Positionen');

  // ================= Bewertung =================
  const L = (wr, pr, games, pctLane = 90, rank = 5) => ({ wr, pr, br: 2, games, pctLane, rank, defaultLane: 'middle' });
  const midList = {
    avgWr: 51.4,
    analysed: 9e6,
    champs: {
      [C.Ahri]: L(52.7, 11, 98000), [C.Malzahar]: L(51.9, 3, 30000), [C.Orianna]: L(51.0, 6, 50000), [C.Syndra]: L(53.9, 8, 70000),
      [C.Katarina]: L(54.5, 6, 55000), [C.Gragas]: L(55.4, 0.5, 4400), [C.Zed]: L(51.3, 8, 72000), [C.Talon]: L(52.0, 2, 14000),
      [C.Yasuo]: L(50.4, 7, 60000), [C.Lux]: L(51.5, 2, 9000, 20, 0),
    },
  };
  const lists = {
    middle: midList,
    top: { avgWr: 51.4, champs: { [C.Garen]: { ...L(51.5, 4, 40000), defaultLane: 'top' }, [C.Darius]: { ...L(51.8, 6, 60000), defaultLane: 'top' } } },
    jungle: { avgWr: 51.4, champs: { [C.Vi]: { ...L(52, 5, 50000), defaultLane: 'jungle' }, [C.LeeSin]: { ...L(50.5, 12, 110000), defaultLane: 'jungle' } } },
    bottom: { avgWr: 51.4, champs: { [C.Jinx]: { ...L(52, 9, 90000), defaultLane: 'bottom' } } },
    utility: { avgWr: 51.4, champs: {} },
  };
  // Zeile: [id, Winrate des Seiten-Champions, Δ1, Δ2, Pickrate, Spiele]
  const builds = {
    [`${C.Zed}:middle`]: {
      header: { wr: 51.3, n: 72000, damage: { physical: 0.9, magic: 0.02, true: 0.08 } },
      enemy: {
        middle: [
          [C.Ahri, 51.0, 0, 2.5, 5, 4000], [C.Malzahar, 44.5, 0, -5.0, 2, 2400], [C.Orianna, 49.0, 0, -1.0, 4, 3000],
          [C.Syndra, 50.0, 0, 0.5, 4, 3500], [C.Gragas, 40.0, 0, -8.0, 0.1, 60], [C.Talon, 50, 0, 0, 1, 900],
        ],
      },
    },
    [`${C.Darius}:top`]: {
      header: { wr: 51.8, n: 60000, damage: { physical: 0.8, magic: 0.05, true: 0.15 } },
      enemy: { middle: [[C.Malzahar, 50, 0, -0.6, 1, 1200], [C.Ahri, 50, 0, 0.4, 3, 2600]] },
    },
    [`${C.LeeSin}:jungle`]: {
      header: { wr: 50.5, n: 110000, damage: { physical: 0.85, magic: 0.05, true: 0.1 } },
      enemy: { middle: [[C.Ahri, 50, 0, -0.5, 3, 5000], [C.Orianna, 50, 0, 0.8, 3, 4000]] },
    },
    [`${C.Ahri}:middle`]: {
      header: { wr: 52.7, n: 98000 },
      enemy: {
        middle: [[C.Zed, 48.0, 0, -3, 4, 4000], [C.Yasuo, 54.5, 0, 1, 4, 3900], [C.Katarina, 51.5, 0, 0, 3, 3100]],
        top: [[C.Darius, 52.5, 0, 0, 2, 2000]],
      },
      runes: { pick: { wr: 52.6, n: 86000, ...SET_A }, win: { wr: 53.3, n: 11000, ...SET_B } },
    },
  };
  const teams = {
    [`${C.Vi}:jungle`]: { team: { middle: [[C.Orianna, 55, 0, 2.0, 3, 3000], [C.Malzahar, 52, 0, -0.5, 2, 1500], [C.Ahri, 53, 0, 0.2, 6, 6000]] } },
    [`${C.Garen}:top`]: { team: { middle: [[C.Orianna, 52, 0, 0.3, 2, 1800]] } },
    [`${C.Jinx}:bottom`]: { team: { middle: [[C.Malzahar, 53, 0, 0.9, 2, 2500]] } },
  };
  const data = {
    list: (p) => lists[p],
    prevList: (p) => (p === 'middle' ? { champs: { [C.Ahri]: L(52.2, 10, 90000), [C.Gragas]: L(50, 0.4, 100) } } : null),
    build: (id, p) => builds[`${id}:${p}`] ?? null,
    team: (id, p) => teams[`${id}:${p}`] ?? null,
  };
  const trait = (id) => traits[id] || null;
  const ctx = { champs, data, trait };

  // ---- Pick-Phase: Garen, Vi gewählt, Jinx Hover; Gegner Darius, Lee Sin, Zed; mein Hover Ahri ----
  const pick = advise(mock.session(30), ctx);
  assert.equal(pick.myAction, 'pick');
  assert.equal(pick.position, 'middle');
  assert.equal(pick.positionSource, 'client');
  assert.equal(pick.myChampion.name, 'Ahri', 'aktueller Hover erkannt');
  assert.deepEqual(
    Object.fromEntries(pick.enemies.filter((e) => e.champ).map((e) => [e.champ.name, e.pos])),
    { Darius: 'top', LeeSin: 'jungle', Zed: 'middle' }
  );
  assert.equal(pick.laneOpponent.champ.name, 'Zed');
  assert.equal(pick.laneOpponent.manual, false);
  // selbst gewählter Lane-Gegner: Darius tauscht mit Zed die Position
  const swapped = advise(mock.session(30), { ...ctx, laneOpponentId: C.Darius });
  assert.equal(swapped.laneOpponent.champ.name, 'Darius');
  assert.equal(swapped.laneOpponent.manual, true);
  assert.deepEqual(
    Object.fromEntries(swapped.enemies.filter((e) => e.champ).map((e) => [e.champ.name, e.pos])),
    { Darius: 'middle', LeeSin: 'jungle', Zed: 'top' }
  );
  assert.equal(advise(mock.session(30), { ...ctx, laneOpponentId: 99999 }).laneOpponent.champ.name, 'Zed', 'unbekannte ID: automatisch');
  // eigener Pool: Pool-Champions zuerst auswählbar, auch wenn sie in der Gesamtliste weiter unten stehen
  const pooled = advise(mock.session(30), { ...ctx, pool: { middle: [C.Ahri] } });
  assert.equal(pooled.poolSize, 1);
  assert.deepEqual(pooled.poolPicks.map((p) => p.champ.name), ['Ahri']);
  assert.ok(pooled.poolPicks[0].inPool);
  assert.ok(!pooled.picks.find((p) => p.champ.name === 'Malzahar').inPool);
  assert.deepEqual(pick.needs, ['Magic damage', 'Frontline', 'Crowd control']);
  near(pick.enemyDamage.physical, 0.85, 0.001);

  const by = Object.fromEntries(pick.picks.map((p) => [p.champ.name, p]));
  assert.equal(pick.picks[0].champ.name, 'Malzahar', 'bester Konter gegen die Gegner steht oben');
  // Teilwerte: Counter = Σ −Δ2 · n/(n+K), Synergie = Σ Δ2 · n/(n+K)
  near(by.Malzahar.parts.counter, 5.0 * (2400 / 3000) + 0.6 * (1200 / 1800));
  near(by.Malzahar.parts.synergy, -0.5 * (1500 / 3000) + 0.9 * (2500 / 4000));
  near(by.Malzahar.parts.meta, (51.9 - 51.4) * (30000 / 30600) * WEIGHTS.meta);
  assert.equal(by.Malzahar.parts.balance, 2.3, 'magischer Schaden (+1,5) und Kontrolle (+0,8)');
  for (const p of pick.picks) near(p.score, p.parts.counter + p.parts.synergy + p.parts.meta + p.parts.balance, 0.11);
  assert.equal(by.Malzahar.details.counter.find((x) => x.champ.name === 'Zed').wr, 55.5, 'Winrate aus Sicht des Kandidaten');

  // Meta allein reicht nicht: Syndra hat die höchste Winrate der Kandidaten, aber kein gutes Matchup.
  assert.ok(by.Syndra.stats.wr > by.Malzahar.stats.wr && by.Syndra.score < by.Malzahar.score);
  assert.ok(!by.Katarina, 'gebannte Champions werden nicht vorgeschlagen');
  assert.ok(by.Orianna.score > by.Syndra.score, 'Synergie und Matchup schlagen reine Meta-Stärke');
  near(by.Orianna.parts.synergy, 2.0 * (3000 / 4500) + 0.3 * (1800 / 3300));

  // Wenige Spiele: starker Rohwert zählt kaum, Datenlage wird als gering ausgewiesen.
  near(by.Gragas.parts.counter, 8 * (60 / 660));
  assert.equal(by.Gragas.reliability.level, 1);
  assert.equal(by.Gragas.reliability.missing, 5, 'fehlende Werte werden gezählt, nicht geschätzt');
  near(by.Gragas.parts.meta, (55.4 - 51.4) * (4400 / 5000) * nicheFactor(0.5) * WEIGHTS.meta);
  assert.ok(by.Gragas.parts.meta <= 1.1, 'Nischen-Pick: Winrate zählt nur anteilig (roh wären es 2,4)');
  assert.equal(by.Malzahar.reliability.level, 2, 'zwei von sechs Werten fehlen: mittel');
  assert.equal(by.Ahri.stats.trend, 0.5, 'Trend zum Vorpatch');
  assert.equal(by.Gragas.stats.trend, null, 'kein Trend ohne genug Spiele im Vorpatch');

  // Ausschlüsse: Gewählte, Team-Hover, auf der Lane nicht gewertete Champions.
  assert.ok(!by.Zed && !by.Lux && !by.Garen);
  assert.ok(by.Ahri.current && pick.mine.champ.name === 'Ahri' && pick.mine.rank > 1);
  assert.ok(by.Ahri.parts.counter < 0, 'Ahri ist gegen Zed im Nachteil');

  // Ohne Mastery (Einstellung aus): eigener Verlauf o. Ä. ändert nichts.
  const withPersonal = advise(mock.session(30), { ...ctx, history: { byChamp: { [C.Syndra]: { games: 500, wins: 400 } } } });
  assert.deepEqual(withPersonal.picks, pick.picks);

  // Mit Mastery: kleiner, begrenzter Bonus, nur für Picks, die objektiv passen
  const { comfortBonus, comfortGate, COMFORT_MAX } = require('../src/advisor');
  assert.equal(comfortBonus(15000), 0, 'unter 20k Punkten kein Bonus');
  near(comfortBonus(100000), 0.75, 0.01);
  assert.equal(comfortBonus(5e6), COMFORT_MAX, 'gedeckelt bei +1,5');
  assert.deepEqual([comfortGate(1), comfortGate(0), comfortGate(-1), comfortGate(-2), comfortGate(-5)], [1, 1, 0.5, 0, 0]);

  const masteryPick = advise(mock.session(30), {
    ...ctx,
    mastery: { [C.Syndra]: { level: 7, points: 900000 }, [C.Ahri]: { level: 7, points: 900000 }, [C.Talon]: { level: 7, points: 900000 } },
  });
  const mb = Object.fromEntries(masteryPick.picks.map((p) => [p.champ.name, p]));
  assert.equal(mb.Syndra.parts.comfort, 1.5, 'passender Pick bekommt den vollen Bonus');
  near(mb.Syndra.score, mb.Syndra.objective + 1.5, 0.11);
  assert.ok(mb.Talon.objective < 0, 'Testannahme: Talon passt hier schlecht');
  near(mb.Talon.parts.comfort, 1.5 * comfortGate(mb.Talon.objective), 0.11);
  assert.ok(mb.Talon.parts.comfort < 1.5, 'Pick im Nachteil bekommt nur einen Teil');
  assert.equal(mb.Talon.mastery.capped, true);
  for (const p of masteryPick.picks) assert.ok(p.parts.comfort <= 1.5 && (p.objective > -2 || p.parts.comfort === 0), 'nie mehr als +1,5, ab −2 gar nichts');
  assert.equal(masteryPick.picks[0].champ.name, 'Malzahar', 'Mastery überstimmt keinen klar besseren Pick');
  assert.equal(mb.Malzahar.parts.comfort, 0, 'ohne Mastery kein Bonus, aber auch kein Abzug');

  // Balance-Regeln
  const needs = teamNeeds([traits[C.Garen], traits[C.Vi], traits[C.Jinx]]);
  assert.deepEqual([needs.magic, needs.physical, needs.frontline, needs.control], [true, false, true, true]);
  assert.equal(balanceOf(traits[C.Gragas], needs).value, 3, 'magisch + Frontline + CC, gedeckelt');
  assert.equal(balanceOf(traits[C.Talon], needs).value, -1.2, 'rein physisches Team wird einseitig');
  assert.equal(balanceOf(traits[C.Ahri], teamNeeds([])).value, 0, 'ohne bekanntes Team keine Balance-Wertung');

  // ---- Ban-Phase (mein Hover Syndra, noch keine Gegner) ----
  const ban = advise(mock.session(12), ctx);
  assert.equal(ban.myAction, 'ban');
  assert.ok(ban.picks.every((p) => p.parts.counter === 0), 'ohne Gegner kein Counter-Wert');
  assert.ok(ban.banSuggestions.length > 0 && ban.banSuggestions.every((b) => !['Garen', 'Vi', 'Jinx', 'Syndra'].includes(b.champ.name)));
  assert.equal(ban.banSuggestions[0].champ.name, 'Katarina', 'ohne Matchup-Daten: stark und häufig gespielt');

  // Mit Hover Ahri: echte Matchup-Daten bestimmen den Ban.
  const s2 = mock.session(12);
  s2.myTeam[2].championPickIntent = C.Ahri;
  const ban2 = advise(s2, ctx);
  assert.equal(ban2.banSuggestions[0].champ.name, 'Zed');
  assert.match(ban2.banSuggestions[0].reasons[0], /Ahri wins only 48\.0% against Zed instead of 52\.7%/);
  assert.ok(!ban2.banSuggestions.some((b) => b.champ.name === 'Yasuo'), 'gutes Matchup wird nicht zum Ban');

  // ---- Rolle und Ladezustände ----
  assert.equal(advise(mock.session(30), { ...ctx, role: 'top' }).positionSource, 'manual');
  const noPos = mock.session(2);
  for (const m of noPos.myTeam) {
    m.assignedPosition = '';
    m.championPickIntent = 0;
  }
  assert.equal(advise(noPos, ctx).pickState, 'no-position');
  noPos.myTeam[2].championPickIntent = C.Ahri;
  const guessed = advise(noPos, ctx);
  assert.deepEqual([guessed.position, guessed.positionSource], ['middle', 'champion'], 'Rolle aus dem Champion abgeleitet');
  assert.equal(advise(mock.session(30), { ...ctx, data: { ...data, list: () => undefined } }).pickState, 'loading');
  assert.equal(advise(mock.session(30), { ...ctx, data: { ...data, list: () => null } }).pickState, 'no-data');
  const partial = advise(mock.session(30), { ...ctx, data: { ...data, build: () => undefined, team: () => undefined } });
  assert.ok(partial.loading > 0 && partial.picks.length > 0, 'läuft weiter, während Matchups laden');
  assert.ok(partial.picks.every((p) => p.parts.counter === 0 && p.reliability.level === 1));

  // ================= Runen =================
  const tree = buildTree(SET_A, runes);
  assert.equal(tree.primary.name, 'Dominanz');
  assert.equal(tree.secondary.name, 'Zauberei');
  assert.deepEqual(tree.primary.rows.map((r) => r.find((p) => p.selected).id), SET_A.pri);
  assert.equal(tree.primary.rows[0].length, 3, 'ganze Reihe wie im Client');
  assert.deepEqual(tree.secondary.rows.flat().filter((p) => p.selected).map((p) => p.id), SET_A.sec);
  assert.deepEqual(tree.shards.map((s) => s.perks.find((p) => p.selected).id), SET_A.mod);
  assert.equal(buildTree({ ...SET_A, pri: [8101, 9999, 8121, 8131] }, runes), null, 'unbekannte Rune: keine Empfehlung');
  assert.equal(buildTree({ ...SET_A, mod: [5005, 5008] }, runes), null);

  near(lowerBound(53.3, 11000), 52.07, 0.02);
  const B = (pickSet, winSet, n = 98000) => ({ header: { n, wr: 52.7 }, runes: { pick: pickSet, win: winSet } });
  const ahri = champs[C.Ahri];
  const zed = champs[C.Zed];

  assert.equal(runeAdvice({ champ: null }).state, 'none');
  assert.equal(runeAdvice({ champ: ahri, build: undefined, runes }).state, 'loading');
  assert.equal(runeAdvice({ champ: ahri, build: null, runes }).state, 'no-data');

  const r1 = runeAdvice({ champ: ahri, posName: 'Mid', build: B({ wr: 52.6, n: 86000, ...SET_A }, { wr: 53.3, n: 11000, ...SET_B }), runes });
  assert.deepEqual(r1.variants.map((v) => v.kind), ['pick', 'win'], 'höhere Winrate nicht sicher besser: meistgespielt bleibt vorn');
  assert.equal(r1.variants[0].pickRate, 87.8);
  assert.equal(r1.variants[0].games, 86000);
  const r2 = runeAdvice({ champ: ahri, build: B({ wr: 50.8, n: 60000, ...SET_A }, { wr: 52.1, n: 19000, ...SET_B }), runes });
  assert.deepEqual(r2.variants.map((v) => v.kind), ['win', 'pick'], 'deutlich und sicher besser: rückt nach vorn');
  const r3 = runeAdvice({ champ: ahri, build: B({ wr: 52.6, n: 86000, ...SET_A }, { wr: 61, n: 40, ...SET_B }), runes });
  assert.equal(r3.variants.length, 1, 'Set mit zu wenigen Spielen wird nicht gezeigt');
  assert.equal(runeAdvice({ champ: ahri, build: B({ wr: 52.6, n: 86000, ...SET_A }, { wr: 52.6, n: 86000, ...SET_A }), runes }).variants.length, 1, 'gleiche Sets nur einmal');
  assert.equal(runeAdvice({ champ: ahri, build: B({ wr: 55, n: 30, ...SET_A }, null, 40), runes }).state, 'no-data');
  const broken = { wr: 52, n: 5000, ...SET_A, pri: [8101, 9999, 8121, 8131] };
  assert.equal(runeAdvice({ champ: ahri, build: B(broken, null), runes }).state, 'no-data', 'unvollständige Runen nie anzeigen');

  // Matchup: gleiches Set -> Hinweis; anderes Set -> eigene Variante; zu wenige Spiele -> nichts
  const base = B({ wr: 52.6, n: 86000, ...SET_A }, { wr: 53.3, n: 11000, ...SET_B });
  const m1 = runeAdvice({ champ: ahri, build: base, opponent: zed, vs: { header: { n: 3979 }, runes: { pick: { wr: 52.1, n: 3513, ...SET_A } } }, runes });
  assert.equal(m1.variants.length, 2);
  assert.deepEqual([m1.variants[0].matchup.wr, m1.variants[0].matchup.games], [52.1, 3513]);
  const m2 = runeAdvice({ champ: ahri, build: base, opponent: zed, vs: { header: { n: 3979 }, runes: { pick: { wr: 54, n: 2000, ...SET_C } } }, runes });
  assert.deepEqual(m2.variants.map((v) => v.kind), ['pick', 'win', 'matchup']);
  assert.equal(m2.variants[2].label, 'vs Zed');
  assert.equal(m2.variants[2].pickRate, 50.3);
  const m3 = runeAdvice({ champ: ahri, build: base, opponent: zed, vs: { header: { n: 90 }, runes: { pick: { wr: 60, n: 80, ...SET_C } } }, runes });
  assert.equal(m3.variants.length, 2);
  assert.equal(runeAdvice({ champ: ahri, build: base, opponent: zed, vs: undefined, runes }).matchupPending, true);

  // ================= Matchup-Analyse (Wann und Wieso) =================
  assert.deepEqual(verdict(57.3, 597), { side: 'pos', sure: 'sicher', z: 3.6 });
  assert.equal(verdict(44.2, 199).sure, 'tendenz');
  assert.equal(verdict(51, 300).sure, 'offen', 'kleine Abweichung bei wenigen Spielen ist offen');

  // Spiele und Siege je Spiellänge: 1 = 0–15 … 7 = 40+ min
  const T = (games, wins) => ({ time: Object.fromEntries(games.map((g, i) => [i + 1, g])), timeWin: Object.fromEntries(wins.map((w, i) => [i + 1, w])) });
  const vsData = (wr, n, time, blood, tower) => ({ header: { wr, n, delta2: 0 }, time, objective: { blood1: blood, tower1: tower } });
  const ph = phaseStats({ time: T([20, 180, 260, 560, 410, 170, 70], [9, 79, 142, 293, 223, 83, 31]) }).phases;
  assert.deepEqual(ph.map((p) => [p.key, p.n]), [['early', 200], ['mid', 820], ['late', 650]]);
  near(ph[0].wr, 44, 0.001);

  const viktor = { ...champs[C.Ahri], id: 112, name: 'Viktor', range: 525 };
  const zedM = { ...champs[C.Zed], range: 125 };
  const tRanged = { damage: 'magic', durability: 1, control: 2, mobility: 1, attackType: 'ranged', roles: ['mage'] };
  const tAssassin = { damage: 'physical', durability: 1, control: 1, mobility: 3, attackType: 'melee', roles: ['assassin'] };

  // Fall 1: Fernkämpfer gewinnt früh klar -> Reichweite als Grund, aggressiver Plan
  const early = analyzeMatchup({
    me: viktor, opp: zedM, pos: 'middle', meTrait: tRanged, oppTrait: tAssassin,
    vs: vsData(54, 3000, T([40, 360, 500, 900, 700, 350, 150], [25, 220, 280, 470, 360, 180, 75]), [55, 60, 45, 44], [56, 72, 44, 33]),
  });
  assert.equal(early.state, 'ok');
  assert.equal(early.early, 'pos');
  assert.ok(early.reasons.some((r) => r.key === 'range' && r.side === 'pos' && r.text.includes('525')), 'Reichweite erklärt den frühen Vorteil');
  assert.ok(early.plan[0].tips[0].includes('aggressively'));
  assert.match(early.headline, /Viktor has the edge in this matchup, especially early/);

  // Fall 2: Fernkämpfer verliert früh gegen mobilen Assassinen, gewinnt spät -> ehrlich andersherum
  const flip = analyzeMatchup({
    me: viktor, opp: zedM, pos: 'middle', meTrait: tRanged, oppTrait: tAssassin,
    vs: vsData(51, 3000, T([40, 360, 500, 900, 700, 350, 150], [12, 140, 250, 470, 400, 210, 90]), [46, 55, 54, 47], [44, 70, 56, 33]),
  });
  assert.equal(flip.early, 'neg');
  assert.ok(flip.reasons.some((r) => r.key === 'mobility' && r.side === 'neg'), 'Mobilität des Gegners statt Reichweite');
  assert.ok(!flip.reasons.some((r) => r.key === 'range' && r.side === 'pos'), 'kein Reichweiten-Vorteil behaupten, den die Daten nicht zeigen');
  assert.equal(flip.scaling, 'up');
  assert.match(flip.headline, /Zed wins the early game, Viktor the late game/);
  assert.ok(flip.plan[0].tips[0].startsWith('Farm safely'));
  assert.equal(flip.plan[2].side, 'pos');

  // Jungle mit Gank-Bewertung: die allgemeinen "Gank targets / Cover"-Sätze entfallen
  const jgOverview = [{ pos: 'top', early: 'pos', ally: { name: 'Garen' } }, { pos: 'middle', early: 'neg', ally: { name: 'Ahri' } }];
  const jgVs = vsData(54, 3000, T([40, 360, 500, 900, 700, 350, 150], [25, 220, 280, 470, 360, 180, 75]), [55, 60, 45, 44], [56, 72, 44, 33]);
  const jgOld = analyzeMatchup({ me: viktor, opp: zedM, pos: 'jungle', laneOverview: jgOverview, vs: jgVs });
  assert.ok(jgOld.plan[0].tips.some((t) => t.startsWith('Gank targets:')), 'ohne Bewertung wie bisher');
  const jgNew = analyzeMatchup({ me: viktor, opp: zedM, pos: 'jungle', laneOverview: jgOverview, vs: jgVs, ganks: true });
  assert.ok(!jgNew.plan[0].tips.some((t) => /^Gank targets:|^Cover:/.test(t)));

  // Fall 3: zu wenige Spiele -> keine Aussage
  assert.equal(analyzeMatchup({ me: viktor, opp: zedM, pos: 'middle', vs: vsData(60, 80, T([5], [3]), null, null) }).state, 'no-data');
  assert.equal(analyzeMatchup({ me: viktor, opp: zedM, pos: 'middle', vs: undefined }).state, 'loading');
  assert.equal(matchupSummary(vsData(52, 3000, T([40, 360, 500, 900, 700, 350, 150], [25, 220, 280, 470, 360, 180, 75]), [55, 60, 45, 44], [56, 72, 44, 33])).early, 'pos');

  // Fall 4: ausgeglichen und unsicher -> "offen", keine erfundene Richtung
  const even = analyzeMatchup({ me: viktor, opp: zedM, pos: 'middle', meTrait: tRanged, oppTrait: tAssassin,
    vs: vsData(50.4, 900, T([10, 90, 150, 250, 200, 140, 60], [5, 44, 76, 126, 100, 71, 30]), [50.5, 58, 49.5, 44], [50, 70, 50, 32]) });
  assert.equal(even.early, 'even');
  assert.equal(even.overall.sure, 'offen');
  assert.match(even.headline, /Even matchup/);

  // ================= Builds und Pro-Spieler =================
  const itemsData = { 1056: { name: 'Dorans Ring', icon: 'i/1056' }, 2003: { name: 'Trank', icon: 'i/2003' }, 3118: { name: 'Bösartigkeit', icon: 'i/3118' }, 3020: { name: 'Schuhe', icon: 'i/3020' }, 4645: { name: 'Schattenflamme', icon: 'i/4645' }, 3157: { name: 'Zhonyas', icon: 'i/3157' } };
  const iv = itemView({ start: { set: [1056, 2003, 2003], wr: 52.7, n: 97000 }, core: { set: [3118, 3020, 4645], wr: 53.6, n: 14700 }, item4: [{ id: 3157, wr: 57.2, n: 19000 }, { id: 9999, wr: 60, n: 500 }], item5: [{ id: 3157, wr: 70, n: 10 }] }, itemsData);
  assert.deepEqual(iv.core.items.map((x) => x.name), ['Bösartigkeit', 'Schuhe', 'Schattenflamme']);
  assert.equal(iv.options.length, 1, 'unbekannte Items und Optionen mit unter 30 Spielen fallen weg');
  assert.equal(iv.options[0].items.length, 1);
  assert.equal(itemView({ core: { set: [3118], wr: 60, n: 20 } }, itemsData), null, 'Build aus zu wenigen Spielen wird nicht gezeigt');
  const rb = runeAdvice({ champ: champs[C.Ahri], build: { header: { n: 98000, wr: 52.7 }, runes: { pick: { wr: 52.6, n: 86000, ...SET_A } }, items: { pick: { core: { set: [3118, 3020, 4645], wr: 53.6, n: 14700 } } } }, runes, items: itemsData });
  assert.equal(rb.variants[0].build.core.items.length, 3, 'Runen-Variante bringt ihren Item-Build mit');

  // pros.lol: Qwik-Format auflösen
  const qwik = { _entry: '0', _objs: [{ loaders: '1' }, { abc: '2' }, { data: '3' }, { matches: '4', stats: 'b', count: 'g' },
    ['5'], { proName: '6', teamTag: '7', win: '8', kills: '9', deaths: '8', assists: '9', vsChampion: 'a', lane: 'h', items: 'i', keystone: 'j', rune1: 'k', rune2: 'l', rune3: 'm', rune4: 'n', rune5: 'o', statMod1: 'p', statMod2: 'q', statMod3: 'r', spell1: 's', spell2: 't', timestamp: 'u' },
    'Faker', 'T1', 1, 7, 238, { keystoneSecondary: 'c', items: 'e', statsCount: 'f' }, ['d'], [8112, 8200, 78], ['v'], 50, 142, 'middle', ['w', 'x'],
    8101, 8111, 8121, 8131, 8211, 8222, 5005, 5008, 5001, 12, 4, 1795767655, [3118, 60], 3118, 3020] };
  const pq = prosTransform(resolveQwik(qwik));
  assert.equal(pq.count, 142);
  assert.deepEqual(pq.matches[0].runes, SET_A);
  assert.deepEqual([pq.matches[0].pro, pq.matches[0].team, pq.matches[0].win, pq.matches[0].vs, pq.matches[0].pos], ['Faker', 'T1', true, 238, 'middle']);
  assert.deepEqual(pq.matches[0].items, [3118, 3020]);
  assert.deepEqual(pq.keystones, [{ keystone: 8112, secondary: 8200, pct: 78 }]);
  assert.throws(() => resolveQwik({ foo: 1 }), /not in Qwik format/);

  const m = (pro, set, win) => ({ pro, runes: set, win, items: [3118], spells: [4], k: 1, d: 2, a: 3, vs: C.Zed, at: Date.now() });
  const pa = proAdvice({ champ: champs[C.Ahri], posName: 'Mid', pros: { count: 3, matches: [m('Faker', SET_A, true), m('Chovy', SET_A, false), m('Caps', SET_C, true)], items: [{ id: 3118, pct: 60 }] }, runes, items: itemsData, spells: {}, champs });
  assert.equal(pa.state, 'ok');
  assert.equal(pa.variants[0].games, 2, 'häufigste Seite zuerst');
  assert.deepEqual(pa.variants[0].players, ['Faker', 'Chovy']);
  assert.equal(pa.variants[0].share, 67);
  assert.equal(pa.matches[0].vs.name, 'Zed');
  assert.equal(pa.popularItems[0].name, 'Bösartigkeit');
  assert.equal(proAdvice({ champ: champs[C.Ahri], pros: undefined, runes }).state, 'loading');
  assert.equal(proAdvice({ champ: champs[C.Ahri], pros: { matches: [] }, runes }).state, 'no-data');

  // ================= Champion-Seite =================
  const IT = {
    1052: { name: 'Verstärkungsbuch', icon: 'i', gold: 400, from: [] },
    1027: { name: 'Saphirkristall', icon: 'i', gold: 300, from: [] },
    2022: { name: 'Glühender Mana-Splitter', icon: 'i', gold: 250, from: [] },
    3802: { name: 'Verlorenes Kapitel', icon: 'i', gold: 1200, from: [1052, 1027, 2022] },
    1026: { name: 'Explosivstab', icon: 'i', gold: 850, from: [] },
    3118: { name: 'Bösartigkeit', icon: 'i', gold: 2700, from: [3802, 1026] },
    1056: { name: 'Dorans Ring', icon: 'i', gold: 400, from: [] },
    2003: { name: 'Trank', icon: 'i', gold: 50, from: [] },
    3020: { name: 'Hexerschuhe', icon: 'i', gold: 1100, from: [1001] },
    1001: { name: 'Stiefel', icon: 'i', gold: 300, from: [] },
    3157: { name: 'Zhonyas', icon: 'i', gold: 3250, from: [] },
  };
  const comps = components(3118, IT);
  assert.deepEqual(comps.map((x) => x.name), ['Verlorenes Kapitel', 'Explosivstab']);
  assert.deepEqual(comps[0].parts.map((x) => x.name), ['Verstärkungsbuch', 'Saphirkristall', 'Glühender Mana-Splitter'], 'Einzelteile der Einzelteile');

  const cBuild = {
    header: { wr: 52.5, pr: 11, br: 3.9, n: 73608, damage: { physical: 0.07, magic: 0.72, true: 0.21 } },
    avgWr: 51.4, rank: 2, rankTotal: 101, tierGrade: 'S+',
    graph: { dates: ['2026-11-01', '2026-11-02', '2026-11-03'], wr: { all: [50, 50.1, 50.2], diamond_plus: [51.5, 51.6, 51.7], gold: [51, 51, 51] }, pr: { diamond_plus: [11, 11, 11] }, n: {} },
    order: {
      start: [{ ids: [1056, 2003, 2003], wr: 52.5, pr: 99, n: 73000 }, { ids: [1056], wr: 40, pr: 0.1, n: 60 }],
      early: [{ id: 1052, wr: 51.6, pr: 104, n: 76000 }, { id: 3802, wr: 52.9, pr: 88, n: 65000 }, { id: 3118, wr: 59, pr: 10, n: 9000 }],
      item1: [{ id: 3118, wr: 52.4, pr: 61, n: 45000, min: 11 }, { id: 3157, wr: 47, pr: 0.05, n: 34, min: 14 }],
      item2: [], item3: [],
      boots: [{ id: 3020, wr: 53, pr: 49, n: 36000, min: 13 }, { id: 1001, wr: 31, pr: 2, n: 1500, min: 7 }],
      spells: [{ ids: [4, 14], wr: 53, pr: 66, n: 48000 }],
      skillPriority: [{ id: 'QWE', wr: 52.8, pr: 92, n: 67000 }, { id: 'QEW', wr: 52.1, pr: 7, n: 5200 }],
    },
    skills: { order: '213114121242233', orderWr: 59.9, orderN: 29873, priority: 'QWE', priorityWr: 52.8, priorityN: 67309 },
    time: T([40, 360, 500, 900, 700, 350, 150], [25, 220, 280, 470, 360, 180, 75]),
    enemy: { middle: [[C.Zed, 50.6, 1.9, -2.8, 4.4, 4381], [C.Malzahar, 55, 3, 2.1, 2, 900], [C.Talon, 60, 5, 4, 1, 120]] },
  };
  const cv = championView({ champ: champs[C.Ahri], pos: 'middle', lanes: [], build: cBuild, detail: null, runes: null, items: IT, champs, tier: 'd2_plus' });
  assert.equal(cv.state, 'ok');
  assert.equal(cv.graph.group, 'diamond_plus', 'Diamant II+ nutzt die Graph-Gruppe Diamant+');
  assert.equal(cv.graph.exact, false);
  assert.equal(championView({ champ: champs[C.Ahri], pos: 'middle', lanes: [], build: cBuild, items: IT, champs, tier: 'gold_plus' }).graph.group, 'gold');
  assert.deepEqual(cv.order.start.map((s) => s.items.map((x) => [x.name, x.count])), [[['Dorans Ring', 1], ['Trank', 2]]], 'Start-Set zusammengefasst, Alternative unter 100 Spielen fällt weg');
  assert.deepEqual(cv.order.early.map((x) => x.name), ['Verstärkungsbuch', 'Verlorenes Kapitel'], 'fertige teure Items gehören nicht zu den frühen Käufen');
  assert.equal(cv.order.steps[0].options.length, 1, 'Option mit 34 Spielen fällt weg');
  assert.deepEqual(cv.order.steps[0].options[0].components.map((x) => x.name), ['Verlorenes Kapitel', 'Explosivstab']);
  assert.deepEqual(cv.order.boots.map((x) => x.name), ['Hexerschuhe'], 'einfache Stiefel sind keine Schuh-Wahl');
  assert.deepEqual(cv.skills.order.slice(0, 6), ['W', 'Q', 'E', 'Q', 'Q', 'R'], 'Level 6 = Ultimate');
  assert.deepEqual(cv.skills.priority.map((p) => p.key), ['Q', 'W', 'E']);
  assert.equal(cv.skills.alternatives.length, 1);
  assert.deepEqual(cv.counters.strong.map((x) => x.champ.name), ['Malzahar'], 'unter 300 Spielen kein Matchup');
  assert.deepEqual(cv.counters.weak.map((x) => x.champ.name), ['Zed']);
  assert.ok(cv.dataTips.some((t) => t.cat === 'Itemization' && t.text.includes('magic damage')));
  assert.ok(cv.dataTips.some((t) => t.text.includes('true damage')));

  // Fortgeschrittene Tipps: nur signifikante Unterschiede, keine Tränke/Start-Items
  const { advancedTips } = require('../src/champion');
  const runeData = { perks: { 8112: { name: 'Electrocute' }, 8229: { name: 'Arcane Comet' }, 8128: { name: 'Dark Harvest' } },
    styles: [{ slots: [{ type: 'kKeyStone', perks: [8112, 8128] }] }, { slots: [{ type: 'kKeyStone', perks: [8229] }] }] };
  const adv = advancedTips({
    header: { wr: 52.5 },
    objective: { blood1: [51, 64, 49, 44] },
    perks: { 8112: { pr: 85, wr: 52.4, n: 60000 }, 8229: { pr: 11, wr: 53.6, n: 8000 }, 8128: { pr: 3, wr: 54, n: 150 } },
    order: {
      start: [{ ids: [1056, 2003] }],
      early: [{ id: 2003, wr: 49, pr: 40, n: 30000 }, { id: 1056, wr: 55, pr: 90, n: 60000 }, { id: 1026, wr: 54.5, pr: 30, n: 20000 }],
      item1: [{ id: 3118, wr: 52.4, pr: 61, n: 45000 }, { id: 3157, wr: 52.6, pr: 30, n: 2000 }],
      spells: [], skillPriority: [], boots: [],
    },
  }, champs[C.Ahri], { items: IT, runeData, spells: {} });
  const cats = adv.map((t) => t.cat);
  assert.ok(cats.includes('Snowball'), 'First-Blood-Ausschlag 20 Punkte = stark schneeballabhängig');
  assert.ok(adv.some((t) => t.cat === 'Runes' && t.text.includes('Arcane Comet')), 'signifikant bessere Schlüsselrune');
  assert.ok(!adv.some((t) => t.text.includes('Dark Harvest')), 'unter 300 Spielen kein Vergleich');
  assert.ok(adv.some((t) => t.text.includes('Explosivstab')), 'früher Kauf mit klar höherer Winrate');
  assert.ok(!adv.some((t) => t.text.includes('Trank') || t.text.includes('Dorans')), 'Tränke und Start-Items fallen weg');
  assert.ok(!adv.some((t) => t.cat === 'Items'), '+0,2 Punkte beim ersten Item ist kein Tipp');
  // Unbekannte Item-ID (z. B. ARAM-Sonderitem 9999): kein Tipp mit "Item 9999"
  const unknownBoots = advancedTips({ header: { wr: 52 }, order: { boots: [{ id: 3020, wr: 52.2, n: 50000 }, { id: 9999, wr: 54.8, n: 30000 }], early: [{ id: 9999, wr: 58, pr: 20, n: 20000 }] } }, champs[C.Ahri], { items: IT, runeData, spells: {} });
  assert.ok(!unknownBoots.some((t) => /Item \d+/.test(t.text)), unknownBoots.map((t) => t.text).join(' / '));
  assert.equal(championView({ champ: champs[C.Ahri], pos: 'middle', build: undefined }).state, 'loading');
  assert.equal(championView({ champ: champs[C.Ahri], pos: 'middle', build: null }).state, 'no-data');


  // ================= Spieler-Analyse =================
  {
    const P = require('../src/players');
    const r = P.summarizeRank({ queues: [
      { queueType: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', leaguePoints: 40, wins: 30, losses: 20, highestTier: 'GOLD', highestDivision: 'I', previousSeasonHighestTier: 'PLATINUM', previousSeasonHighestDivision: 'IV', previousSeasonEndTier: 'GOLD', previousSeasonEndDivision: 'I' },
      { queueType: 'RANKED_FLEX_SR', tier: 'SILVER', division: 'I', leaguePoints: 5, wins: 3, losses: 1 },
    ] });
    assert.equal(r.current.label, 'Gold II · 40 LP');
    assert.equal(r.current.wr, 60);
    assert.deepEqual([r.peak.label, r.peak.when], ['Platinum IV', 'last season'], 'Peak = bester Rang aus Saison und Vorsaison');
    assert.equal(r.flex.label, 'Silver I · 5 LP');
    assert.equal(P.summarizeRank({ queues: [] }).current, null);
    assert.equal(P.rankLabel('CHALLENGER', 'I', 1200), 'Challenger 1200 LP');

    const now = new Date(2026, 10, 27, 20, 0).getTime();
    const g = (championId, win, hoursAgo) => ({ championId, win, mode: 'CLASSIC', queueId: 420, at: now - hoursAgo * 3600e3, duration: 1800 });
    const games = [g(1, true, 1), g(1, true, 2), g(1, true, 3), g(1, false, 30), g(2, false, 40), g(1, true, 50), g(1, true, 60), g(1, true, 70), g(1, false, 80), g(1, true, 90), g(3, true, 100),
      { ...g(9, true, 0.5), mode: 'ARAM' }];
    const h = P.summarizeHistory(games, 1, now);
    assert.equal(h.games, 11, 'ARAM zählt nicht');
    assert.deepEqual(h.today, { wins: 3, losses: 0 }, 'heute = seit Mitternacht');
    assert.equal(h.streak, 3);
    assert.equal(h.mains[0].championId, 1);
    assert.equal(h.onChamp.games, 9);
    const tags = P.champTags(h, { level: 7, points: 300000 }, 1).map((t) => t.key);
    assert.deepEqual(tags, ['otp', 'hot'], '9 von 11 Spielen = One-Trick, drei Siege in Folge');
    assert.deepEqual(P.champTags(P.summarizeHistory(games, 5, now), { level: 1, points: 500 }, 5).map((t) => t.key), ['first', 'hot'], 'unter 2000 Punkten = First time');
    assert.deepEqual(P.champTags(P.summarizeHistory(games, 2, now), null, 2).map((t) => t.key), ['hot'], 'kein Main bei 1 von 11 Spielen');

    // Profil der Spielersuche aus dem Mock-Verlauf
    const hist = P.parseHistory(mock.historyResponse('mock-p7'));
    assert.equal(hist.length, 30);
    assert.ok(hist[0].k != null && hist[0].cs > 0 && hist[0].items.length, 'KDA, CS und Items werden gelesen');
    const fake = new Proxy({}, { get: (_, id) => (isNaN(Number(id)) ? undefined : { id: Number(id), name: `C${id}`, icon: '' }) });
    const pv = P.profileView('mock-p7', { gameName: 'Shadow', tagLine: 'ZED', level: 330, icon: 4849, rank: P.summarizeRank(mock.ranked('mock-p7')), games: hist, mastery: { 238: { level: 7, points: 300000 } } }, { champs: fake, items: {}, version: '16.22.1' });
    assert.equal(pv.state, 'ok');
    assert.equal(pv.riotId, 'Shadow#ZED');
    assert.ok(pv.icon.endsWith('/16.22.1/img/profileicon/4849.png'));
    assert.equal(pv.queues[0].stats.best[0].championId, 238, 'meistgespielter Champion vorn');
    assert.ok(pv.queues[0].stats.streak >= 4, 'Siegesserie aus dem Mock');
    assert.ok(pv.queues[0].stats.kda > 0 && pv.queues[0].stats.csm > 0);
    assert.equal(pv.queues[0].stats.roles[0].pos, 'middle');
    assert.equal(pv.queues[0].recent.length, 20);
    // Queue-Filter: Werte je Queue, Remakes zählen nie
    const mixed = [
      { gameId: 1, queueId: 420, mode: 'CLASSIC', win: true, championId: 1, k: 1, d: 1, a: 1, cs: 200, duration: 1800, at: 1 },
      { gameId: 2, queueId: 420, mode: 'CLASSIC', win: false, championId: 1, k: 1, d: 1, a: 1, cs: 200, duration: 1800, at: 1 },
      { gameId: 3, queueId: 440, mode: 'CLASSIC', win: true, championId: 2, k: 1, d: 1, a: 1, cs: 200, duration: 1800, at: 1 },
      { gameId: 4, queueId: 450, mode: 'ARAM', win: true, championId: 3, k: 9, d: 1, a: 20, cs: 50, duration: 1200, at: 1 },
      { gameId: 5, queueId: 1700, mode: 'CHERRY', win: false, championId: 4, k: 5, d: 3, a: 2, cs: 0, duration: 1100, at: 1 },
      { gameId: 6, queueId: 420, mode: 'CLASSIC', win: false, championId: 1, k: 0, d: 0, a: 0, cs: 5, duration: 200, at: 1 },
    ];
    const qv = Object.fromEntries(P.profileView('m', { games: mixed, rank: {} }, { champs: fake, items: {} }).queues.map((x) => [x.key, x]));
    assert.deepEqual([qv.solo.count, qv.solo.stats.wr], [2, 50], 'Solo/Duo: 1 Sieg, 1 Niederlage, Remake zählt nicht');
    assert.equal(qv.flex.stats.wr, 100);
    assert.equal(qv.aram.stats.games, 1, 'ARAM wird gezählt, obwohl nicht Summoners Rift');
    assert.equal(qv.aram.stats.csm, null, 'kein CS/min außerhalb von Summoners Rift');
    assert.equal(qv.arena.stats.wr, 0);
    assert.equal(qv.all.count, 5);
    assert.equal(qv.solo.recent.length, 3, 'Remake steht in der Liste, zählt aber nicht');
    const card = P.playerView({ puuid: 'm', championId: 1 }, { games: mixed, rank: {} }, fake);
    assert.deepEqual(card.history.solo, { games: 2, wins: 1, wr: 50 }, 'Karte: Winrate nur aus Solo/Duo');
    assert.equal(P.profileView('x', undefined, { champs: fake }).state, 'loading');
    assert.equal(P.profileView('x', null, { champs: fake }).state, 'no-data');
    assert.equal(P.laneOf({ lane: 'BOTTOM', role: 'DUO_SUPPORT' }), 'utility');
    assert.equal(P.laneOf({ lane: 'TOP', smite: true }), 'jungle', 'Smite = Jungle');

    // Champ Select anonym: Gegner haben im Mock keinen Namen
    const ses = mock.session(30);
    assert.ok(ses.theirTeam.every((m) => m.nameVisibilityType === 'HIDDEN' && !m.puuid));
    assert.ok(ses.myTeam.every((m) => m.puuid && m.gameName));
  }

  // ================= lolpros =================
  {
    const { matchProfile, currentTeam, serverOf } = require('../src/lolpros');
    const results = [
      { name: 'Old', slug: 'old', league_player: { accounts: [{ gamename: 'Moonlit', tagline: 'ADC', server: 'NA' }] } },
      { name: 'Pro', slug: 'pro', league_player: { position: '40_adc', accounts: [{ gamename: 'moonlit', tagline: 'adc', server: 'EUW' }] } },
    ];
    assert.equal(matchProfile(results, 'MOONLIT', 'adc', 'EUW').profile.slug, 'pro', 'Name und Tag ohne Groß/Klein, Server muss passen');
    assert.equal(matchProfile(results, 'moonlit', 'ad', 'EUW'), null, 'falscher Tag = kein Treffer');
    assert.equal(serverOf('EUW1'), 'EUW');
    const future = new Date(Date.now() + 864e5).toISOString();
    assert.deepEqual(currentTeam({ league_player: { teams: [{ name: 'Rossmann', tag: 'ROSS', leave_date: future }] } }), { name: 'Rossmann', tag: 'ROSS', role: null, former: false });
    assert.equal(currentTeam({ teams: [], previous_teams: [{ name: 'A', leave_date: '2024-01-01' }, { name: 'B', leave_date: '2025-06-01' }] }).name, 'B', 'sonst das zuletzt verlassene Team');
    assert.equal(currentTeam({ teams: [] }), null);
  }

  // ================= Rückblick nach dem Spiel =================
  {
    const R = require('../src/recap');
    const fake = new Proxy({}, { get: (_, id) => (isNaN(Number(id)) ? undefined : { id: Number(id), name: `C${id}`, icon: '' }) });
    const ctx = { mePuuid: 'mock-p2', champs: fake, items: {}, spells: {} };
    const v = R.recapView({ game: mock.fullGame(9002), timeline: mock.timeline(9002), final: true }, ctx);
    assert.equal(v.state, 'ok');
    assert.equal(v.hasMe, true);
    assert.equal(v.teams[0].side, 'ally');
    assert.deepEqual(v.teams[0].players.map((p) => p.pos), ['top', 'jungle', 'middle', 'bottom', 'utility'], 'Positionen aus Lane, Rolle und Smite');
    const me = v.teams[0].players.find((p) => p.isMe);
    assert.equal(me.riotId, 'You#EUW');
    assert.equal(me.vs.riotId, 'Shadow#ZED', 'direkter Gegner = gleiche Position');
    const opp = v.teams[1].players.find((p) => p.riotId === 'Shadow#ZED');
    assert.equal(me.vs.gold10, -opp.vs.gold10, 'Golddifferenz bei 10 min von beiden Seiten gleich');
    assert.equal(v.goldCurve[0].v, 0);
    assert.equal(v.goldCurve.length, Math.floor(1860 / 60) + 1);
    assert.ok(v.highlights.some((x) => x.text.startsWith('Comeback')), 'Mock-Spiel: früher Rückstand, dann gewonnen');
    assert.ok(me.kp > 0 && me.kp <= 100 && me.dmgShare > 0);

    // Ersatz direkt nach dem Spiel: Werte vom End-of-Game-Bildschirm, ohne Verlauf
    const e = R.recapView({ eog: mock.eogBlock(9002), game: null, final: false }, ctx);
    assert.equal(e.source, 'eog');
    assert.equal(e.goldCurve, null);
    assert.equal(e.teams[0].players.find((p) => p.isMe).k, me.k, 'gleiche Endwerte wie im Match');
    assert.equal(e.timelinePending, true);
    assert.equal(R.recapView(undefined, ctx).state, 'loading');
    assert.equal(R.recapView(null, ctx).state, 'no-data');

    // zwei Spieler unten ohne Rolle: mehr CS = Bot, weniger = Support
    const pos = R.assignPositions([
      { participantId: 1, timeline: { lane: 'BOTTOM', role: 'DUO' }, cs: 40 },
      { participantId: 2, timeline: { lane: 'BOTTOM', role: 'DUO' }, cs: 220 },
      { participantId: 3, spell1Id: 11, timeline: { lane: 'NONE' } },
      { participantId: 4, timeline: { lane: 'TOP' } },
      { participantId: 5, timeline: { lane: 'NONE' } },
    ]);
    assert.deepEqual([1, 2, 3, 4, 5].map((i) => pos.get(i)), ['utility', 'bottom', 'jungle', 'top', 'middle']);

    // Spiel aus dem Verlauf eines anderen Spielers: Sicht dieses Spielers
    const other = R.recapView({ game: mock.fullGame(7007003), timeline: mock.timeline(7007003), final: true }, { ...ctx, mePuuid: 'mock-p7' });
    assert.equal(other.teams[0].players.find((p) => p.isMe).riotId, 'Shadow#ZED');
  }

  // ================= Runen-Import: Seite und Zauber =================
  {
    const { pageOf, spellView } = require('../src/runes');
    const page = pageOf({ pri: [8112, 8139, 8138, 8135], sec: [8226, 8210], mod: [5008, 5008, 5001] }, { primary: { id: 8100 }, secondary: { id: 8200 } });
    assert.deepEqual(page, { primaryStyleId: 8100, subStyleId: 8200, perkIds: [8112, 8139, 8138, 8135, 8226, 8210, 5008, 5008, 5001] });
    const sp = { 4: { name: 'Flash', icon: 'f' }, 14: { name: 'Ignite', icon: 'i' }, 12: { name: 'Teleport', icon: 't' } };
    const sv = spellView([{ ids: [4, 14], wr: 52, pr: 70, n: 9000 }, { ids: [4, 12], wr: 51, pr: 20, n: 80 }, { ids: [4, 99], n: 5000 }], sp);
    assert.equal(sv.length, 1, 'unter 100 Spielen und unbekannte Zauber fallen weg');
    assert.deepEqual(sv[0].spells.map((x) => x.name), ['Flash', 'Ignite']);
  }

  // ================= Verlauf fremder Spieler und All-Time-Peak =================
  {
    const P = require('../src/players');
    // Spiel mit allen zehn Teilnehmern: der Spieler ist NICHT der erste
    const full = (gameId, myWin) => ({
      gameId, gameMode: 'CLASSIC', queueId: 420, gameCreation: 1, gameDuration: 1800,
      participants: Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, championId: i + 1, stats: { win: i < 5 ? !myWin : myWin, kills: i } })),
      participantIdentities: Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, player: { puuid: i === 7 ? 'friend' : `x${i}` } })),
    });
    const raw = { games: { games: [full(1, false), full(2, false), full(2, false), full(3, true)] } };
    const hist = P.parseHistory(raw, 'friend');
    assert.equal(hist.length, 3, 'doppeltes Spiel zählt einmal');
    assert.deepEqual(hist.map((g) => g.win), [false, false, true], 'Sieg aus Sicht des gesuchten Spielers, nicht des ersten Teilnehmers');
    assert.equal(hist[0].championId, 8);
    assert.equal(P.parseHistory(raw, 'unknown').length, 0, 'Spieler nicht im Spiel: Spiel wird nicht gezählt');
    // Sieg als Text oder nur im Team-Ergebnis
    const odd = { games: { games: [
      { gameId: 5, gameMode: 'CLASSIC', participants: [{ participantId: 1, teamId: 100, stats: { win: 'Fail' } }] },
      { gameId: 6, gameMode: 'CLASSIC', participants: [{ participantId: 1, teamId: 200, stats: {} }], teams: [{ teamId: 200, win: 'Win' }] },
      { gameId: 7, gameMode: 'CLASSIC', participants: [{ participantId: 1, teamId: 100, stats: {} }] },
    ] } };
    assert.deepEqual(P.parseHistory(odd).map((g) => [g.gameId, g.win]), [[5, false], [6, true]], '"Fail" ist kein Sieg, unbekanntes Ergebnis fällt weg');

    // lolpros: höchster Rang über alle erfassten Saisons
    const { accountPeak } = require('../src/lolpros');
    const ap = accountPeak({
      peak: { score: 3880, tier: '30_diamond', division: 1, league_points: 80, created_at: '2026-10-01T00:00:00+00:00' },
      seasons: [{ id: 'season_13', peak: { score: 4327, tier: '20_master', division: 1, league_points: 327, created_at: '2023-05-02T00:00:00+00:00' }, end: { score: 4100, tier: '20_master', division: 1, league_points: 100 } }],
    });
    assert.deepEqual(ap, { tier: 'MASTER', division: 'I', lp: 327, when: 'all-time · 2023 · lolpros' });
    assert.equal(accountPeak({}), null);

    const rank = P.summarizeRank({ queues: [{ queueType: 'RANKED_SOLO_5x5', tier: 'DIAMOND', division: 'I', leaguePoints: 50, wins: 60, losses: 50, highestTier: 'DIAMOND', highestDivision: 'I' }] });
    assert.equal(rank.peak.label, 'Diamond I', 'Client kennt nur diese und letzte Saison');
    const merged = P.mergePeak(rank, ap);
    assert.equal(merged.peak.label, 'Master 327 LP', 'All-Time-Peak aus lolpros gewinnt');
    assert.equal(merged.peak.allTime, true);
    assert.equal(merged.current.label, rank.current.label, 'aktueller Rang bleibt');
    const higher = P.summarizeRank({ queues: [{ queueType: 'RANKED_SOLO_5x5', tier: 'GRANDMASTER', division: 'I', leaguePoints: 400, wins: 1, losses: 1 }] });
    assert.equal(P.mergePeak(higher, ap).peak.tier, 'GRANDMASTER', 'höherer Client-Peak bleibt');
  }

  // ================= op.gg: Bilanz und Peak aller Saisons =================
  {
    const { parsePage, allTimePeak, regionFromTag } = require('../src/opgg');
    const P = require('../src/players');
    // Ausschnitt im Format der Seite (Anführungszeichen maskiert wie im eingebetteten Seitencode)
    const list = (entries) => `"data":[${entries.map(([season, high, end]) => `{"season":"${season}","rank_entries":{"high_rank_info":${high},"rank_info":${end}}}`).join(',')}]`;
    const info = (tier, div, lp) => (tier ? `{"tier":"${tier.toLowerCase()}","value":"${tier}","division":${div},"lp":"${lp}","tier_image_url":"x"}` : '{"tier":"","value":"Unranked","division":"$undefined","lp":"$undefined"}');
    const card = (w, l, tier, lp) => `Ranked Solo/Duo ..."children":[${w},"W"," ",${l},"L"]... [{"className":"text-sm","children":"${tier}"}],["$","span",null,{"className":"text-xs text-gray-500","children":["${lp}"," LP"]}]`;
    const html = (card(91, 77, 'Platinum 2', '44') + list([['S2025', info('PLATINUM', 1, '20'), info('PLATINUM', 2, '0')], ['S2023 S2', info('EMERALD', 3, '51'), info('EMERALD', 4, '10')], ['S2022', info(null), info('MASTER', 1, '1,327')]])
      + ' Ranked Flex "children":[3,"W"," ",5,"L"] ' + list([['S2025', info('SILVER', 2, '36'), info('SILVER', 2, '36')]])).replace(/"/g, '\\"');
    const page = parsePage(html);
    assert.deepEqual([page.solo.wins, page.solo.losses], [91, 77], 'echte Bilanz von op.gg');
    assert.deepEqual(page.solo.current, { tier: 'PLATINUM', division: 'II', lp: 44 });
    assert.equal(page.solo.seasons.length, 3);
    assert.equal(page.solo.seasons[2].high, null, 'Unranked = kein Eintrag');
    assert.equal(page.solo.seasons[2].end.lp, 1327, 'LP mit Tausender-Komma');
    assert.deepEqual([page.flex.wins, page.flex.losses], [3, 5]);
    const peak = allTimePeak(page);
    assert.deepEqual([peak.tier, peak.lp], ['MASTER', 1327], 'Peak über alle Saisons, nicht nur diese');
    assert.ok(peak.when.includes('S2022'));
    assert.equal(parsePage('<html>nothing</html>'), null);
    assert.deepEqual([regionFromTag('KR1'), regionFromTag('NA1'), regionFromTag('EUW'), regionFromTag('1234')], ['KR', 'NA', 'EUW', null]);

    // Client verbirgt Niederlagen fremder Spieler: keine 100 %, op.gg füllt die Bilanz
    const lcu = P.summarizeRank({ queues: [
      { queueType: 'RANKED_SOLO_5x5', tier: 'PLATINUM', division: 'II', leaguePoints: 44, wins: 91, losses: 0, highestTier: 'PLATINUM', highestDivision: 'I' },
      { queueType: 'RANKED_FLEX_SR', tier: 'SILVER', division: 'II', leaguePoints: 36, wins: 3, losses: 0 },
    ] });
    assert.equal(lcu.current.wr, null, '0 Niederlagen bei Siegen = verborgen, keine Winrate');
    assert.equal(lcu.current.losses, null);
    const merged = P.applyOpgg(lcu, page, peak);
    assert.deepEqual([merged.current.wins, merged.current.losses, merged.current.wr, merged.current.source], [91, 77, 54.2, 'op.gg']);
    assert.equal(merged.peak.label, 'Master 1327 LP', 'All-Time-Peak auch ohne lolpros');
    assert.equal(merged.flex.wr, 37.5);
    // op.gg veraltet (anderer aktueller Rang): Bilanz nicht übernehmen
    const stale = P.applyOpgg(lcu, { solo: { ...page.solo, current: { tier: 'GOLD', division: 'I', lp: 0 } } }, null);
    assert.equal(stale.current.wr, null);
    // anderer Server: Rang nur aus op.gg
    const g = P.rankFromOpgg(page, peak);
    assert.equal(g.current.label, 'Platinum II · 44 LP');
    assert.equal(g.peak.tier, 'MASTER');
  }

  // ================= App-Daten: Umzug aus dem alten Ordner "cache" =================
  {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { prepareDataDir } = require('../src/cache');
    const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
    const old = path.join(ud, 'cache');
    for (const d of ['stats', 'lolpros', 'lolalytics', 'champions', 'Cache_Data']) fs.mkdirSync(path.join(old, d), { recursive: true });
    fs.writeFileSync(path.join(old, 'static5-16.23.1.json'), '{}');
    fs.writeFileSync(path.join(old, 'champions.json'), '{}');
    fs.writeFileSync(path.join(old, 'stats', 'lola_16.23_d2_plus_list2_top.json'), '{}');
    fs.writeFileSync(path.join(old, 'stats', 'lola_16.23_d2_plus_list_top.json'), '{}');
    fs.writeFileSync(path.join(old, 'stats', 'lola_16.23_d2_plus_vs_1_top_2_top.json'), '{}');
    fs.writeFileSync(path.join(old, 'lolpros', 'pro_x.json'), '{}');
    fs.writeFileSync(path.join(old, 'lolpros', 'pro2_x.json'), '{}');
    const dir = prepareDataDir(ud);
    assert.equal(path.basename(dir), 'coach-data');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['lolpros', 'static5-16.23.1.json', 'stats'], 'gültige Daten umgezogen, Altes weg');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'stats')), ['lola_16.23_d2_plus_list2_top.json'], 'alte Schlüssel-Formate gelöscht');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'lolpros')), ['pro2_x.json']);
    assert.ok(fs.existsSync(path.join(old, 'Cache_Data')), 'Chromiums Cache bleibt unberührt');
    assert.equal(prepareDataDir(ud), dir, 'zweiter Start: nichts mehr zu tun');
    // Rest aus einem früheren, abgebrochenen Umzug: wird zusammengeführt, vorhandene Dateien gewinnen
    fs.mkdirSync(path.join(old, 'stats'), { recursive: true });
    fs.writeFileSync(path.join(old, 'stats', 'lola_16.23_d2_plus_list2_top.json'), '{"old":1}');
    fs.writeFileSync(path.join(old, 'stats', 'lola_16.23_d2_plus_list2_mid.json'), '{}');
    prepareDataDir(ud);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'stats')).sort(), ['lola_16.23_d2_plus_list2_mid.json', 'lola_16.23_d2_plus_list2_top.json']);
    assert.equal(fs.readFileSync(path.join(dir, 'stats', 'lola_16.23_d2_plus_list2_top.json'), 'utf8'), '{}', 'neuere Datei im Ziel bleibt');
    assert.ok(!fs.existsSync(path.join(old, 'stats')), 'Rest im alten Ordner aufgeräumt');
    fs.rmSync(ud, { recursive: true, force: true });
  }

  // ================= Champion-Pool =================
  {
    const { analyzePool, cleanPool } = require('../src/pool');
    assert.deepEqual(cleanPool({ middle: ['103', 103, 7, 'x', -1], foo: [1] }, ['top', 'middle']), { top: [], middle: [103, 7] }, 'bereinigt, ohne Doppelte');
    const names = { 1: 'Alpha', 2: 'Bravo', 3: 'Charlie', 4: 'Delta', 5: 'Echo' };
    const champ = (id) => (names[id] ? { id: Number(id), name: names[id] } : null);
    const L = (rank, pr, wr, games, grade = 5) => ({ rank, pr, wr, games, grade });
    const list = { avgWr: 50, champs: { 1: L(1, 20, 52, 20000, 2), 2: L(2, 15, 49, 15000), 3: L(3, 10, 51, 9000), 4: L(4, 5, 50, 5000), 5: L(5, 3, 53, 4000) } };
    // Zeile = [Gegner-Kandidat, Winrate DES GEGNERS gegen ihn, d1, d2, pr, Spiele]
    const R = (id, wr) => [id, wr, 0, 0, 1, 3000];
    const builds = {
      1: { enemy: { middle: [R(2, 50), R(3, 50), R(4, 50), R(5, 50)] } },
      2: { enemy: { middle: [R(1, 56), R(3, 50), R(4, 50), R(5, 42)] } },   // Bravo schlägt Alpha, verliert gegen Echo
      3: { enemy: { middle: [R(1, 48), R(2, 50), R(4, 50), R(5, 50)] } },   // Alpha schlägt Charlie
      4: { enemy: { middle: [R(1, 50), R(2, 50), R(3, 50), R(5, 50)] } },
      5: { enemy: { middle: [R(1, 50), R(2, 50), R(3, 50), R(4, 50)] } },
    };
    const v = analyzePool({ pos: 'middle', pool: [1], list, buildOf: (id) => builds[id], champ, trait: () => null });
    assert.equal(v.state, 'ok');
    assert.equal(v.loading, 0);
    const th = Object.fromEntries(v.threats.map((t) => [t.champ.name, t]));
    assert.equal(th.Bravo.state, 'bad', 'Alpha verliert gegen Bravo');
    assert.equal(th.Bravo.answer.wr, 44);
    assert.equal(th.Charlie.state, 'good', 'Alpha schlägt Charlie');
    assert.equal(th.Alpha.answer.mirror, true, 'Spiegel-Matchup');
    assert.equal(v.members[0].weakVs[0].champ.name, 'Bravo');
    assert.equal(v.members[0].strongVs[0].champ.name, 'Charlie');
    const cover = v.groups.find((g) => g.kind === 'cover');
    assert.equal(cover.items[0].champ.name, 'Echo', 'Echo schließt die Lücke gegen Bravo');
    assert.equal(cover.items[0].covers[0].champ.name, 'Bravo');
    assert.ok(v.groups.find((g) => g.kind === 'blind'), 'mit einem Champion: zweiter Blind Pick');
    // leerer Pool: Blind Picks, keine Abdeckung
    const empty = analyzePool({ pos: 'middle', pool: [], list, buildOf: (id) => builds[id], champ });
    assert.equal(empty.groups[0].kind, 'blind');
    assert.ok(empty.threats.every((t) => t.state === 'none'));
    // Daten laden noch
    assert.equal(analyzePool({ pos: 'middle', pool: [1], list: undefined, buildOf: () => undefined, champ }).state, 'loading');
    // Spiegel schlägt eine schlechtere Antwort: Bravo im Pool, Alpha (44 % gegen Bravo) zählt nicht als Antwort
    const mirror = analyzePool({ pos: 'middle', pool: [1, 2], list, buildOf: (id) => builds[id], champ });
    assert.equal(mirror.threats.find((t) => t.champ.name === 'Bravo').answer.mirror, true);
    assert.equal(mirror.threats.find((t) => t.champ.name === 'Bravo').state, 'even');
    // eigene Mastery: Gruppe "spielst du schon" und Bonus bei den Vorschlägen
    const withM = analyzePool({ pos: 'middle', pool: [], list, buildOf: (id) => builds[id], champ, mastery: { 4: { level: 7, points: 400000 }, 3: { level: 5, points: 60000 }, 5: { level: 2, points: 9000 } } });
    const own = withM.groups.find((g) => g.kind === 'mastery');
    assert.deepEqual(own.items.map((x) => x.champ.name), ['Delta', 'Charlie'], 'nach Punkten, unter 30k nicht');
    assert.equal(own.items[0].mastery.level, 7);
    assert.equal(withM.groups[0].kind, 'mastery', 'kleiner Pool: eigene Champions zuerst');
    const rankOf = (v, name) => v.groups.find((g) => g.kind === 'blind').items.findIndex((x) => x.champ.name === name);
    const withB = analyzePool({ pos: 'middle', pool: [], list, buildOf: (id) => builds[id], champ, mastery: { 2: { level: 7, points: 400000 } } });
    assert.equal(rankOf(empty, 'Bravo'), 4, 'ohne Mastery: Bravo zuletzt');
    assert.equal(rankOf(withB, 'Bravo'), 3, 'mit viel Mastery: knapp vor Alpha (Bonus begrenzt)');
    assert.equal(withM.groups.find((g) => g.kind === 'blind').items[0].champ.name, 'Echo', 'ein deutlich stärkerer Champion bleibt vorn');
    assert.ok(!empty.groups.some((g) => g.kind === 'mastery'), 'ohne Mastery keine Gruppe');
    const half = analyzePool({ pos: 'middle', pool: [1], list, buildOf: (id) => (id === 2 ? undefined : builds[id]), champ });
    assert.equal(half.loading, 1);
    assert.equal(half.threats.find((t) => t.champ.name === 'Bravo').state, 'unknown');
  }

  // ================= Eigene Ergebnisse und Gewichte =================
  {
    const { formBonus, weightsFrom } = require('../src/advisor');
    assert.equal(formBonus({ games: 2, wins: 2 }), 0, 'unter 3 Spielen nichts');
    near(formBonus({ games: 10, wins: 7 }), 1.5, 0.001);
    near(formBonus({ games: 10, wins: 3 }), -1.5, 0.001);
    assert.equal(formBonus({ games: 40, wins: 40 }), 1.5, 'gedeckelt');
    near(formBonus({ games: 4, wins: 3 }), ((3 + 5) / 14 - 0.5) * 15, 0.001);
    assert.deepEqual(weightsFrom({ meta: 0, counter: 5, synergy: 'x' }), { counter: 2, synergy: 1, meta: 0, balance: 1, comfort: 1, form: 1 }, 'Faktoren 0–2, ungültig = 1');
    const formed = advise(mock.session(30), { ...ctx, form: { [C.Malzahar]: { games: 10, wins: 2 } } });
    const mz = formed.picks.find((p) => p.champ.name === 'Malzahar');
    assert.ok(mz.parts.form < 0 && mz.form.games === 10, 'schlechte eigene Bilanz senkt den Score');
    const noMeta = advise(mock.session(30), { ...ctx, weights: { meta: 0 } });
    assert.ok(noMeta.picks.every((p) => p.parts.meta === 0), 'Meta auf 0 %');
  }

  // ================= Coach =================
  {
    const { summarizeGame, coachView } = require('../src/coach');
    const champsAll = champs;
    const mk = (i, o) => ({ v: 1, gameId: i, at: 1000 - i, queueId: 420, duration: 1800, win: i % 2 === 0, champId: C.Ahri, pos: 'middle', oppChampId: C.Zed,
      k: 5, d: 3, a: 6, kda: 3.7, csm: 7.5, kp: 50, dmgShare: 27, visionPm: 0.8, visionDiff: 0, gold10: 0, gold15: 0, cs10: 0, team15: 0, deaths15: 1, ...o });
    // stark in der Lane, aber viele frühe Tode und wenig Vision
    const games = Array.from({ length: 8 }, (_, i) => mk(i, { gold15: 600, cs10: 8, deaths15: 2, visionDiff: -7 }));
    const v = coachView(games, { champs: champsAll });
    assert.equal(v.state, 'ok');
    assert.equal(v.games, 8);
    assert.equal(v.mainRole, 'middle');
    const keys = (list) => list.map((m) => m.key);
    assert.ok(keys(v.strengths).includes('lane') && keys(v.strengths).includes('cs'), 'Lane und CS als Stärke');
    assert.ok(keys(v.weaknesses).includes('early') && keys(v.weaknesses).includes('vision'), 'frühe Tode und Vision als Schwäche');
    assert.ok(v.weaknesses.every((m) => m.text), 'jede Schwäche mit Tipp');
    assert.equal(coachView(games.slice(0, 3), { champs: champsAll }).strengths.length, 0, 'unter 4 Spielen keine Aussage');
    // Leads umwandeln: 4 Spiele mit großem Vorsprung, nur 1 gewonnen
    const thrown = Array.from({ length: 6 }, (_, i) => mk(i, { team15: i < 4 ? 2500 : -300, win: i === 0 }));
    assert.equal(coachView(thrown, { champs: champsAll }).weaknesses.find((m) => m.key === 'closing').value, 25);
    // pro Lane: Rolle steht in der Ansicht
    const lane = coachView(games, { champs: champsAll, role: 'middle' });
    assert.equal(lane.role, 'middle');
    assert.equal(lane.roleName, 'Mid');
    // Zusammenfassung aus echten (Mock-)Matchdaten
    const gm = mock.fullGame(9002);
    const tl = mock.timeline(9002);
    const sm = summarizeGame(gm, tl, { mePuuid: 'mock-p2', champs: champsAll });
    assert.equal(sm.gameId, 9002);
    assert.equal(sm.pos, 'middle');
    assert.ok(sm.deaths15 != null && sm.deaths15 <= sm.d, 'Tode vor 15 aus der Timeline');
    assert.ok(sm.gold15 != null && sm.team15 != null);
    assert.equal(summarizeGame(gm, tl, { mePuuid: 'nobody', champs: champsAll }), null, 'ohne eigenen Spieler nichts');
  }

  // ================= Coach pro Spiel (Rückblick) =================
  {
    const { gameCoach } = require('../src/gamecoach');
    const POSN = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
    const ids = [C.Garen, C.Vi, C.Ahri, C.Jinx, C.Thresh, C.Darius, C.LeeSin, C.Zed, C.Caitlyn, C.Blitzcrank];
    // ich = 3 (Ahri Mid, Team 100), Lane-Gegner = 8 (Zed Mid, Team 200)
    const game = {
      gameId: 555, queueId: 420, mapId: 11, gameDuration: 1800, gameCreation: 1,
      participantIdentities: ids.map((_, i) => ({ participantId: i + 1, player: { puuid: `p${i + 1}` } })),
      participants: ids.map((cid, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, championId: cid, teamPosition: POSN[i % 5],
        stats: { win: i < 5, kills: i === 2 ? 4 : 3, deaths: i === 2 ? 2 : 3, assists: 5, totalMinionsKilled: 200, neutralMinionsKilled: 0, goldEarned: 12000, totalDamageDealtToChampions: i === 2 ? 30000 : 15000, visionScore: i === 2 ? 30 : 20 } })),
      teams: [{ teamId: 100 }, { teamId: 200 }],
    };
    // Gold je Minute: alle 3000 + 400/min; ich bis Minute 6 +100 vor Zed, ab Minute 8 −400; Team 100 ab Minute 18 deutlich vorne
    const frames = [];
    for (let m = 0; m <= 30; m++) {
      const pf = {};
      for (let i = 1; i <= 10; i++) {
        let gold = 500 + 400 * m;
        if (i === 3) gold += m <= 6 ? 100 : m >= 8 ? -400 : -150;
        if (i <= 5 && i !== 3 && m >= 18) gold += 700;
        pf[i] = { participantId: i, totalGold: gold, minionsKilled: 8 * m - (i === 3 && m >= 8 ? 10 : 0), jungleMinionsKilled: 0, level: 1 + Math.floor(m / 2) };
      }
      frames.push({ timestamp: m * 60000, participantFrames: pf, events: [] });
    }
    const ev = (ts, e) => frames[Math.floor(ts / 60000)].events.push({ timestamp: ts, ...e });
    ev(6 * 60000 + 42000, { type: 'CHAMPION_KILL', killerId: 8, victimId: 3, assistingParticipantIds: [7] }); // Gank vor 15
    ev(20 * 60000, { type: 'CHAMPION_KILL', killerId: 9, victimId: 3, assistingParticipantIds: [] });       // Team vorne
    ev(20 * 60000 + 30000, { type: 'BUILDING_KILL', killerId: 9, teamId: 100, buildingType: 'TOWER_BUILDING' }); // unser Turm fällt
    ev(20 * 60000 + 45000, { type: 'ELITE_MONSTER_KILL', killerId: 7, monsterType: 'DRAGON' });
    ev(25 * 60000, { type: 'CHAMPION_KILL', killerId: 5, victimId: 8, assistingParticipantIds: [3] });       // fremder Tod: zählt nicht
    const timeline = { frames };
    const hist = [1, 2, 3, 4].map((i) => ({ v: 1, gameId: i, pos: 'middle', gold15: 200, cs10: 4, deaths15: 1, d: 5, kp: 50, dmgShare: 25, visionDiff: 2, kda: 3, csm: 7 }));
    const gc = gameCoach(game, timeline, { mePuuid: 'p3', champs, history: [...hist, { v: 1, gameId: 555, gold15: 9999 }] });

    // Tode: Zeit, Killer, Zahl der Gegner, Markierungen
    assert.equal(gc.deaths.length, 2, 'nur eigene Tode');
    assert.deepEqual([gc.deaths[0].t, gc.deaths[0].killer?.name, gc.deaths[0].enemies], ['6:42', 'Zed', 2]);
    assert.ok(gc.deaths[0].flags.some((f) => f.kind === 'gank'), 'zwei Gegner vor Minute 15');
    assert.ok(gc.deaths[1].flags.some((f) => f.kind === 'ahead' && /2\.4k/.test(f.text)), JSON.stringify(gc.deaths[1].flags));
    const obj = gc.deaths[1].flags.find((f) => f.kind === 'objective');
    assert.ok(obj && /tower/i.test(obj.text) && /0:30/.test(obj.text), 'Turm 30 s nach dem Tod');
    assert.ok(!gc.deaths[0].flags.some((f) => f.kind === 'objective'));

    // Lane: Kurve bis 15 und der Moment, in dem es kippt
    assert.equal(gc.lane.opp.name, 'Zed');
    assert.equal(gc.lane.curve.length, 16);
    assert.deepEqual(gc.lane.curve[6], { t: 6, gold: 100, cs: 0 });
    const drop = gc.lane.swings.find((s) => s.tone === 'neg');
    assert.deepEqual([drop.from, drop.to, drop.delta], [6, 8, -500]);
    assert.match(drop.text, /after your death at 6:42/);

    // Zeugnis: Wert dieses Spiels und eigener Schnitt (ohne dieses Spiel)
    const lane15 = gc.scorecard.find((s) => s.key === 'lane');
    assert.deepEqual([lane15.value, lane15.avg, lane15.rating], [-400, 200, 'bad']);
    assert.equal(gc.scorecard.find((s) => s.key === 'early').value, 1);
    assert.ok(gc.work.some((w) => w.key === 'lane' && w.text), 'Lane als Baustelle mit Tipp');
    assert.deepEqual(gc.good.map((w) => w.key), ['deaths', 'vision'], 'die zwei deutlichsten Stärken');
    assert.ok(gc.good.length <= 2 && gc.work.length <= 2);
    // ohne Verlauf: kein Schnitt, aber Zeugnis
    assert.equal(gameCoach(game, timeline, { mePuuid: 'p3', champs, history: [] }).scorecard.find((s) => s.key === 'lane').avg, null);

    // nur Summoner's Rift, nur mit Timeline und eigenem Spieler
    assert.equal(gameCoach({ ...game, queueId: 450, mapId: 12 }, timeline, { mePuuid: 'p3', champs, history: [] }), null);
    assert.equal(gameCoach(game, null, { mePuuid: 'p3', champs, history: [] }), null);
    assert.equal(gameCoach(game, timeline, { mePuuid: 'x', champs, history: [] }), null);
    // Remake (unter 5 Minuten): kein Zeugnis
    assert.equal(gameCoach({ ...game, gameDuration: 200 }, timeline, { mePuuid: 'p3', champs, history: [] }), null, 'Remake');
    // Sondermodi auf der Kluft (URF, One for All, Custom): Positionen geraten, also nichts
    assert.equal(gameCoach({ ...game, queueId: 900 }, timeline, { mePuuid: 'p3', champs, history: [] }), null, 'URF');
    assert.equal(gameCoach({ ...game, queueId: 0 }, timeline, { mePuuid: 'p3', champs, history: [] }), null, 'Custom');

    // Schnitt nur aus Spielen derselben Rolle und desselben Kontos (alte Einträge ohne puuid zählen mit)
    const jg = [11, 12, 13, 14].map((i) => ({ ...hist[0], gameId: i, pos: 'jungle', gold15: 5000 }));
    const other = [21, 22, 23].map((i) => ({ ...hist[0], gameId: i, puuid: 'someone-else', gold15: -5000 }));
    const mine = [31].map((i) => ({ ...hist[0], gameId: i, puuid: 'p3', gold15: 600 }));
    const avgOf = (h) => gameCoach(game, timeline, { mePuuid: 'p3', champs, history: h }).scorecard.find((s) => s.key === 'lane');
    assert.equal(avgOf([...hist, ...jg]).avg, 200, 'Jungle-Spiele zählen nicht in den Mid-Schnitt');
    assert.equal(avgOf([...hist, ...other]).avg, 200, 'fremdes Konto zählt nicht');
    assert.deepEqual([avgOf([...hist, ...mine]).avg, avgOf([...hist, ...mine]).avgGames], [280, 5]);
    assert.equal(avgOf([...hist.slice(0, 2), ...jg]).avg, null, 'zu wenig Spiele in dieser Rolle');
    const { summarizeGame } = require('../src/coach');
    assert.equal(summarizeGame(game, timeline, { mePuuid: 'p3', champs }).puuid, 'p3', 'Zusammenfassung merkt das Konto');

    // Bot-Lane: 2 gegen 2 ist kein Gank; erst ein dritter Gegner (oder ein Fremder in der Lane) zählt
    const tl2 = { frames: frames.map((f) => ({ ...f, events: [] })) };
    const ev2 = (ts, e) => tl2.frames[Math.floor(ts / 60000)].events.push({ timestamp: ts, ...e });
    ev2(4 * 60000, { type: 'CHAMPION_KILL', killerId: 9, victimId: 4, assistingParticipantIds: [10] });   // Caitlyn + Blitzcrank
    ev2(4 * 60000 + 20000, { type: 'BUILDING_KILL', killerId: 1, teamId: 200, buildingType: 'TOWER_BUILDING' }); // Gegner-Turm: kein Verlust
    ev2(9 * 60000, { type: 'CHAMPION_KILL', killerId: 9, victimId: 4, assistingParticipantIds: [7] });    // Caitlyn + Lee Sin
    ev2(9 * 60000 + 40000, { type: 'ELITE_MONSTER_KILL', killerId: 0, killerTeamId: 200, monsterType: 'DRAGON' }); // Drache ohne Champion-Killer
    const bot = gameCoach(game, tl2, { mePuuid: 'p4', champs, history: [] });
    assert.equal(bot.deaths.length, 2);
    assert.ok(!bot.deaths[0].flags.some((f) => f.kind === 'gank'), '2v2 in der Bot-Lane');
    assert.ok(!bot.deaths[0].flags.some((f) => f.kind === 'objective'), 'eigener Turmkill ist kein Verlust');
    assert.ok(bot.deaths[1].flags.some((f) => f.kind === 'gank'), 'Jungler kommt dazu');
    assert.ok(bot.deaths[1].flags.some((f) => f.kind === 'objective' && /Dragon 0:40/.test(f.text)), JSON.stringify(bot.deaths[1].flags));
  }

  // ================= Deeper Item Thinking (Theorycraft-Engine) =================
  {
    const { spellValue, byLevelBreakpoints } = require('../src/theorycraft/calc');
    const { normalizeKit, normalizeItems, cdPatch } = require('../src/theorycraft/gamedata');
    const { casterStats, effectiveMr, mrMultiplier, cooldownWithHaste } = require('../src/theorycraft/stats');
    const { ranksAt, COMBOS } = require('../src/theorycraft/combos');
    const { simulate } = require('../src/theorycraft/sim');
    const { compareItems } = require('../src/theorycraft/compare');
    const syndra = require('./fixtures/theorycraft/syndra.json');
    const orianna = require('./fixtures/theorycraft/orianna.json');
    const IT = require('./fixtures/theorycraft/items.json');
    const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
    const LUDEN = "Luden's Echo";

    // Formeln aus Riots Spieldaten (Rang = Index, Index 0 ungenutzt)
    close(spellValue(syndra.Q, 'TotalDamage', { rank: 5, stats: { ap: 100 } }), 230 + 70);
    close(spellValue(syndra.R, 'MaxDamageCalc', { rank: 2, stats: { ap: 100 } }), 7 * (120 + 20));
    close(spellValue(syndra.W, 'PassiveBonusDamage', { rank: 5, stats: { ap: 100 } }), 255 * (0.12 + 0.02), 0.05);
    close(spellValue(orianna.R, 'TotalDamage', { rank: 3, stats: { ap: 200 } }), 475 + 220);
    close(spellValue(orianna.passive, 'TotalDamage', { level: 11, stats: { ap: 100 } }), 10 + 40 * 10 / 17 + 15);
    assert.equal(spellValue(syndra.passive, 'ManaPerProc', { level: 11 }), 20 + 5 * 4 + 4 * 6 + 15, 'Level-Stufen');
    assert.equal(byLevelBreakpoints({ mLevel1Value: 1, mBreakpoints: [{ mLevel: 11, mAdditionalBonusAtThisLevel: 1 }] }, 11), 2);
    assert.throws(() => spellValue({ calcs: { X: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'Unknown' }] } }, values: {} }, 'X'), /Unsupported/, 'unbekannte Bausteine werfen');
    assert.deepEqual(ranksAt(11, 'QWE'), { Q: 5, W: 3, E: 1, R: 2 });
    assert.equal(cdPatch('16.23.1'), '16.23');

    // Daten verkleinern
    const bin = {
      'Characters/Test/CharacterRecords/Root': { spellNames: ['TQ/TQ', 'TW/TW', 'TE/TE', 'TR/TR'], mAbilities: ['Characters/Test/Spells/TestPassiveAbility'] },
      'Characters/Test/Spells/TQ/TQ': { mSpell: { cooldownTime: [5, 5], DataValues: [{ name: 'BaseDamage', values: [0, 50] }], mSpellCalculations: { D: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'NamedDataValueCalculationPart', mDataValue: 'BaseDamage' }] } } } },
      'Characters/Test/Spells/TestPassiveAbility/TestPassive': { mSpell: { DataValues: [] } },
    };
    const kitT = normalizeKit(bin, 'Test');
    assert.equal(spellValue(kitT.Q, 'D', { rank: 1 }), 50);
    assert.equal(kitT.passive.key, 'TestPassive');
    assert.equal(normalizeItems({ 'Items/1': { mFlatMagicDamageMod: 20, mDataValues: [{ mName: 'X', mValue: 3 }] } }, [1, 2])[1].stats.ap, 20);

    // Werte und Magieresistenz
    close(casterStats([IT[3089], IT[6655]]).ap, 230 * 1.3, 0.001);
    close(casterStats([IT[3135], IT[3135]]).pctPen, 1 - 0.6 * 0.6, 0.001);
    assert.equal(effectiveMr(50, { flatPen: 12, pctPen: 0 }), 38);
    assert.equal(effectiveMr(10, { flatPen: 15 }), 0, 'Durchdringung senkt nicht unter 0');
    close(mrMultiplier(50), 100 / 150);
    close(cooldownWithHaste(10, 100), 5);

    // Item-Modelle (Werte aus den Spieldaten: Luden 75 + 5 % AP, 6 Echos, Rest 20 %; Blackfire 20 + 2 % AP/s über 3 s)
    const dummy1 = [{ hp: 1e9, mr: 0 }];
    const lud = simulate({ kit: syndra, combo: COMBOS.Syndra, level: 11, items: [IT[6655]], targets: dummy1, only: 'Q' });
    close(lud.bySource[LUDEN], (75 + 0.05 * 100) * 2, 1);
    const lud3 = simulate({ kit: syndra, combo: COMBOS.Syndra, level: 11, items: [IT[6655]], targets: [...dummy1, ...dummy1, ...dummy1], only: 'Q' });
    close(lud3.bySource[LUDEN], 80 * 3 + 80 * 0.2 * 3, 1);
    const bf = simulate({ kit: syndra, combo: COMBOS.Syndra, level: 11, items: [IT[2503]], targets: dummy1, only: 'Q' });
    close(bf.bySource['Blackfire Torch'], 6 * 0.5 * (20 + 0.02 * 80 * 1.04), 1);
    const big = [{ hp: 1700, mr: 50 }];
    const ssQ = simulate({ kit: syndra, combo: COMBOS.Syndra, level: 11, items: [IT[4646]], targets: big, only: 'Q' });
    assert.ok(!ssQ.bySource.Stormsurge, 'Q allein schafft keine 25 % -> kein Squall');
    const ssR = simulate({ kit: syndra, combo: COMBOS.Syndra, level: 11, items: [IT[4646]], targets: big, only: 'R' });
    close(ssR.bySource.Stormsurge, (125 + 0.1 * 90) * (100 / (100 + 35)), 1);

    // Bild 1 des Nutzers: Stormsurge gegen Shadowflame, Syndra Level 11, Ziel 1700 HP / 50 MR
    const s1 = compareItems({ kit: syndra, combo: COMBOS.Syndra, level: 11, baseItems: [IT[3020], IT[1058]],
      a: { item: IT[4646], name: 'Stormsurge', gold: 2800 }, b: { item: IT[4645], name: 'Shadowflame', gold: 3200 } });
    const sc1 = Object.fromEntries(s1.scenarios.map((x) => [x.key, x]));
    assert.equal(sc1.instance_r.winner, 'a', 'eine große Schadensinstanz: Stormsurge vorn (Squall)');
    assert.equal(sc1.combo_1t.winner, 'a', 'voller Combo: Stormsurge knapp vorn');
    assert.ok(sc1.combo_1t.damage.diffPct < 10);
    assert.deepEqual([sc1.combo_1t.kill.a, sc1.combo_1t.kill.b], [false, false], '1700/50 überlebt beide');
    const squishy1 = s1.breakpoints.find((x) => x.profile === 'squishy');
    assert.deepEqual([squishy1.comboKillsA, squishy1.comboKillsB], [true, true], '1500/30 stirbt bei beiden');
    assert.ok(sc1.combo_1t.itemDamage.a > 80 && sc1.combo_1t.itemDamage.a < 160, 'Squall-Schaden');
    assert.ok(sc1.combo_1t.itemDamage.b > 0 && sc1.combo_1t.itemDamage.b < 60, 'Shadowflame-Krit bringt wenig');
    assert.ok(s1.warnings.some((w) => w.code === 'crit_low'));
    assert.equal(s1.gold.diff, -400);

    // Bild 2 des Nutzers: Luden's gegen Blackfire, Orianna Level 13, mehrere Ziele und Pausen
    const s2 = compareItems({ kit: orianna, combo: COMBOS.Orianna, level: 13, baseItems: [IT[3020], IT[1058]],
      a: { item: IT[6655], name: LUDEN, gold: 2750 }, b: { item: IT[2503], name: 'Blackfire Torch', gold: 2800 } });
    const sc2 = Object.fromEntries(s2.scenarios.map((x) => [x.key, x.winner]));
    assert.equal(sc2.rot1_2t, 'a', '1 Rotation, 2 Ziele: Luden');
    assert.equal(sc2.rot3_2t_break0, 'b', '3 Rotationen ohne Pause: Blackfire');
    assert.notEqual(sc2.rot3_2t_break6, 'b', '6 s Pause: Blackfire verliert den Vorsprung');
    assert.equal(sc2.rot3_2t_break12, 'a', '12 s Pause: Luden');
    assert.equal(sc2.rot1_4t, 'tie', '1 Rotation, 4 Ziele: praktisch gleich (im Bild 17 Schaden Unterschied)');
    assert.equal(sc2.rot2_4t, 'b', '2 Rotationen, 4 Ziele: Blackfire');
    assert.ok(s2.winsWhen.a.length && s2.winsWhen.b.length);
    assert.deepEqual(Object.keys(s2).sort(), ['breakpoints', 'champion', 'context', 'damageProfile', 'gold', 'items', 'patch', 'position', 'scenarios', 'teamfight', 'version', 'vsEnemies', 'warnings', 'winsWhen'].sort());
    assert.equal(s2.vsEnemies, null, 'ohne Gegner keine Gegner-Rechnung');
  }

  // ================= Deeper Item Thinking: Phase 1 (mehr Magier, Items, Runen) =================
  {
    const { simulate } = require('../src/theorycraft/sim');
    const { COMBOS } = require('../src/theorycraft/combos');
    const { casterStats } = require('../src/theorycraft/stats');
    const { parseRunes, byLevel, RUNE } = require('../src/theorycraft/runes');
    const { spellValue } = require('../src/theorycraft/calc');
    const { fillCooldowns } = require('../src/theorycraft/gamedata');
    const { compareItems } = require('../src/theorycraft/compare');
    const IT = require('./fixtures/theorycraft/items.json');
    const runeData = parseRunes(require('./fixtures/theorycraft/perks.json'));
    const kitOf = (name) => require(`./fixtures/theorycraft/${name.toLowerCase()}.json`);
    const close = (a, b, eps = 1) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
    const dummy = (n = 1, mr = 0) => Array.from({ length: n }, () => ({ hp: 1700, mr, immortal: true }));

    // jedes Combo-Skript rechnet auf mehreren Leveln, jede Fähigkeit trifft mit Schaden > 0
    for (const name of Object.keys(COMBOS)) {
      for (const level of [6, 11, 16]) {
        const r = simulate({ kit: kitOf(name), combo: COMBOS[name], level, items: [IT[3020]], targets: dummy() });
        assert.ok(Number.isFinite(r.total) && r.total > 0, `${name} Level ${level}`);
        // jeder Schritt mit Schaden taucht unter seinem Namen auf (Puppe fällt nie unter 50 %: belowHp-Schritte ausgenommen)
        const steps = COMBOS[name].steps.filter((s) => !s.noDamage && !s.belowHp && (s.slot === 'auto' || s.slot === 'passive' || r.ranks[s.slot] > 0));
        for (const s of steps) {
          const key = s.slot === 'auto' ? 'Attacks' : s.label || s.slot;
          assert.ok(r.bySource[key] > 0, `${name} ${key} trifft auf Level ${level}`);
        }
      }
    }
    assert.equal(kitOf('Lux').Q.cooldownSource, 'ddragon', 'fehlende Abklingzeit aus Data Dragon');
    assert.deepEqual(fillCooldowns({ Q: { cooldown: null } }, { spells: [{ cooldown: [9, 8] }] }).Q.cooldown, [0, 9, 8]);

    // Mechaniken einzelner Champions
    const veigar = kitOf('Veigar');
    const fullR = simulate({ kit: veigar, combo: COMBOS.Veigar, level: 11, targets: [{ hp: 3000, mr: 0 }], only: 'R' });
    const lowR = simulate({ kit: veigar, combo: COMBOS.Veigar, level: 11, targets: [{ hp: 3000, current: 1000, mr: 0 }], only: 'R' });
    close(lowR.bySource.R, fullR.bySource.R * 2, 2); // 66,7 % fehlendes Leben -> doppelter Schaden
    const malz = kitOf('Malzahar');
    const zone = simulate({ kit: malz, combo: COMBOS.Malzahar, level: 11, targets: dummy(), only: 'R' });
    const rRank = zone.ranks.R;
    const beam = spellValue(malz.R, 'TotalDamageTooltip', { rank: rRank, stats: { ap: 0 } });
    close(zone.bySource.R, beam + (malz.R.values.MaxHealthDamage[rRank] / 100) * 1700 * 5, 2);
    const xer = kitOf('Xerath');
    const xr = simulate({ kit: xer, combo: COMBOS.Xerath, level: 11, targets: dummy(), only: 'R' });
    const shots = xer.R.values.NumberOfShots[xr.ranks.R];
    const per = spellValue(xer.R, 'TooltipTotalDamage', { rank: xr.ranks.R, stats: { ap: 0 } });
    const ramp = spellValue(xer.R, 'RampDamageCalc', { rank: xr.ranks.R, stats: { ap: 0 } });
    close(xr.bySource.R, shots * per + ramp * (shots * (shots - 1)) / 2, 2);
    const vik = simulate({ kit: kitOf('Viktor'), combo: COMBOS.Viktor, level: 11, targets: dummy(), only: 'R' });
    const vk = kitOf('Viktor').R;
    close(vik.bySource.R, spellValue(vk, 'InitialBurstDamage', { rank: vik.ranks.R }) + 6 * spellValue(vk, 'SubsequentBurstDamage', { rank: vik.ranks.R }), 2);

    // Items aus Phase 1
    const syn = kitOf('Syndra');
    const one = (items, extra = {}) => simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items, targets: dummy(), only: 'Q', ...extra });
    const lia = one([IT[6653]]).bySource["Liandry's Torment"]; // Brand 2 % max. HP pro Sekunde, 3 s, plus bis zu 6 % Verstärkung im Kampf
    assert.ok(lia >= 6 * 0.5 * 0.02 * 1700 && lia <= 6 * 0.5 * 0.02 * 1700 * 1.06 + 1, String(lia));
    assert.ok(one([IT[4636]]).bySource['Night Harvester'] > 0);
    close(casterStats([IT[3003], IT[6655]]).ap, 70 + 100 + 0.01 * 1200, 0.01); // Archangel's: 1 % des Bonus-Manas
    close(casterStats([IT[4633]]).ap, 70 + 0.02 * 350, 0.01); // Riftmaker: 2 % des Bonus-Lebens
    const mal = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [IT[3118]], targets: [{ hp: 5000, mr: 60 }], only: 'R' });
    assert.ok(mal.bySource.Malignance > 0, 'Malignance-Fläche nach R');
    const noMal = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [{ ...IT[3118], id: 1 }], targets: [{ hp: 5000, mr: 60 }], only: 'R' });
    assert.ok(mal.bySource.R > noMal.bySource.R, 'Malignance senkt die MR (spätere Kugeln treffen härter)');
    const belt = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [IT[3152]], targets: dummy() });
    close(belt.bySource['Hextech Rocketbelt'], 135 + 0.15 * 60, 1);

    // Runen: Werte aus dem Beschreibungstext des Patches
    assert.deepEqual(Object.keys(runeData).map(Number).sort(), [5008, 8112, 8128, 8229, 8237, 8369].sort((a, b) => a - b));
    assert.equal(parseRunes([{ id: 8112, longDesc: 'Damage: lots of damage' }])[8112], undefined, 'unlesbarer Text -> nicht modelliert');
    close(byLevel(70, 240, 11), 70 + 170 * 10 / 17, 0.001);
    const withRunes = (keystone, extra = {}) => simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [IT[6655]], targets: dummy(), runes: { keystone, data: runeData, ...extra } });
    const ele = withRunes(RUNE.ELECTROCUTE);
    close(ele.bySource.Electrocute, byLevel(70, 240, 11) + 0.05 * 100, 1);
    const comet = withRunes(RUNE.COMET, { cometDistance: 1 });
    close(comet.bySource['Arcane Comet'], (byLevel(15, 100, 11) + 0.05 * 100) * 2, 1);
    const harvest = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [IT[6655]], targets: [{ hp: 1500, mr: 0 }], runes: { keystone: RUNE.HARVEST, data: runeData, souls: 4 } });
    close(harvest.bySource['Dark Harvest'], 30 + 11 * 4 + 0.05 * 100, 1);
    const fs1 = withRunes(RUNE.FIRST_STRIKE);
    assert.ok(fs1.bySource['First Strike'] > 0 && fs1.bySource['First Strike'] < fs1.total * 0.08);
    const shards = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, items: [], targets: dummy(), runes: { shards: 2, data: runeData } });
    assert.equal(shards.stats.ap, 18, '2 × Adaptive Force = 18 AP');
    const scorch = simulate({ kit: syn, combo: COMBOS.Syndra, level: 11, targets: dummy(), runes: { secondary: [RUNE.SCORCH], data: runeData } });
    close(scorch.bySource.Scorch, byLevel(20, 40, 11), 0.5);

    // Vergleich reicht Runen durch und nennt sie in den Annahmen
    const cmp = compareItems({ kit: kitOf('Xerath'), combo: COMBOS.Xerath, level: 11, baseItems: [IT[3020]], runes: { keystone: RUNE.COMET, shards: 2, data: runeData },
      a: { item: IT[6655], name: "Luden's Echo", gold: 2750 }, b: { item: IT[4646], name: 'Stormsurge', gold: 2800 } });
    assert.equal(cmp.context.runes.keystone, RUNE.COMET);
    assert.ok(cmp.context.assumptions.includes('keystone procs as soon as possible'));
    assert.equal(cmp.scenarios.length, 9);
  }

  // ================= Deeper Item Thinking: Phase 2 (Champion-Seite, Texte) =================
  {
    const { deepView, slotsFrom, runesFrom, normalizeSelection, neededItems, supported } = require('../src/theorycraft/deep');
    const { explain } = require('../src/theorycraft/explain');
    const { compareItems } = require('../src/theorycraft/compare');
    const { COMBOS } = require('../src/theorycraft/combos');
    const { parseRunes, RUNE } = require('../src/theorycraft/runes');
    const IT = require('./fixtures/theorycraft/items.json');
    const runeData = parseRunes(require('./fixtures/theorycraft/perks.json'));
    const orianna = require('./fixtures/theorycraft/orianna.json');
    const champ = { id: 61, name: 'Orianna', ddId: 'Orianna' };
    const o = (id, name, gold, min) => ({ id, name, icon: `i/${id}.png`, gold, min, pr: 10 });
    const order = {
      steps: [
        { key: 'item1', label: '1st item', options: [o(6655, "Luden's Echo", 2750, 11), o(2503, 'Blackfire Torch', 2800, 12), o(4646, 'Stormsurge', 2800, 12)] },
        { key: 'item2', label: '2nd item', options: [o(4645, 'Shadowflame', 3200, 21), o(3089, "Rabadon's Deathcap", 3600, 22)] },
        { key: 'item3', label: '3rd item', options: [o(3157, "Zhonya's Hourglass", 3250, 27)] },
      ],
      boots: [o(3020, "Sorcerer's Shoes", 1100, 14)],
    };

    // Build-Schritte: nur Schritte mit mindestens zwei Kandidaten, Item-Status für die Anzeige
    const slots = slotsFrom(order);
    assert.deepEqual(slots.map((s) => s.index), [0, 1], '3. Item hat nur eine Option');
    assert.equal(slots[0].options[0].model, 'modeled', "Luden's Passiv ist modelliert");
    assert.equal(slots[1].options[1].model, 'stats', 'Rabadon zählt nur mit Werten');
    assert.equal(slotsFrom(null).length, 0);
    assert.equal(supported(champ), true);
    assert.equal(supported({ id: 1, name: 'Garen', ddId: 'Garen' }), false);

    // Auswahl: Standardwerte, ungültige Werte ersetzt, A und B nie gleich
    assert.deepEqual(normalizeSelection(slots, {}), { slot: 0, a: 6655, b: 2503, level: 9 });
    assert.deepEqual(normalizeSelection(slots, { slot: 1 }), { slot: 1, a: 4645, b: 3089, level: 11 });
    assert.deepEqual(normalizeSelection(slots, { slot: 0, a: 4646, b: 4646, level: 12 }), { slot: 0, a: 4646, b: 6655, level: 9 });
    assert.deepEqual(normalizeSelection(slots, { slot: 7, a: 999, b: 2503, level: 16 }), { slot: 0, a: 6655, b: 2503, level: 16 });
    assert.equal(normalizeSelection([], {}), null);

    // Stiefel zählen nur, wenn sie meist vor dem verglichenen Item fertig sind
    const sel0 = normalizeSelection(slots, {});
    assert.deepEqual(neededItems(order, slots, sel0), { base: [], candidates: [6655, 2503, 4646] }, 'Stiefel (min 14) nach 1. Item (min 11)');
    assert.deepEqual(neededItems(order, slots, normalizeSelection(slots, { slot: 1 })).base, [3020, 6655], 'Stiefel und meistgebautes 1. Item davor');
    const early = { ...order, boots: [o(3020, "Sorcerer's Shoes", 1100, 9)] };
    assert.deepEqual(neededItems(early, slots, sel0).base, [3020], 'früh gekaufte Stiefel zählen beim 1. Item');
    const noMin = { ...order, boots: [{ id: 3020, name: "Sorcerer's Shoes" }] };
    assert.deepEqual(neededItems(noMin, slots, sel0).base, [], 'ohne Kaufminute: Stiefel erst ab dem 2. Item');
    assert.deepEqual(neededItems(noMin, slots, normalizeSelection(slots, { slot: 1 })).base, [3020, 6655]);

    // Runen von der Runen-Seite: Keystone, Scorch, Adaptive-Force-Splitter; unbekannter Keystone wird gemeldet
    const page = { perkIds: [RUNE.COMET, 8226, 8210, RUNE.SCORCH, 8473, 8463, RUNE.ADAPTIVE, RUNE.ADAPTIVE, 5011] };
    const rp = runesFrom(page, runeData);
    assert.equal(rp.keystone, RUNE.COMET);
    assert.deepEqual(rp.secondary, [RUNE.SCORCH]);
    assert.equal(rp.shards, 2);
    assert.equal(rp.unmodeledKeystone, null);
    assert.equal(runesFrom({ perkIds: [8010, 9111] }, runeData).unmodeledKeystone, 8010, 'Conqueror ist nicht modelliert');
    assert.equal(runesFrom(null, runeData), null);

    // Zustände der Ansicht
    const base = { champ, order, runePage: page, priority: 'QWE', runeData };
    assert.equal(deepView({ champ: { id: 86, name: 'Garen', ddId: 'Garen' } }).state, 'unsupported');
    assert.ok(deepView({ champ: { id: 86, name: 'Garen', ddId: 'Garen' } }).supportedChampions.includes('Orianna'));
    assert.equal(deepView({ ...base, order: { steps: [] } }).state, 'no-options');
    assert.equal(deepView({ ...base, kit: undefined, itemData: IT }).state, 'loading');
    assert.equal(deepView({ ...base, kit: orianna, itemData: null }).state, 'no-data');
    assert.equal(deepView({ ...base, kit: orianna, itemData: { 6655: IT[6655] } }).state, 'no-data', 'B fehlt');
    const v = deepView({ ...base, kit: orianna, itemData: IT, selection: {}, patch: '16.23' });
    assert.equal(v.state, 'ok');
    assert.deepEqual(v.baseItems, []);
    assert.deepEqual(v.runes, { keystone: RUNE.COMET, secondary: [RUNE.SCORCH], shards: 2 });
    assert.equal(v.result.scenarios.length, 9);
    assert.equal(v.result.context.level, 9);
    assert.ok(v.explanation.headline.length > 10);
    // Skill-Priorität vom Champion zählt: E zuerst ändert die Ränge
    const vE = deepView({ ...base, priority: 'EQW', kit: orianna, itemData: IT, selection: {} });
    assert.notEqual(vE.result.scenarios[0].damage.a, v.result.scenarios[0].damage.a, 'andere Skill-Reihenfolge, anderer Poke-Schaden');
    // Item mit nicht modelliertem Passiv: Hinweis oben
    const vRab = deepView({ ...base, kit: orianna, itemData: IT, selection: { slot: 1, a: 4645, b: 3089 } });
    assert.ok(!vRab.explanation.warnings.some((w) => w.includes('not modeled')), 'Rabadon ist reine Werte, kein Hinweis');
    const partialOrder = { ...order, steps: [{ ...order.steps[0], options: [o(6655, "Luden's Echo", 2750, 11), o(3115, "Nashor's Tooth", 2900, 12)] }] };
    const vNash = deepView({ ...base, order: partialOrder, kit: orianna, itemData: { ...IT, 3115: IT[3089] }, selection: {} });
    assert.match(vNash.explanation.warnings[0], /Nashor's Tooth: passive not modeled yet/);
    const vConq = deepView({ ...base, runePage: { perkIds: [8010] }, kit: orianna, itemData: IT, selection: {} });
    assert.ok(vConq.explanation.warnings.includes('Your keystone is not modeled yet and is left out.'));

    // Texte: jede Zahl kommt aus dem Vergleich
    const cmp = compareItems({ kit: orianna, combo: COMBOS.Orianna, level: 9, champion: champ, runes: { keystone: RUNE.COMET, shards: 1, data: runeData },
      a: { item: IT[6655], name: "Luden's Echo", gold: 2750, spikeMinute: 11 }, b: { item: IT[2503], name: 'Blackfire Torch', gold: 2800, spikeMinute: 12.4 } });
    const ex = explain(cmp);
    assert.deepEqual(ex.categories.map((c) => c.key), ['poke_vs_allin', 'targets', 'rhythm']);
    assert.ok(ex.categories.every((c) => c.points.length === 3));
    const poke = cmp.scenarios.find((s) => s.key === 'poke');
    const pokeText = ex.categories[0].points[0].text;
    assert.ok(pokeText.includes(Math.round(poke.damage.a).toLocaleString('en-US')) && pokeText.includes(Math.round(poke.damage.b).toLocaleString('en-US')), pokeText);
    assert.equal(ex.breakpoints.length, cmp.breakpoints.length);
    assert.ok(ex.gold.includes("Luden's Echo is 50 gold cheaper."));
    assert.ok(ex.gold.includes("Luden's Echo is usually finished 1 min earlier."));
    assert.deepEqual(ex.winsWhen.a, cmp.winsWhen.a.map((w) => w.text));
    const winsA = cmp.scenarios.filter((s) => s.winner === 'a').length;
    if (winsA >= 7) assert.equal(ex.recommendation, 'a');
    assert.equal(ex.situational, ex.recommendation == null);

    // Fazit bei gemischtem Bild und bei Gleichstand (künstlicher Vergleich)
    const fake = (winners) => ({
      items: [{ name: 'A' }, { name: 'B' }],
      scenarios: ['poke', 'instance_r', 'combo_1t', 'rot1_2t', 'rot1_4t', 'rot2_4t', 'rot3_2t_break0', 'rot3_2t_break6', 'rot3_2t_break12'].map((key, i) => ({
        key, label: key, winner: winners[i], damage: { a: 100, b: 100, diffPct: winners[i] === 'tie' ? 0 : 5 },
      })),
      breakpoints: [], gold: { diff: 0, damagePer1000: {}, spikeMinute: {} }, winsWhen: { a: [], b: [] }, warnings: [],
    });
    const mixed = explain(fake(['a', 'a', 'a', 'b', 'b', 'b', 'b', 'a', 'a']));
    assert.equal(mixed.headline, 'A for burst and poke, B for teamfights, B for long fights without breaks.');
    assert.equal(mixed.recommendation, null);
    assert.equal(mixed.situational, true);
    const even = explain(fake(Array(9).fill('tie')));
    assert.equal(even.headline, 'Both items deal about the same damage here; pick by stats and gold.');
    assert.equal(even.gold.length, 0);
    const allB = explain(fake(Array(9).fill('b')));
    assert.equal(allB.headline, 'B is the stronger item in almost every fight here.');
    assert.equal(allB.recommendation, 'b');
  }

  // ================= Deeper Item Thinking: Phase 3 (Champ Select, echte Gegner) =================
  {
    const { enemyProfile, teamLabel, healthShard } = require('../src/theorycraft/enemies');
    const { growth } = require('../src/theorycraft/stats');
    const { compareItems } = require('../src/theorycraft/compare');
    const { matchLine, tipLines, shortName } = require('../src/theorycraft/explain');
    const { deepMatch, matchNeeded, slotsFrom } = require('../src/theorycraft/deep');
    const { COMBOS } = require('../src/theorycraft/combos');
    const { parseRunes } = require('../src/theorycraft/runes');
    const IT = require('./fixtures/theorycraft/items.json');
    const runeData = parseRunes(require('./fixtures/theorycraft/perks.json'));
    const orianna = require('./fixtures/theorycraft/orianna.json');
    const ch = (id, name, tags, hp, hpl, mr, mrl) => ({ id, name, tags, base: { hp, hpperlevel: hpl, mr, mrperlevel: mrl } });
    const zed = ch(238, 'Zed', ['Assassin'], 654, 99, 32, 2.05);
    const cait = ch(51, 'Caitlyn', ['Marksman'], 580, 107, 30, 1.3);
    const darius = ch(122, 'Darius', ['Fighter', 'Tank'], 652, 114, 32, 2.05);
    const malph = ch(54, 'Malphite', ['Tank', 'Fighter'], 665, 104, 28, 2.05);
    const lux = ch(99, 'Lux', ['Mage', 'Support'], 580, 99, 30, 1.3);

    // Profil: Grundwerte nach Level + Items nach Klasse + Lebens-Splitter
    const pz = enemyProfile(zed, { level: 11, items: 1 });
    assert.equal(pz.hp, Math.round(growth(654, 99, 11) + 30 + healthShard(11)));
    assert.equal(pz.mr, Math.round(growth(32, 2.05, 11)));
    assert.equal(pz.group, 'squishy');
    const pm = enemyProfile(malph, { level: 11, items: 2 });
    assert.equal(pm.mr, Math.round(growth(28, 2.05, 11) + 40), 'Tank: +20 MR pro Item');
    assert.ok(pm.hp > pz.hp + 700, 'Tank deutlich mehr Leben');
    assert.equal(healthShard(1), 10);
    assert.equal(healthShard(18), 180);
    assert.equal(enemyProfile({ id: 1, name: 'X', tags: ['Mage'] }, { level: 9 }), null, 'ohne Grundwerte (alter Cache) kein Profil');
    assert.equal(enemyProfile(ch(2, 'Y', ['Unknown'], 600, 100, 30, 1), { level: 9, items: 1 }).cls, 'Fighter', 'unbekannte Klasse');
    assert.equal(teamLabel([zed, cait, lux, darius, malph].map((c) => enemyProfile(c, { level: 9 }))), '3 squishies, 1 bruiser, 1 tank');
    assert.equal(teamLabel([enemyProfile(darius, { level: 9 })]), '1 bruiser');
    assert.equal(teamLabel([]), null);

    // Vergleich gegen echte Gegner: jeder einzeln (voller Combo) und Teamfight gegen alle
    const enemies = [zed, cait, lux, darius, malph].map((c) => enemyProfile(c, { level: 13, items: 2 }));
    const cmp = compareItems({ kit: orianna, combo: COMBOS.Orianna, level: 13, baseItems: [IT[3020], IT[6655]], enemies,
      a: { item: IT[4645], name: 'Shadowflame', gold: 3200 }, b: { item: IT[3089], name: "Rabadon's Deathcap", gold: 3600 } });
    assert.equal(cmp.vsEnemies.length, 5);
    assert.deepEqual(cmp.vsEnemies.map((e) => e.label), ['Zed', 'Caitlyn', 'Lux', 'Darius', 'Malphite']);
    const vz = cmp.vsEnemies[0];
    assert.equal(vz.comboKillsA, vz.hpLeftA === 0);
    assert.ok(cmp.vsEnemies[4].hpLeftA >= cmp.vsEnemies[0].hpLeftA, 'Tank überlebt eher als Zed');
    assert.equal(cmp.teamfight.targets, 5);
    assert.ok(cmp.teamfight.damage.a > 0 && cmp.teamfight.damage.b > 0);
    assert.ok(['a', 'b', 'tie'].includes(cmp.teamfight.winner));
    assert.equal(cmp.context.enemyItems, 2);

    // Zeile für die Champ Select
    const ml = matchLine(cmp);
    assert.ok(['a', 'b', null].includes(ml.pick));
    assert.deepEqual(ml.kills.a, cmp.vsEnemies.filter((e) => e.comboKillsA).map((e) => e.label));
    assert.match(ml.text, /5-target teamfight/);
    assert.equal(matchLine({ ...cmp, vsEnemies: null }), null, 'ohne Gegner keine Zeile');
    assert.equal(shortName("Rabadon's Deathcap"), "Rabadon's");
    assert.equal(shortName('Blackfire Torch'), 'Blackfire Torch');
    // künstlich: A tötet mehr und gewinnt den Teamfight -> A empfohlen, A-Name entfällt im Satz
    const fake = {
      ...cmp,
      scenarios: cmp.scenarios.map((s) => ({ ...s, winner: 'tie' })),
      items: [{ name: "Luden's Echo" }, { name: 'Blackfire Torch' }],
      vsEnemies: [{ label: 'Zed', comboKillsA: true, comboKillsB: false }, { label: 'Lux', comboKillsA: true, comboKillsB: true }, { label: 'Malphite', comboKillsA: false, comboKillsB: false }],
      teamfight: { targets: 3, winner: 'a', damage: { diffPct: 6 } },
    };
    const fl = matchLine(fake);
    assert.equal(fl.pick, 'a');
    assert.match(fl.text, /kills Zed and Lux with the full combo, Blackfire Torch only Lux · \+6% in a 3-target teamfight$/);
    assert.ok(!/Luden's kills/.test(fl.text), 'empfohlenes Item steht fett davor, nicht im Satz');
    const none = matchLine({ ...fake, vsEnemies: [{ label: 'Malphite', comboKillsA: false, comboKillsB: false }], teamfight: { targets: 1, winner: 'tie', damage: { diffPct: 0 } } });
    assert.match(none.text, /no solo kill with either · even in a 1-target teamfight/);

    // Hover-Zeile
    const tl = tipLines(cmp);
    assert.match(tl.a, /^vs Rabadon's Deathcap: [+−±][\d.]+% poke, [+−±][\d.]+% all-in, [+−±][\d.]+% teamfights$/);
    assert.match(tl.b, /^vs Shadowflame: /);
    const poke = cmp.scenarios.find((s) => s.key === 'poke');
    if (poke.winner === 'a') assert.ok(tl.a.includes('+') && tl.b.includes('−'));

    // Ansicht für die Champ Select
    const o = (id, name, gold, min) => ({ id, name, icon: `i/${id}.png`, gold, min });
    const order = {
      steps: [
        { key: 'item1', label: '1st item', options: [o(6655, "Luden's Echo", 2750, 11), o(2503, 'Blackfire Torch', 2800, 12)] },
        { key: 'item2', label: '2nd item', options: [o(4645, 'Shadowflame', 3200, 21), o(3089, "Rabadon's Deathcap", 3600, 22)] },
      ],
      boots: [o(3020, "Sorcerer's Shoes", 1100, 14)],
    };
    const champ = { id: 61, name: 'Orianna', ddId: 'Orianna' };
    assert.deepEqual(matchNeeded(order, slotsFrom(order)).sort(), [2503, 3020, 3089, 4645, 6655].sort());
    const base = { champ, order, priority: 'QWE', runeData, kit: orianna, itemData: IT };
    assert.equal(deepMatch({ ...base, champ: { id: 86, name: 'Garen', ddId: 'Garen' } }).state, 'unsupported');
    assert.equal(deepMatch({ ...base, kit: undefined }).state, 'loading');
    assert.equal(deepMatch({ ...base, itemData: null }).state, 'no-data');
    assert.equal(deepMatch({ ...base, order: { steps: [] } }).state, 'no-options');
    const dm = deepMatch({ ...base, enemyChamps: [zed, cait, darius] });
    assert.equal(dm.state, 'ok');
    assert.equal(dm.team, '2 squishies, 1 bruiser');
    assert.equal(dm.enemiesKnown, 3);
    assert.deepEqual(dm.rows.map((r) => [r.slot, r.level, r.enemyItems]), [[0, 9, 1], [1, 11, 2]], 'Gegner mit so vielen Items wie du');
    assert.ok(dm.rows.every((r) => r.text && r.tips.a.startsWith('vs ') && r.kills));
    // ohne bekannte Gegner: allgemeines Fazit statt Gegner-Zeile
    const blind = deepMatch(base);
    assert.equal(blind.enemiesKnown, 0);
    assert.equal(blind.team, null);
    assert.ok(blind.rows.every((r) => r.kills === null && r.text.length > 10));
  }

  // ================= Deeper Item Thinking: Phase 5 (Assassinen, physischer Schaden) =================
  {
    const { simulate } = require('../src/theorycraft/sim');
    const { COMBOS } = require('../src/theorycraft/combos');
    const { spellValue, evaluate } = require('../src/theorycraft/calc');
    const { casterStats, effectiveArmor, mrMultiplier, growth, championBase } = require('../src/theorycraft/stats');
    const { compareItems } = require('../src/theorycraft/compare');
    const { explain } = require('../src/theorycraft/explain');
    const { enemyProfile } = require('../src/theorycraft/enemies');
    const { parseRunes, RUNE } = require('../src/theorycraft/runes');
    const IT = require('./fixtures/theorycraft/items.json');
    const runeData = parseRunes(require('./fixtures/theorycraft/perks.json'));
    const kitOf = (name) => require(`./fixtures/theorycraft/${name.toLowerCase()}.json`);
    const close = (a, b, eps = 1) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
    const zed = kitOf('Zed');
    const one = (o = {}) => [{ hp: 1e6, mr: 0, armor: 0, immortal: true, ...o }];

    // Grundwerte aus der Champion-Datei
    assert.equal(zed.base.ad, 63);
    close(championBase(zed, 11).ad, growth(63, 3.4, 11), 1e-3);
    // AD-Items: Werte und Lethality aus den Datenwerten
    assert.equal(IT[6699].stats.ad, 55);
    assert.equal(IT[6699].stats.lethality, 10);
    close(IT[6694].stats.armorPenPct, 0.35, 1e-3);
    const st = casterStats([IT[6699], IT[6694]], { baseAd: 100 });
    assert.equal(st.bonusAd, 100);
    assert.equal(st.ad, 200);
    assert.equal(st.lethality, 25);
    // Rüstung: erst %, dann Lethality, nie unter 0
    assert.equal(effectiveArmor(100, { armorPenPct: 0.35, lethality: 25 }), 40);
    assert.equal(effectiveArmor(20, { lethality: 30 }), 0);

    // neue Formel-Bausteine
    const khz = kitOf('Khazix');
    assert.deepEqual(khz.Q.effects[0].slice(1, 6), [80, 105, 130, 155, 180], 'Effect Amounts gelesen');
    close(spellValue(khz.Q, 'BaseDamage', { rank: 3, stats: { bonus_ad: 100 } }), 130 + 1.05 * 100, 1e-3);
    close(spellValue(khz.Q, 'IsoDamage', { rank: 3, stats: { bonus_ad: 100 } }), (130 + 105) * 2.1, 1e-3);
    close(spellValue(khz.passive, 'TotalDamage', { level: 1, stats: { bonus_ad: 0 } }), 15, 1e-3); // Liste ab Level 1
    const byLevelList = { calcs: { X: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'ByCharLevelFormulaCalculationPart', values: [0, 68, 72, 76] }] } }, values: {} };
    assert.equal(spellValue(byLevelList, 'X', { level: 2 }), 72, 'Liste mit ungenutzter 0: Index = Level');
    // Zeds Passiv: % max. Leben des Ziels über eine verwiesene Unterformel (Level 11: 7,5 %)
    close(spellValue(zed.passive, 'TotalDamage', { level: 11, stats: { target: { maxHp: 2000 } } }), 150, 1e-3);
    assert.throws(() => evaluate({ X: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'EffectValueCalculationPart', mEffectIndex: 9 }] } }, 'X', { values: {}, effects: [] }), /effect value/);

    // physischer Schaden mit Rüstung und Lethality
    const autoOnly = { main: 'Q', priority: 'QWE', profile: 'ad', steps: [{ slot: 'auto', delay: 0 }] };
    const a0 = simulate({ kit: zed, combo: autoOnly, level: 1, items: [], targets: one() });
    assert.equal(a0.total, 63, 'Auto-Attack = AD');
    const a1 = simulate({ kit: zed, combo: autoOnly, level: 1, items: [], targets: one({ armor: 100 }) });
    assert.equal(a1.total, Math.round(63 / 2), '100 Rüstung halbiert');
    const a2 = simulate({ kit: zed, combo: autoOnly, level: 1, items: [IT[6694]], targets: one({ armor: 100 }) });
    close(a2.total, (63 + 45) * mrMultiplier(100 * 0.65 - 15), 1);
    // Adaptive Force wird bei AD-Champions zu AD (9 -> 5,4)
    const sh = simulate({ kit: zed, combo: autoOnly, level: 1, targets: one(), runes: { shards: 2, data: runeData } });
    close(sh.stats.ad, 63 + 10.8, 1);

    // Lich Bane: Spellblade nach einer Fähigkeit, einmal pro Abklingzeit
    const lb = kitOf('Leblanc');
    const sb = { main: 'Q', priority: 'QWE', steps: [{ slot: 'Q', calc: 'Damage', targets: 'one', delay: 0 }, { slot: 'auto', delay: 0.2 }, { slot: 'auto', delay: 0.6 }] };
    const lbr = simulate({ kit: lb, combo: sb, level: 9, items: [IT[3100]], targets: one() });
    close(lbr.bySource['Lich Bane'], 0.75 * championBase(lb, 9).ad + 0.45 * 100, 1);
    // Voltaic Cyclosword: einmal pro Kampf 8 % des aktuellen Lebens, dazu Lethality
    const vz = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, items: [IT[6699]], targets: [{ hp: 2000, mr: 30, armor: 0 }] });
    assert.ok(vz.bySource['Voltaic Cyclosword'] > 0 && vz.bySource['Voltaic Cyclosword'] < 160);
    // Zed R: Markierung platzt mit einem Anteil des Schadens in der Zwischenzeit
    const markOnly = { ...COMBOS.Zed, steps: COMBOS.Zed.steps.filter((s) => s.slot === 'R' && !s.from) };
    const withRest = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, targets: one() });
    const alone = simulate({ kit: zed, combo: markOnly, level: 11, targets: one() });
    assert.ok(withRest.bySource['R (Death Mark)'] > alone.bySource['R (Death Mark)'] + 100, 'Schaden während der Markierung verstärkt R');
    close(alone.total, championBase(zed, 11).ad, 1);
    // Zeds Passiv nur gegen Ziele unter 50 %
    const zLow = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, targets: [{ hp: 2000, current: 900, mr: 0, armor: 0 }] });
    assert.ok(zLow.bySource.Passive > 0);
    const zHigh = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, targets: one() });
    assert.equal(zHigh.bySource.Passive, undefined);

    // Kha'Zix: Isolation nur gegen ein einzelnes Ziel
    const iso = simulate({ kit: khz, combo: COMBOS.Khazix, level: 11, targets: one(), only: 'Q' });
    const pair = simulate({ kit: khz, combo: COMBOS.Khazix, level: 11, targets: [...one(), ...one()], only: 'Q' });
    close(iso.bySource.Q, pair.bySource.Q * 2.1, 2);
    // Diana R: mehr Schaden pro weiterem Champion
    const di = kitOf('Diana');
    const r1 = simulate({ kit: di, combo: COMBOS.Diana, level: 11, targets: one(), only: 'R' });
    const r3 = simulate({ kit: di, combo: COMBOS.Diana, level: 11, targets: [...one(), ...one(), ...one()], only: 'R' });
    close(r3.bySource.R / 3 - r1.bySource.R, 2 * spellValue(di.R, 'RMultiHitAmplification', { rank: 2, stats: { ap: 0 } }), 1);
    // Evelynn W senkt die Magieresistenz prozentual
    const ev = kitOf('Evelynn');
    const noW = { ...COMBOS.Evelynn, steps: COMBOS.Evelynn.steps.filter((s) => s.slot !== 'W') };
    const withW = simulate({ kit: ev, combo: COMBOS.Evelynn, level: 11, targets: one({ mr: 100 }) });
    const withoutW = simulate({ kit: ev, combo: noW, level: 11, targets: one({ mr: 100 }) });
    assert.ok(withW.bySource.E > withoutW.bySource.E * 1.1);
    // Evelynn R: Krit unter 30 % Leben
    const evLow = simulate({ kit: ev, combo: COMBOS.Evelynn, level: 11, targets: [{ hp: 1e6, current: 2e5, mr: 0, immortal: true }], only: 'R' });
    const evHigh = simulate({ kit: ev, combo: COMBOS.Evelynn, level: 11, targets: one(), only: 'R' });
    close(evLow.bySource.R, evHigh.bySource.R * 2.4, 2);

    // Items gegen Rüstung und Leben
    const bc = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, items: [IT[3071]], targets: one({ armor: 100 }) });
    const noBc = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, items: [{ ...IT[3071], id: 1 }], targets: one({ armor: 100 }) });
    assert.ok(bc.total > noBc.total, 'Black Cleaver senkt die Rüstung');
    const col = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, items: [IT[6676]], targets: [{ hp: 1600, mr: 30, armor: 60 }] });
    if (col.targets[0].dead) assert.ok(col.bySource['The Collector'] >= 0);
    const ldrTank = simulate({ kit: zed, combo: autoOnly, level: 1, items: [IT[3036]], targets: one({ bonusHp: 1500 }) });
    close(ldrTank.bySource["Lord Dominik's Regards"], ldrTank.total - ldrTank.total / 1.15, 1);
    // Electrocute ist bei Zed physisch und zählt Angriffe
    const elec = simulate({ kit: zed, combo: COMBOS.Zed, level: 11, items: [IT[6699]], targets: one({ armor: 0, mr: 1000 }), runes: { keystone: RUNE.ELECTROCUTE, data: runeData } });
    assert.ok(elec.bySource.Electrocute > 100, 'MR 1000 bremst physischen Electrocute nicht');
    assert.equal(runeData[RUNE.ELECTROCUTE].adRatio, 0.1);

    // Vergleich: AD-Champions rechnen mit Rüstung, Texte nennen Rüstung
    const cmp = compareItems({ kit: zed, combo: COMBOS.Zed, level: 11, baseItems: [IT[3111]], a: { item: IT[6699], name: 'Voltaic Cyclosword', gold: 3000 }, b: { item: IT[2520], name: 'Bastionbreaker', gold: 3000 } });
    assert.equal(cmp.damageProfile, 'physical');
    assert.ok(cmp.context.assumptions.includes('1 Lethality = 1 armor penetration'));
    assert.ok(!cmp.context.assumptions.includes('no auto attacks'));
    assert.equal(cmp.breakpoints[0].armor, 60);
    assert.match(explain(cmp).breakpoints[0].text, /60 armor/);
    const mage = compareItems({ kit: kitOf('Syndra'), combo: COMBOS.Syndra, level: 11, a: { item: IT[6655], name: 'L' }, b: { item: IT[2503], name: 'B' } });
    assert.equal(mage.damageProfile, 'magic');
    assert.match(explain(mage).breakpoints[0].text, /30 MR/);
    // Gegnerprofil mit Rüstung
    const malph = enemyProfile({ id: 54, name: 'Malphite', tags: ['Tank'], base: { hp: 665, hpperlevel: 104, mr: 28, mrperlevel: 2.05, armor: 37, armorperlevel: 4.95 } }, { level: 11, items: 2 });
    assert.equal(malph.armor, Math.round(growth(37, 4.95, 11) + 60));
    assert.ok(malph.bonusHp >= 800);
  }

  // ================= Fähigkeiten (für die Gank-Bewertung) =================
  {
    const { abilityFacts, classify, parseCd } = require('../src/abilities');
    const lane = (n) => require(`./fixtures/lane/${n}.json`);
    const champ = (id, name, range) => ({ id, name, range });
    const facts = (n, c) => abilityFacts(lane(n), c);
    const ab = (f, key) => f.abilities.find((x) => x.key === key);

    assert.deepEqual(parseCd('26/23.5/21/18.5/16'), [0, 26, 23.5, 21, 18.5, 16]);
    assert.deepEqual(parseCd('0'), []);
    assert.deepEqual(parseCd(null), []);
    assert.deepEqual(classify('Darius sweeps up his enemies and pulls them to him.').cc, 'pull');

    const darius = facts('darius', champ(122, 'Darius', 175));
    assert.equal(darius.champ.ranged, false);
    assert.equal(ab(darius, 'E').cc, 'pull');
    assert.ok(ab(darius, 'E').tags.includes('cc'));
    assert.equal(ab(darius, 'E').range, 535);
    assert.equal(ab(darius, 'E').cd[1], 26);
    assert.ok(ab(darius, 'R').tags.includes('dash'), 'Darius R: leaps');
    assert.equal(ab(darius, 'Q').range, null, 'Reichweite 1 = keine');

    const ahri = facts('ahri', champ(103, 'Ahri', 550));
    assert.equal(ahri.champ.ranged, true);
    assert.equal(ab(ahri, 'E').cc, 'charm');
    assert.ok(ab(ahri, 'R').tags.includes('dash'));
    assert.ok(ab(ahri, 'Q').tags.includes('poke'), 'Q 970 Reichweite mit Schaden');
    assert.equal(ab(ahri, 'Q').cc, null, '"pulls back her orb" ist kein Pull');
    assert.ok(ab(ahri, 'E').icon.endsWith('.png'));

    const zed = facts('zed', champ(238, 'Zed', 125));
    assert.ok(ab(zed, 'W').tags.includes('dash'), 'Zed W: Schatten-Tausch');
    assert.ok(ab(zed, 'R').tags.includes('untargetable'));
    assert.ok(facts('yasuo', champ(157, 'Yasuo', 175)).abilities.find((x) => x.key === 'W').tags.includes('block'));
    assert.ok(ab(facts('vladimir', champ(8, 'Vladimir', 450)), 'W').tags.includes('untargetable'));
    assert.ok(ab(facts('vladimir', champ(8, 'Vladimir', 450)), 'Q').tags.includes('heal'));
    assert.ok(ab(facts('kayle', champ(10, 'Kayle', 175)), 'R').tags.includes('untargetable'));
    const sion = facts('sion', champ(14, 'Sion', 175));
    assert.equal(ab(sion, 'Q').range, null, 'Platzhalter-Reichweite 10000');
    assert.ok(ab(sion, 'W').tags.includes('shield'));
    assert.equal(ab(facts('twistedfate', champ(4, 'Twisted Fate', 525)), 'E').cd.length, 0, 'keine Abklingzeit');
    assert.ok(!ab(facts('olaf', champ(2, 'Olaf', 125)), 'E').tags.includes('cc'), 'Olaf E: kein Kontrolleffekt');
  }

  // ================= Jungle: Gank-Bewertung pro Lane =================
  {
    const { abilityFacts } = require('../src/abilities');
    const { gankRatings } = require('../src/ganks');
    const C = {
      ekko: { id: 245, name: 'Ekko', range: 125 }, yasuo: { id: 157, name: 'Yasuo', range: 175 }, darius: { id: 122, name: 'Darius', range: 175 },
      syndra: { id: 134, name: 'Syndra', range: 550 }, ahri: { id: 103, name: 'Ahri', range: 550 }, zed: { id: 238, name: 'Zed', range: 125 },
      olaf: { id: 2, name: 'Olaf', range: 125 },
    };
    const F = (n) => abilityFacts(require(`./fixtures/lane/${n}.json`), C[n]);
    const rate = (lane, me = 'ekko') => gankRatings({ me: F(me), lanes: [lane] })[0];

    const top = rate({ pos: 'top', allies: [F('darius')], enemies: [F('yasuo')], early: 'even' });
    assert.equal(top.verdict, 'skip', 'Yasuo E fast ohne Abklingzeit');
    assert.match(top.text, /Sweeping Blade/);
    assert.equal(top.score, -2);

    const mid = rate({ pos: 'middle', allies: [F('ahri')], enemies: [F('syndra')], early: 'even' });
    assert.equal(mid.verdict, 'good');
    assert.match(mid.text, /no escape/);
    assert.match(mid.text, /Charm/, 'Vorbereitung durch Ahris E');

    const zed = rate({ pos: 'middle', allies: [F('ahri')], enemies: [F('zed')], early: 'even' });
    assert.match(zed.text, /Gank after Zed uses W \(Living Shadow\)[^.]*20 s at rank 1/);

    const early = rate({ pos: 'middle', allies: [F('ahri')], enemies: [F('zed')], early: 'pos' });
    assert.equal(early.score, zed.score + 1, 'früher Lane-Vorteil +1');
    const noCc = rate({ pos: 'top', allies: [], enemies: [F('syndra')], early: 'even' }, 'olaf');
    assert.match(noCc.text, /no CC on your side/);

    assert.equal(rate({ pos: 'bottom', allies: [F('ahri')], enemies: [], early: 'even' }).verdict, 'unknown');
    C.twistedfate = { id: 4, name: 'Twisted Fate', range: 525 };
    const tf = rate({ pos: 'middle', allies: [], enemies: [F('twistedfate')], early: 'even' });
    assert.match(tf.text, /Twisted Fate: no escape/, 'globaler Teleport (R) ist keine Flucht im Kampf');
    const dar = rate({ pos: 'top', allies: [], enemies: [F('darius')], early: 'even' });
    assert.match(dar.text, /Darius: no escape/, 'Sprung auf einen Gegner (Darius R) ist keine Flucht');
    assert.match(rate({ pos: 'middle', allies: [], enemies: [F('zed')], early: 'even' }).text, /R \(Death Mark\)/, 'Zed R bleibt: unverwundbar');
    const bot = rate({ pos: 'bottom', allies: [], enemies: [F('syndra'), F('zed')], early: 'even' });
    assert.ok(bot.score <= -1, 'Fluchten beider Bot-Gegner zählen');
    for (const r of [top, mid, zed, noCc, bot]) assert.ok(!/undefined|NaN|null|\b0 s\b/.test(r.text), r.text);
  }

  // ================= Arena: Aufbereitung der op.gg-Daten =================
  {
    const { arenaView, normalizeArenaStatic, fillDesc } = require('../src/arena');
    const raw = require('./fixtures/arena/renata.json');
    const st = normalizeArenaStatic({
      cherry: require('./fixtures/arena/cherry-augments.json'),
      arena: require('./fixtures/arena/arena-en.json'),
      items: require('./fixtures/arena/items.json'),
    });
    const champs = { 145: { id: 145, name: "Kai'Sa", icon: 'k.png' }, 117: { id: 117, name: 'Lulu', icon: 'l.png' }, 875: { id: 875, name: 'Sett', icon: 's.png' } };
    const v = arenaView(raw, { ...st, champs, teammates: [875] });
    const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

    // Übersicht
    close(v.summary.avgPlace, 182613 / 54185, 0.001);
    close(v.summary.firstRate, (10795 / 54185) * 100, 0.05);
    close(v.summary.winRate, (28866 / 54185) * 100, 0.05);
    assert.equal(v.summary.games, 54185);
    // Tier wie in der Arena-Tierliste (op.gg-Stufe 2 = A, Rang 52)
    assert.equal(v.summary.grade, 'A');
    assert.equal(v.summary.rank, 52);

    // Skills: Priorität und die häufigste Reihenfolge dazu
    assert.deepEqual(v.skills.priority, ['E', 'W', 'Q']);
    assert.deepEqual(v.skills.order.slice(0, 5), ['Q', 'W', 'E', 'E', 'E']);
    // Siegquoten wie auf der Summoner's-Rift-Seite: Priorität und häufigste Reihenfolge
    const mast = [...raw.data.skill_masteries].sort((a, b) => b.play - a.play)[0];
    const ord = [...mast.builds].sort((a, b) => b.play - a.play)[0];
    assert.equal(v.skills.priorityN, mast.play);
    assert.equal(v.skills.priorityWr, Math.round((mast.win / mast.play) * 1000) / 10);
    assert.equal(v.skills.orderN, ord.play);
    assert.equal(v.skills.orderWr, Math.round((ord.win / ord.play) * 1000) / 10);

    // Augments: je Stufe höchstens 3, genug Spiele, nach Winrate sortiert
    const minGames = Math.max(50, Math.round(54185 * 0.01));
    for (const tier of ['silver', 'gold', 'prismatic']) {
      const list = v.augments[tier];
      assert.ok(list.length > 0 && list.length <= 3, tier);
      assert.ok(list.every((a) => a.games >= minGames && a.name && a.icon.startsWith('https://')), tier);
      assert.ok(list.every((a, i) => i === 0 || list[i - 1].winRate >= a.winRate), `${tier} sortiert`);
    }
    assert.ok(v.augments.prismatic.some((a) => a.name === 'Protein Shake'));
    assert.ok(v.augments.silver.every((a) => a.rarity === 'silver'));
    const kit = [...v.augments.silver, ...v.augments.gold, ...v.augments.prismatic].find((a) => a.name === 'First-Aid Kit');
    if (kit) assert.equal(kit.desc, 'Gain 20% Heal and Shield Power.');
    assert.equal(fillDesc('Deal @Dmg*100@% more, @Missing@ ok', { Dmg: [0.15] }), 'Deal 15% more, ok', 'unbekannter Wert fällt weg statt "?"');
    // Werte aus einfachen Berechnungen (nur benannte Datenwerte)
    const named = (n) => ({ __type: 'NamedDataValueCalculationPart', mDataValue: n });
    assert.equal(fillDesc('Deal @X*100@% more.', { A: [0.2] }, { X: { mFormulaParts: [named('A')] } }), 'Deal 20% more.');
    assert.equal(fillDesc('Deal @X@ more.', { A: [0.2], B: [0.1] }, { X: { mFormulaParts: [named('A'), named('B')], mDisplayAsPercent: true } }), 'Deal 30% more.');
    assert.equal(fillDesc('Deal @X@% more.', { A: [0.2] }, { X: { mFormulaParts: [named('A')], mDisplayAsPercent: true } }), 'Deal 20% more.', 'kein doppeltes %');
    // Berechnung mit Werten aus Champion-Stats: Zahl fällt weg, Satz bleibt lesbar
    assert.equal(fillDesc('Increase damage by @DamageAmp@.', {}, { DamageAmp: { mFormulaParts: [{ __type: 'StatByNamedDataValueCalculationPart', mDataValue: 'A' }] } }), 'Increase damage.');
    assert.equal(fillDesc('Gain @Missing@ bonus Armor.'), 'Gain bonus Armor.');
    // Kein Augment der Fixture zeigt noch Platzhalter
    for (const a of Object.values(st.augments)) assert.ok(!/\?|@|\{\{/.test(a.desc), `${a.name}: ${a.desc}`);
    assert.equal(fillDesc('Gain %i:scaleAP% 60 Ability Power.'), 'Gain 60 Ability Power.', 'Icon-Platzhalter entfernt');

    // Items
    assert.ok(v.prismatic.length > 0 && v.prismatic.length <= 3);
    assert.ok(v.prismatic.every((x) => x.games >= minGames && x.name && x.icon.startsWith('https://')));
    const maxCore = Math.max(...raw.data.core_items.map((c) => c.play));
    assert.equal(v.core.games, maxCore, 'häufigster Kern-Build');
    assert.equal(v.core.items.length, 3);
    assert.equal(v.boots.name, 'Ionian Boots of Lucidity');

    // Partner: höchstens 3, eigene Mitspieler markiert
    assert.ok(v.synergies.length <= 3 && v.synergies.every((s) => s.champ && s.games >= minGames));
    assert.ok(v.synergies.every((s, i) => i === 0 || v.synergies[i - 1].winRate >= s.winRate));
    const sett = v.partners.find((p) => p.champ.id === 875);
    assert.ok(sett && sett.teammate, 'Mitspieler in der Lobby wird mit Partner-Werten gezeigt');
    assert.equal(arenaView(null, st), null);
  }

  // ================= Arena: Tierliste und eingelockter Champion =================
  {
    const { arenaTierView, arenaLockedChampion } = require('../src/arena');
    const raw = require('./fixtures/arena/tier-list.json');
    const champs = { 14: { id: 14, name: 'Sion' }, 50: { id: 50, name: 'Swain' }, 875: { id: 875, name: 'Sett' }, 350: { id: 350, name: 'Yuumi' }, 76: { id: 76, name: 'Nidalee' } };
    const t = arenaTierView(raw, champs);
    // 150 (Gnar) fehlt in champs, 60086 hat keine Werte: beide fallen raus
    assert.deepEqual(t.rows.map((r) => r.champ.id), [14, 50, 875, 350, 76], 'nach op.gg-Rang sortiert');
    assert.equal(t.patch, '16.23');
    const sion = t.rows[0];
    const s = raw.data.find((x) => x.id === 14).average_stats;
    assert.equal(sion.rank, 1);
    assert.equal(sion.tier, 0);
    assert.equal(sion.gradeLabel, 'S+');
    assert.equal(t.rows.find((r) => r.champ.id === 350).gradeLabel, 'S');
    assert.equal(t.rows.find((r) => r.champ.id === 76).gradeLabel, 'D');
    assert.equal(sion.games, s.play);
    assert.equal(sion.wr, Math.round((s.win / s.play) * 1000) / 10);
    assert.equal(sion.avgPlace, Math.round((s.total_place / s.play) * 100) / 100);
    assert.equal(sion.firstRate, Math.round((s.first_place / s.play) * 1000) / 10);
    assert.equal(sion.pr, Math.round(s.pick_rate * 1000) / 10);
    assert.equal(sion.br, Math.round(s.ban_rate * 1000) / 10);
    assert.equal(arenaTierView(null, champs), null);
    assert.equal(arenaTierView({ data: [] }, champs), null);

    // Eingelockter Champion: nur eine abgeschlossene eigene Pick-Aktion zählt, kein Hover
    const pick = (actorCellId, championId, completed) => ({ actorCellId, championId, type: 'pick', completed });
    const sel = (actions, me = 2) => ({ localPlayerCellId: me, actions, myTeam: [{ cellId: me, championId: 50, championPickIntent: 50 }] });
    assert.equal(arenaLockedChampion(sel([[pick(2, 50, false)]])), null, 'Hover/laufende Wahl ist kein Lock');
    assert.equal(arenaLockedChampion(sel([[{ actorCellId: 2, championId: 14, type: 'ban', completed: true }], [pick(1, 875, true)]])), null, 'Bann und fremder Pick zählen nicht');
    assert.equal(arenaLockedChampion(sel([[pick(1, 875, true)], [pick(2, 50, true)]])), 50);
    assert.equal(arenaLockedChampion(sel([[pick(2, 0, true)]])), null);
    assert.equal(arenaLockedChampion({}), null);
  }

  // ================= Item-Set-Import =================
  {
    const { itemSetFor, mergeItemSets } = require('../src/itemsets');
    const it = (id) => ({ id, name: `Item ${id}`, icon: 'x.png' });
    const build = {
      start: { items: [it(1056), it(2003)] },
      core: { items: [it(3089), it(3020), it(3135)] },
      options: [{ slot: 4, items: [it(3157), it(3089)] }, { slot: 5, items: [it(3157)] }, { slot: 6, items: [it(3116)] }],
    };
    const set = itemSetFor({ champId: 103, champName: 'Ahri', posName: 'Mid', build });
    assert.equal(set.title, 'Rift Coach Ahri Mid');
    assert.deepEqual(set.associatedChampions, [103]);
    assert.deepEqual(set.associatedMaps, [11]);
    assert.equal(set.uid, 'rift-coach-103');
    assert.deepEqual(set.blocks.map((b) => b.type), ['Start', 'Core', 'Options']);
    assert.deepEqual(set.blocks[0].items, [{ id: '1056', count: 1 }, { id: '2003', count: 1 }]);
    assert.deepEqual(set.blocks[1].items.map((x) => x.id), ['3089', '3020', '3135'], 'Kern in Reihenfolge');
    assert.deepEqual(set.blocks[2].items.map((x) => x.id), ['3157', '3116'], 'je Slot das erste Item, ohne Doppelte und ohne Kern-Items');
    assert.equal(itemSetFor({ champId: 103, champName: 'Ahri', build: { start: build.start, core: null } }), null, 'ohne Kern-Build kein Set');
    assert.deepEqual(itemSetFor({ champId: 103, champName: 'Ahri', build: { core: build.core } }).blocks.map((b) => b.type), ['Core'], 'leere Blöcke fallen weg');
    assert.equal(itemSetFor({ champId: 103, champName: 'Ahri', build: { core: build.core } }).title, 'Rift Coach Ahri');
    // Zweiter Import ersetzt das alte Rift-Coach-Set, eigene Sets bleiben
    const merged = mergeItemSets([{ uid: 'rift-coach-103', title: 'Rift Coach Ahri Top' }, { uid: 'u1', title: 'My Ahri' }, { uid: 'u2', title: 'Rift Coach Ahri Mid' }], set);
    assert.deepEqual(merged.map((s) => s.uid), ['u1', 'u2', 'rift-coach-103'], 'nur die eigene uid wird ersetzt');
    // Eigenes Set mit zufällig gleichem Titel bleibt erhalten (nur unsere uid wird ersetzt)
    assert.equal(mergeItemSets([{ uid: 'mine', title: set.title }], set).length, 2);
    assert.equal(merged[2], set);
    assert.deepEqual(mergeItemSets(undefined, set), [set]);
    // ARAM: eigenes Set auf Howling Abyss, ersetzt nicht das Summoner's-Rift-Set
    const aramSet = itemSetFor({ champId: 103, champName: 'Ahri', posName: 'ARAM', build, map: 'aram' });
    assert.deepEqual([aramSet.uid, aramSet.map, aramSet.associatedMaps, aramSet.title], ['rift-coach-aram-103', 'HA', [12], 'Rift Coach Ahri ARAM']);
    assert.equal(mergeItemSets([set], aramSet).length, 2);
  }

  // ================= ARAM =================
  {
    const { isAram, aramTierView, aramBench } = require('../src/aram');
    assert.equal(isAram({ gameData: { queue: { id: 450, gameMode: 'ARAM' } } }), true);
    assert.equal(isAram({ gameData: { queue: { id: 0, gameMode: 'ARAM', mapId: 12 } } }), true, 'Custom ARAM');
    assert.equal(isAram({ gameData: { queue: { id: 2400, gameMode: 'KIWI', mapId: 12 } } }), false, 'Mayhem: keine Daten');
    assert.equal(isAram({ gameData: { queue: { id: 420, gameMode: 'CLASSIC' } } }), false);
    assert.equal(isAram(null), false);

    const champs = { 1: { id: 1, name: 'Annie' }, 103: { id: 103, name: 'Ahri' }, 22: { id: 22, name: 'Ashe' }, 99: { id: 99, name: 'Lux' } };
    const list = { avgWr: 50, champs: {
      1: { rank: 3, grade: 2, wr: 53.1, pr: 5, br: 0, games: 60000 },
      103: { rank: 1, grade: 1, wr: 55.2, pr: 10, br: 0, games: 112844 },
      22: { rank: 5, grade: 6, wr: 51.0, pr: 8, br: 0, games: 250 },
      777: { rank: 4, grade: 3, wr: 52, pr: 1, br: 0, games: 9000 }, // unbekannter Champion: fällt weg
    } };
    const prev = { champs: { 1: { wr: 51.0, games: 50000 }, 103: { wr: 55.0, games: 200 } } };
    const t = aramTierView(list, prev, champs, new Set([22]));
    assert.deepEqual(t.rows.map((r) => r.champ.id), [103, 1, 22], 'nach Rang');
    assert.deepEqual(t.rows.map((r) => r.gradeLabel), ['S+', 'S', 'A-']);
    assert.equal(t.rows[1].trend, 2.1);
    assert.equal(t.rows[0].trend, null, 'Vorpatch unter 300 Spielen');
    assert.equal(t.rows[2].inPool, true);
    assert.equal(t.avgWr, 50);
    assert.equal(aramTierView(null, null, champs), null);

    // Bank: eigener Champion plus Bank, nach Winrate; neue und alte Form der Bank
    const session = { localPlayerCellId: 2, myTeam: [{ cellId: 1, championId: 99 }, { cellId: 2, championId: 22 }], benchChampions: [{ championId: 1 }, { championId: 103 }, { championId: 555 }] };
    const b = aramBench(session, list, champs);
    assert.equal(b.mine, 22);
    assert.deepEqual(b.rows.map((r) => r.champ.id), [103, 1, 22], 'unbekannte Champions fallen weg');
    assert.equal(b.rows[0].best, true);
    assert.equal(b.rows[2].mine, true);
    assert.equal(b.rows.filter((r) => r.best).length, 1);
    // zu wenige Spiele oder nicht in der Tierliste: keine Zahl, nie "best"
    const thin = aramBench({ ...session, benchChampions: [{ championId: 99 }] }, { champs: { ...list.champs, 99: { rank: 0, grade: 1, wr: 70, games: 5000 }, 22: { rank: 5, grade: 6, wr: 60, games: 120 } } }, champs);
    assert.ok(thin.rows.every((r) => r.wr == null && !r.best), JSON.stringify(thin.rows));
    assert.deepEqual(aramBench({ ...session, benchChampions: undefined, benchChampionIds: [1] }, list, champs).rows.map((r) => r.champ.id), [1, 22]);
    assert.equal(aramBench({ ...session, myTeam: [] }, list, champs), null, 'noch kein eigener Champion');
    // ohne Liste: Champions trotzdem, ohne Zahlen und ohne "best"
    const nb = aramBench(session, null, champs);
    assert.deepEqual(nb.rows.map((r) => r.champ.id), [22, 1, 103]);
    assert.ok(nb.rows.every((r) => r.wr == null && !r.best));
  }

  // ================= Gewinner/Verlierer des Patches =================
  {
    const { patchMovers } = require('../src/tierlist');
    const rows = [2.1, -1.5, 0.4, null, -3.2, 1.0, 0].map((trend, i) => ({ id: i, trend }));
    const m = patchMovers(rows);
    assert.deepEqual(m.up.map((r) => r.trend), [2.1, 1.0, 0.4]);
    assert.deepEqual(m.down.map((r) => r.trend), [-3.2, -1.5]);
    assert.deepEqual(patchMovers(rows, 1).up.map((r) => r.trend), [2.1]);
    assert.equal(patchMovers([{ trend: null }, { trend: undefined }]), null, 'ohne Vorpatch keine Liste');
    assert.equal(patchMovers([]), null);
    // Zu wenige Spiele im aktuellen Patch: nicht aussagekräftig
    assert.equal(patchMovers([{ trend: 9, games: 40 }, { trend: -8, games: 299 }]), null);
    assert.deepEqual(patchMovers([{ trend: 9, games: 40 }, { trend: 2, games: 300 }]).up.map((r) => r.trend), [2]);
  }

  // ================= Update-Hinweis =================
  {
    const { isNewer } = require('../src/update');
    assert.equal(isNewer('v0.18.0', '0.17.0'), true);
    assert.equal(isNewer('0.17.0', '0.17.0'), false);
    assert.equal(isNewer('v0.16.9', '0.17.0'), false);
    assert.equal(isNewer('0.17.10', '0.17.9'), true, 'numerisch, nicht als Text');
    assert.equal(isNewer('', '0.17.0'), false);
    assert.equal(isNewer('beta', '0.17.0'), false);
    assert.equal(isNewer(undefined, '0.17.0'), false);
  }

  // ================= Hover-Texte aus Riots HTML =================
  {
    const { richText, itemTip } = require('../src/static-data');
    const t = itemTip({ description: '<mainText><stats><attention>36</attention> Attack Damage<br><attention>30%</attention> Attack Speed</stats><br><br><passive>Spellblade</passive><br>Deals <physicalDamage>bonus damage</physicalDamage> & more <script>x</script><img src=x onerror=alert(1)></mainText>' });
    assert.deepEqual(t.stats, ['<b>36</b> Attack Damage', '<b>30%</b> Attack Speed']);
    assert.equal(t.text, '<b>Spellblade</b><br>Deals <span class="t-phys">bonus damage</span> &amp; more x', 'nur erlaubte Tags, Rest escaped/entfernt');
    assert.equal(richText("a <font color='#fff'>B</font> @f1@<br><br><br><br>c"), 'a <span class="t-key">B</span> …<br><br>c');
    assert.equal(richText('1 < 2'), '1 &lt; 2');
  }

  // ================= Spieler-Vorschläge =================
  {
    const { collectKnown, matchPlayers } = require('../src/suggest');
    const list = collectKnown({
      me: { puuid: 'a', gameName: 'Ahri Main', tagLine: 'EUW', icon: 1 },
      friends: [{ puuid: 'b', gameName: 'Ahriman', gameTag: 'KEK', icon: 2 }, { puuid: 'a', gameName: 'Ahri Main', gameTag: 'EUW' }],
      recent: [{ puuid: 'c', gameName: 'Big Ahri', tagLine: 'EUW', gameCreationDate: '2026-11-27T20:00:00Z' }, { puuid: 'd', gameName: 'Zed', tagLine: 'EUW' }],
      cached: [{ puuid: 'c', gameName: 'Big Ahri', tagLine: 'EUW', icon: 7 }],
    });
    assert.equal(list.length, 4, 'ohne Doppelte');
    assert.equal(list.find((p) => p.puuid === 'c').icon, 7, 'Profilbild ergänzt');
    assert.deepEqual(matchPlayers(list, 'ahri').map((p) => p.puuid), ['a', 'b', 'c'], 'Anfang vor Teiltreffer, du vor Freunden');
    assert.deepEqual(matchPlayers(list, 'ahri#k').map((p) => p.puuid), ['b'], 'Tag filtert');
    assert.deepEqual(matchPlayers(list, 'a'), [], 'erst ab 2 Zeichen');
  }

  // ================= LP pro Spiel =================
  {
    const { LpTracker, score } = require('../src/lp');
    const st = (tier, division, lp, wins, losses) => ({ queues: [{ queueType: 'RANKED_SOLO_5x5', tier, division, leaguePoints: lp, wins, losses }] });
    assert.equal(score({ tier: 'GOLD', division: 'I', leaguePoints: 50 }) - score({ tier: 'GOLD', division: 'II', leaguePoints: 50 }), 100);
    const lp = new LpTracker();
    lp.start(1, 420, st('GOLD', 'I', 90, 10, 10));
    assert.equal(lp.settle(st('GOLD', 'I', 90, 10, 10)), false, 'Rang noch nicht aktualisiert');
    assert.equal(lp.settle(st('PLATINUM', 'IV', 10, 11, 10)), true);
    assert.equal(lp.get(1).delta, 20, 'Aufstieg mitgerechnet');
    assert.equal(lp.get(1).promo, 'up');
    lp.start(2, 450, st('GOLD', 'I', 90, 10, 10));
    assert.equal(lp.pending(), false, 'ARAM zählt nicht');
    lp.start(3, 420, st('MASTER', 'I', 10, 50, 40));
    lp.settle(st('DIAMOND', 'I', 75, 50, 41));
    assert.equal(lp.get(3).delta, -35, 'Abstieg aus Master (Master 0 = Diamond I 100)');
  }

  // ================= Match-Verlauf: Fehler = später erneut, nicht "privat" =================
  {
    const { PlayerService } = require('../src/players');
    let fail = true;
    let t = 0;
    const lcu = { get: (p) => (p.includes('/matches') ? (fail ? Promise.reject(new Error('timeout')) : Promise.resolve({ games: { games: [] } })) : Promise.resolve(null)) };
    const ps = new PlayerService({ lcu, now: () => t });
    ps.get('x');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(ps.get('x').historyFailed, true);
    assert.equal(ps.get('x').historyHidden, false, 'kein "privat" bei Zeitüberschreitung');
    fail = false;
    t += 16000;
    ps.get('x');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(ps.get('x').historyFailed, false, 'nach 15 s erneut versucht');
  }

  // ================= Import in den Client (Runen, Item-Sets) =================
  {
    const { importRunes, importItemSet } = require('../src/clientimport');
    // Fake-Client: merkt sich Aufrufe, Antworten je Pfad
    const fake = (answers, reject = () => false) => {
      const calls = [];
      return {
        calls,
        creds: {},
        get: async (p) => answers[p] ?? null,
        request: async (m, p, body) => { calls.push([m, p, body]); if (reject(m, body)) throw new Error('HTTP 400'); return null; },
      };
    };
    const page = { primaryStyleId: 8100, subStyleId: 8000, perkIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] };
    const mine = { id: 7, name: 'My Ahri', isDeletable: true, current: true, primaryStyleId: 8200, subStyleId: 8300, selectedPerkIds: [9, 8, 7, 6, 5, 4, 3, 2, 1] };
    const full = { '/lol-perks/v1/pages': [mine], '/lol-perks/v1/inventory': { ownedPageCount: 1 } };

    // volles Inventar, Client lehnt neue Seite ab: eigene Seite wird wiederhergestellt
    let lcu = fake(full, (m, body) => m === 'POST' && body.name.startsWith('Rift Coach'));
    await assert.rejects(importRunes(lcu, { champName: 'Ahri', page }));
    const restore = lcu.calls.filter((c) => c[0] === 'POST').pop();
    assert.equal(restore[2].name, 'My Ahri', 'abgelehnte Seite: alte Seite zurück');
    assert.deepEqual(restore[2].selectedPerkIds, mine.selectedPerkIds);

    // Normalfall: alte Seite ersetzt, Meldung nennt sie
    lcu = fake(full);
    const ok = await importRunes(lcu, { champName: 'Ahri', page });
    assert.equal(ok.ok, true);
    assert.match(ok.message, /replaced page "My Ahri"/);

    // Item-Sets: eigene Sets bleiben, zweimal importieren ersetzt statt verdoppelt
    const me = { summonerId: 5, accountId: 6, puuid: 'p' };
    const store = { accountId: 6, itemSets: [{ title: 'Own 1' }, { title: 'Own 2' }] };
    const build = { core: { items: [{ id: 3031 }] } };
    lcu = fake({});
    const setsPath = '/lol-item-sets/v1/item-sets/5/sets';
    lcu.get = async (p) => (p === setsPath ? store : p.includes('current-summoner') ? me : null);
    lcu.request = async (m, p, body) => { if (m === 'PUT') store.itemSets = body.itemSets; };
    const r1 = await importItemSet(lcu, { champId: 222, champName: 'Jinx', posName: 'Bot', build });
    assert.equal(r1.ok, true);
    assert.equal(r1.me, me, 'frisches Konto zurück an main');
    await importItemSet(lcu, { champId: 222, champName: 'Jinx', posName: 'Bot', build });
    assert.deepEqual(store.itemSets.slice(0, 2).map((x) => x.title), ['Own 1', 'Own 2']);
    assert.equal(store.itemSets.length, 3, 'kein zweites Rift-Coach-Set');

    // Lesen schlägt fehl: nichts schreiben
    let wrote = false;
    lcu.get = async (p) => { if (p === setsPath) throw new Error('timeout'); return me; };
    lcu.request = async () => { wrote = true; };
    const r2 = await importItemSet(lcu, { champId: 222, champName: 'Jinx', build });
    assert.equal(r2.ok, false);
    assert.equal(wrote, false);
  }

  console.log('Alle Tests bestanden.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
