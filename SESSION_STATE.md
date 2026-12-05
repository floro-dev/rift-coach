# Session state (2026-12-01)

**Released:** v0.16.0 on GitHub (lane tips, jungle gank rating). Releases via `gh` (`C:\Program Files\GitHub CLI\gh.exe`, logged in as floro-dev); always ask before publishing.
**Unreleased on `main` (3 commits, not pushed):** Arena mode → next release 0.17.0.

## Done recently
- Deeper Item Thinking (`src/theorycraft/`): 10 mages + 7 assassins, champion-page panel, Meta|Deeper in champ select.
- Lane tips (`src/abilities.js`, `src/lanetips.js`): Trade when / Play safe when from Data Dragon abilities.
- Jungle gank rating (`src/ganks.js`); invade/1v1 verdict dropped on purpose (data too thin).
- Arena (`src/arena.js`): op.gg JSON `lol-api-champion.op.gg/api/global/champions/arena/{id}` (+ list without id for the tier list) + CommunityDragon names. No live tracking in Arena (no champ select view, no players, no recap): Arena tier list (switch above tier list + rail entry `data-role="arena"`), and on lock-in (`arenaLockedChampion`, completed pick only) the champion page opens on the Arena tab. No "op.gg" text in Arena UI (user wish). Uncommitted as of 2026-12-01.
- Never ask about pushing/releasing to GitHub; the user says when an update ships. Version already bumped to 0.17.0 locally.

## Open bugs / limits
- Arena: augment descriptions with in-game calculated values show "?"; lock-in jump only tested with the mock (3-player lobby), real Arena lobby unseen.
- Gank rating counts Thresh lantern as escape for the bot lane (escape that helps the ally ADC).
- If `laneTips()` throws, generic early trade lines are already dropped but no lane block shows.
- Deeper not modeled: Katarina, Fizz, Qiyana, Naafiri; ADCs (crit/attack speed) not at all; Kha'Zix evolutions; Talon Q crit.
- Rune panel "Pick rate" = share of games with that rune page (user wants it kept as is).

## Next ideas
- Release 0.17.0 (Arena). Automatic combos for all champions (stage 1), then hand-tuned top 40, then ADC chapter.

## Relevant files
`src/main.js` (flow, views, IPC) · `renderer/app.js` / `style.css` / `index.html` · `test/run-tests.js` + `test/fixtures/` · `mock/mock-lcu.js` (`--length`, `--cell N`, `--arena`) · `docs/DETAILS.de.md` · `docs/superpowers/specs|plans/`
