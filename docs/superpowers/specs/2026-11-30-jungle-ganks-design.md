# Jungle: gank rating per lane (short design)

**Intent:** As jungler, know which lane is worth ganking and why: escapes of the enemy laner, CC on your side,
early lane state. Invade / 1v1 verdicts were dropped on purpose (data too thin, wrong verdicts are worse than none).

**Approaches:** Rules from ability facts plus existing lane statistics (chosen, same basis as the lane tips).
An AI text layer was declined earlier; statistics alone cannot say *why* a gank works.

**Design:**
- New block **Ganks** in the game plan, jungler only: one row per lane (Top, Mid, Bot) with verdict
  `good` ("worth it"), `okay`, `skip` ("rather not") or `unknown` (enemy not known yet) and one sentence with real abilities.
  Replaces the generic "Gank targets / Cover" sentences of the early plan.
- Score per lane: each enemy escape (dash, blink/teleport, untargetable, projectile block) −1, an escape with
  cooldown ≤ 6 s at rank 1 −2; each ally laner CC ability +1 (at most 2; Bot: ADC and support); own CC +1 (at most 1);
  lane wins early by statistics +1. Verdict: ≥ 1 good, −1…0 okay, ≤ −2 skip.
- Timing hint: if the enemy's escapes all have ≥ 12 s cooldown at rank 1 or are only their R:
  "Gank after {champ} uses {ability} ({cd} s at rank 1)."
- Data: `championDetail` for every champion involved (cached), facts from `src/abilities.js`.

**Left to the builder:** sentence wording, ordering of rows (Top, Mid, Bot).
