# Matchup-specific lane tips (design)

## Intent
The game plan today says generic things ("play aggressively early", "farm safely"). Players want to know how to play
*this* matchup: which enemy ability opens a window to trade, what range to respect, what to do as ranged vs melee,
and the same from the losing side ("what to do when I'm behind"). Every line names real abilities with real numbers.

## Goals
- Concrete lines for both champions of the lane matchup, for every champion (not only the 17 Deeper champions).
- Two directions: **Trade when …** (your windows) and **Play safe when …** (what to respect), ordered by who wins early.
- Numbers from Riot's data (cooldown per rank, range), never invented.
- Works offline from cached data, no API key.

## Non-goals
- No AI-written text (option B/C stays a later layer that would use these facts).
- No fight simulation for this feature (may be added later for the 17 supported champions).
- No new data source: Data Dragon champion files the app already caches (`champions-en2`) plus existing static data.

## Anti-goals
- A line that states a wrong mechanic ("Garen E is a dash"). Better no line than a wrong one.
- More than ~6 lines in champ select. It must stay readable during the countdown.
- Generic text again ("trade when the enemy is weak").

## Approaches considered
- **A. Rules from game data (chosen).** Classify every ability from Data Dragon (cooldown per rank, range,
  description keywords) and build sentences from rules. Free, instant, all champions; wording stays template-like.
- B. Claude writes the plan from the facts. Most natural, needs an API key and costs per matchup. Later layer.
- C. Both. Later, once A exists.

## Design

### 1. Ability facts (`src/abilities.js`, pure)
Input: champion detail (`spells[]` with name, description, cooldown per rank, range; passive) and static champion
(attack range, ranged/melee). Output per ability: `{ key, name, icon, cd: [r1..r5], range, tags[] }`.
Tags from description keywords (English Data Dragon text):
- `dash` (dash, leap, blink, teleport, lunge, jump), `cc` with kind (stun, root, charm, knock up, pull, fear, taunt,
  suppress, sleep, airborne), `slow`, `shield`, `heal`, `untargetable` (untargetable, invulnerable, spell shield,
  blocks), `poke` (damaging ability with range ≥ 800).
- A small override table fixes known misreads (kept in code, covered by tests).

### 2. Lane rules (`src/lanetips.js`, pure)
Input: both ability fact lists, attack ranges, the early-game side from the existing statistics, position, level.
Output: `{ trade: [...], safe: [...] }`, each line `{ text, abilities: [{champ, key, icon}], weight }`.
Rules (each only fires when the data supports it):
1. **Window after a key ability:** enemy ability with `cc` or `dash` and cooldown ≥ 8 s at rank 1 →
   "After Darius uses E (Apprehend, pull), you have about 26 s at rank 1 to trade."
2. **Range to respect:** enemy's longest `cc`/engage range → "Stay more than 535 away while his E is up."
3. **Ranged vs melee:** ranged side: "Auto-attack Darius when he walks up for a last hit (your range 550 vs 175)."
   Melee side: "Walk up only after Ahri's E (Charm) is used, or farm with the wave near your tower."
4. **Answer with your own tool:** own `cc`/`untargetable` vs enemy `dash` engage →
   "Hold Ahri's E (Charm) for Darius's R (Noxian Guillotine, leap)."
5. **Shield/heal:** enemy `shield`/`heal` → "Trade after his W shield; it absorbs your poke while up."
6. **Level 6:** enemy R with `dash`/`cc` → "From level 6, respect R (…, 120 s at rank 1): play back while it is up."
Ordering: if you win early, trade lines first; if you lose early, safe lines first; keep the best 3 of each.

### 3. UI
In the game plan, a new block **Your lane vs {enemy}** between the build row and the phases:
two columns **Trade when …** and **Play safe when …**, each line starting with the ability icon(s).
The existing "Early" phase tips stay but drop the generic sentences that the block now covers.
Hover on an ability icon shows the official tooltip (existing system).

```
Your lane vs Darius                          You lose early (46%)
Trade when …                         Play safe when …
[E] Darius used E (pull): ~26 s       [E] Stay > 535 away while E is up
[Q] Auto him when he walks up         [R] From 6: R resets on kills, back off at low HP
    for last hits (550 vs 175)        [W] His W slows: don't trade near his minions
```

### 4. Data and caching
Uses `championDetail()` (already cached per patch) for both champions; while loading, the block shows a skeleton.
Rank for cooldowns: rank 1 for early lines, rank at the current level from the common skill order when known.

## Left to the builder
- Exact keyword lists and the override table contents (with tests on ~10 varied champions).
- Weights for picking the best 3 lines per column.
- Wording polish, as long as every number comes from the data.
