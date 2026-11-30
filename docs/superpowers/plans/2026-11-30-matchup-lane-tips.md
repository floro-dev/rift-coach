# Matchup Lane Tips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show matchup-specific lane advice ("Trade when …" / "Play safe when …") in the game plan, built from both champions' real abilities.

**Architecture:** `src/abilities.js` turns a cached Data Dragon champion detail into ability facts (cooldown per rank, range, tags from description keywords, with an override table). `src/lanetips.js` applies six rules to both fact lists and returns two short columns. `src/main.js` attaches the result to the game plan; `renderer/app.js` draws a new block.

**Tech Stack:** Electron, plain Node (CommonJS), tests with `node:assert` in `test/run-tests.js`.

**Spec:** `docs/superpowers/specs/2026-11-30-matchup-lane-tips-design.md`

## Global Constraints

- Every number in a line comes from the data (cooldown per rank, range, attack range); never invented.
- At most 3 lines per column; columns are `trade` ("Trade when …") and `safe` ("Play safe when …").
- If you lose early (`early === 'neg'`) the safe column is shown first; otherwise trade first.
- No network source beyond the existing `championDetail()` cache; no API key.
- English UI text, German code comments (project convention).
- A wrong mechanic is worse than a missing line: a rule only fires when its tags are present.

## Review Focus

- Champion detail still loading (`championDetail` returns `undefined`) for either side → block shows a skeleton, plan still renders.
- Ability with cooldown "0" or missing range ("self", 25000, or `1`) → treated as no cooldown / no range; no "0 s" or "range 1" lines.
- Both champions ranged, or both melee → no ranged-vs-melee line.
- Champion with no `cc`/`dash` abilities (e.g. enchanted kits) → rule 1/2 silent, block still shows other lines or a short fallback line.
- Opponent unknown (`a.state === 'no-opponent'`) → no block at all.

---

### Task 1: Ability facts

**Files:**
- Create: `src/abilities.js`
- Create: `test/fixtures/lane/*.json` (copy the 14 cached details from `%APPDATA%/rift-coach/coach-data/champions-en2/16.23.1_*.json`, file name = ddId lower case)
- Test: `test/run-tests.js` (new block "Lane-Tipps: Fähigkeiten")

**Interfaces:**
- Produces: `abilityFacts(detail, champ) -> { champ: {id, name, ranged, range}, abilities: Fact[] }` where `Fact = { key: 'Q'|'W'|'E'|'R', name, icon, cd: number[] /* index = rank, 0 unused */, range: number|null, tags: string[], cc: string|null }`; `classify(text) -> { tags, cc }`; `parseCd(str) -> number[]`; `MELEE_MAX = 350`.

- [ ] **Step 1: Write the failing test** – fixtures Darius, Ahri, Zed, Yasuo, Vladimir, Kayle, Orianna, Sion:
  - `parseCd('26/23.5/21/18.5/16')` → `[0, 26, 23.5, 21, 18.5, 16]`; `parseCd('0')` → `[]`.
  - Darius E: `tags` includes `cc`, `cc === 'pull'`, `range === 535`, `cd[1] === 26`; Darius R includes `dash`; Darius Q `range === null` (data says 1).
  - Ahri E `cc === 'charm'`; Ahri R includes `dash`; Ahri Q includes `poke` (range 970 ≥ 800).
  - Zed W includes `dash` (shadow swap) via override; Yasuo W includes `untargetable`/blocks → tag `block`; Vladimir W tag `untargetable`; Kayle R tag `untargetable`.
  - Ahri `champ.ranged === true` (range 550), Darius `false`.
- [ ] **Step 2: Run** `npm test` → FAIL ("Cannot find module '../src/abilities'").
- [ ] **Step 3: Implement** `src/abilities.js`: keyword lists per tag (dash: dash|leap|blink|teleport|lunge|jump|swap; cc kinds: stun|root|charm|knock(s)? up|pull|fear|taunt|suppress|sleep|airborne|polymorph; slow; shield; heal; untargetable: untargetable|invulnerable|spell shield; block: blocks|wall that blocks; poke: damage words + range ≥ 800); `OVERRIDES = { 'Zed:W': {add:['dash']}, … }` applied last; range ≤ 25 or ≥ 25000 → `null`.
- [ ] **Step 4: Run** `npm test` → "Alle Tests bestanden."
- [ ] **Step 5: Commit** `git add src/abilities.js test/fixtures/lane test/run-tests.js && git commit -m "Lane tips: ability facts from Data Dragon"`

### Task 2: Lane rules

**Files:**
- Create: `src/lanetips.js`
- Test: `test/run-tests.js` (block "Lane-Tipps: Regeln")

**Interfaces:**
- Consumes: `abilityFacts` from Task 1.
- Produces: `laneTips({ me, opp, early, pos }) -> { trade: Line[], safe: Line[], order: ['safe','trade'] | ['trade','safe'] }` with `me`/`opp` = results of `abilityFacts`, `early` ∈ `'pos'|'neg'|'even'`; `Line = { text, icons: [{ key, icon, name }], weight }`.

- [ ] **Step 1: Write the failing test** (Ahri vs Darius, Darius vs Ahri, Syndra vs Orianna):
  - Ahri vs Darius, `trade` has a line containing `"Darius"`, `"E"`, `"26 s"` (rule 1) and a line containing `"550"` and `"175"` (rule 3 ranged side); `safe` has a line containing `"535"` (rule 2) and a line with `"R"` and `"level 6"` (rule 6); a line with `"Hold"` and `"Charm"` (rule 4) in `trade` or `safe`.
  - Darius vs Ahri: `trade` contains `"Charm"` (walk up after charm, rule 3 melee side); no line contains `"550 vs 175"`.
  - Syndra vs Orianna (both ranged): no line mentions last hits.
  - Ahri vs Vladimir: some line names a Vladimir ability tagged `heal` or `untargetable` (rule 5 / rule 1 on W pool).
  - Each column ≤ 3 lines; `early: 'neg'` → `order[0] === 'safe'`; `early: 'pos'` → `order[0] === 'trade'`.
  - No line text matches `/\b0 s\b|range 1\b|undefined|NaN/`.
- [ ] **Step 2: Run** `npm test` → FAIL (module missing).
- [ ] **Step 3: Implement** the six rules from the spec (§2) in `laneTips`; weights: rule 1 = 5, rule 2 = 4, rule 3 = 4, rule 4 = 3, rule 6 = 3, rule 5 = 2; ties keep rule order; then cut to 3 per column. Fallback when a column is empty: trade → "Trade when … uses its longest cooldown (…)"; safe → "Farm near your tower when … has every ability up." only if data exists, else leave empty.
- [ ] **Step 4: Run** `npm test` → pass.
- [ ] **Step 5: Commit** `git commit -am "Lane tips: rules for trade windows and safe play"` (plus `git add src/lanetips.js`).

### Task 3: Game plan integration and UI

**Files:**
- Modify: `src/main.js` (`gamePlanFor`, around line 270)
- Modify: `src/matchup.js` (`planFor`: skip the generic first early sentence when `laneTips` is present)
- Modify: `renderer/app.js` (`renderPlan`, new `laneHtml(lane, opp)`), `renderer/style.css`
- Modify: `docs/DETAILS.de.md` (Spielplan section)

**Interfaces:**
- Consumes: `abilityFacts`, `laneTips`, `championDetail(cacheDir, version, champ, scheduleRerender)`.
- Produces: `view.plan.analysis.lane = { state: 'loading' } | { state: 'ok', trade, safe, order, opp: { name } } | null`.

- [ ] **Step 1: Write the failing test** for `planFor(..., { laneTips: true })`: early tips no longer contain `"Play aggressively early: trade when"` / `"Avoid long trades against"`, but still contain the push/jungler sentence.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement**: in `gamePlanFor` load `championDetail` for me and opponent; both present → `laneTips(...)`, either `undefined` → `{state:'loading'}`, `false` → `null`. Pass `laneTips: Boolean(lane?.state === 'ok')` into `analyzeMatchup` → `planFor`. Renderer: block between build row and `vs-hero`, title "Your lane vs {opp}", two columns in `lane.order`, each line `[icon][text]`, icons register no new tooltip (existing ability tips work via `addTip`); loading → one skeleton line.
- [ ] **Step 4: Run** `npm test`, then mock capture of the game plan (Ahri vs Zed in the mock) and check: block visible, ≤ 3 lines per column, icons shown, no layout overflow at 1264 px.
- [ ] **Step 5: Docs + commit**: DETAILS Spielplan bullet describes "Your lane vs …"; `git commit -am "Game plan: matchup-specific lane tips"`.
