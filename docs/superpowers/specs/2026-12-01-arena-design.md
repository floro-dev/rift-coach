# Arena mode (short design)

**Intent:** Arena (now 3-player teams) needs its own build help: best augments per champion by tier, prismatic items,
core items, skill order and good partners, as a compact card instead of lolalytics' full page.

**Approach (chosen: B):** op.gg's JSON API `lol-api-champion.op.gg/api/global/champions/arena/{id}` (≈20 KB per champion,
the app already uses op.gg for profiles). Names, icons and descriptions from CommunityDragon:
`cdragon/arena/en_us.json` (augments with description and data values), `cherry-augments.json` (rarity, icons),
`v1/items.json` (arena and prismatic items). lolalytics has no arena endpoint (only server-rendered pages).

**Design:**
- `src/arena.js`: pure `arenaView(raw, { augments, items, champs, teammates })` and `ArenaService` (fetch + disk cache:
  op.gg per champion 12 h, CommunityDragon per patch).
- Card: avg. place and 1st-place rate, skill priority + most common order, top 3 augments per tier (silver, gold,
  prismatic) and top 3 prismatic items by win rate (only with enough games: ≥ 1 % of the champion's games, at least 50),
  most common core build and boots, top 3 partners by win rate (teammates in your lobby highlighted).
- Champ select in Arena (queue 1700/1710, map 30): the card replaces the rune panel; game plan and lane features stay out.
- Champion page: switch "Summoner's Rift | Arena"; Arena shows the card full width.
- Mock client: `--arena` starts an Arena champ select.

**Plan (inline, TDD):** 1) `arenaView` with op.gg/CommunityDragon fixtures; 2) `ArenaService` + IPC + champ select;
3) champion page switch + CSS; 4) mock `--arena`, capture, docs.
