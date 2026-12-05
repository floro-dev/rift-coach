# Rift Coach

Electron companion app for League of Legends (Windows): champ select help (picks, bans, game plan, runes/build), player analysis, champion pages, coach, champion pool, Deeper Item Thinking, Arena builds. Read-only use of the local League client.

## Architecture
- `src/main.js`: main process. Polls the League client (LCU, `src/lcu.js`) by gameflow phase, builds view objects (`selectView`, `champPageView`, …) and sends them to the renderer via IPC (`src/preload.js` exposes `window.coach`).
- `renderer/app.js` + `index.html` + `style.css`: plain JS UI, no framework. `paint()` replaces HTML; tooltips via `addTip(iconUrl, tip)`.
- Pure logic modules (testable, no network): `advisor.js` (pick/ban score), `matchup.js` (game plan), `runes.js`, `champion.js`, `abilities.js` (ability facts for the gank rating), `ganks.js`, `pool.js`, `coach.js`, `src/theorycraft/*` (fight simulation and item comparison), `arena.js` (`arenaView`).
- Data sources with disk cache under `%APPDATA%/rift-coach/coach-data/`: lolalytics API (`lolalytics.js`, Summoner's Rift stats), Data Dragon + CommunityDragon (`static-data.js`, `theorycraft/gamedata.js`, `arena.js`), op.gg (`opgg.js` profiles, `arena.js` Arena builds), pros.lol, lolpros.gg.
- Services return `undefined` while loading, `null` when unavailable, then call `onUpdate` → `scheduleRerender()`.

## Commands
- `npm start` app · `npm test` (node:assert, `test/run-tests.js`, must print "Alle Tests bestanden.") · `npm run dist` Windows installer + portable exe in `dist/`.
- Mock client: `node mock/mock-lcu.js --length 20 [--cell N] [--arena|--aram]`, then `electron . --mock`.

## Conventions
- UI text English, code comments German. Files mostly CRLF; when patching with scripts, keep line endings.
- Every number shown must come from data; prefer no line over a wrong one.
- TDD for logic; capture the mock app to check UI changes. Ask before commit/push/release.
- Riot disclaimer in README; no real players' Riot IDs in the repo.
