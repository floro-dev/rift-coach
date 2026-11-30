# Jungle Gank Rating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rate each lane for ganks (good / okay / skip / unknown) with a reason sentence, for junglers.
**Architecture:** `src/ganks.js` (pure) scores lanes from ability facts; `src/main.js` attaches `analysis.ganks`; `renderer/app.js` draws the block.
**Tech Stack:** Node CommonJS, `node:assert` tests in `test/run-tests.js`, fixtures `test/fixtures/lane/`.
**Spec:** `docs/superpowers/specs/2026-11-30-jungle-ganks-design.md`

## Global Constraints
- Scores and thresholds exactly as in the spec (−1 / −2 escapes, +1 CC up to 2, own CC +1 up to 1, early +1; ≥1 good, ≤−2 skip).
- Every number in a sentence comes from the data; enemy unknown → `unknown`, never a guess.

## Review Focus
- Enemy laner not yet picked → row `unknown`, no crash.
- Lane without allied laner known → no ally CC counted, row still rated.
- Bot lane with two enemies: escapes of both count.

### Task 1: Gank scoring (`src/ganks.js`)
**Interfaces:** Produces `gankRatings({ me, lanes }) -> Row[]` with `me` = abilityFacts of the jungler,
`lanes = [{ pos, allies: Facts[], enemies: Facts[], early }]`, `Row = { pos, verdict, score, text, icons }`.
- [ ] Test (fixtures): Yasuo top (E 0.5 s → −2, W block −1) with ally Darius (E pull +1), jungler Ekko (W stun +1) → `skip`, text names "Sweeping Blade".
- [ ] Test: Mid enemy Syndra (no escape) with ally Ahri (E charm) + jungler Ekko → `good`, text says "no escape".
- [ ] Test: Mid enemy Zed (W 20 s dash, R untargetable) → timing hint containing "Gank after Zed uses".
- [ ] Test: lane with `enemies: []` → `unknown`.
- [ ] Implement, run `npm test`, commit.

### Task 2: Game plan block
**Interfaces:** `analysis.ganks = { state: 'loading' } | { state: 'ok', rows: Row[] }`; `planFor(..., { ganks: true })` drops the generic gank-target sentences.
- [ ] Test: `analyzeMatchup({ pos: 'jungle', ganks: true, laneOverview })` early tips contain no "Gank targets:".
- [ ] Implement in `matchup.js`, `main.js` (championDetail for all involved), renderer block + CSS, docs, mock capture, commit.
