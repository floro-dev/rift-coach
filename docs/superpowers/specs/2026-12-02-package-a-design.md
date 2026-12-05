# Package A: cleanup and small features (short design)

**Intent:** Less clutter, small quality-of-life wins. Agreed with the user on 2026-12-02 after a feature review.
Next: B (ARAM), then C (coach per game), each with its own short design. Not planned: D (Deeper for all champions/ADCs).
Explicitly not part of this: merging the duplicate settings (mastery/results switches vs. weight sliders, pin vs. switch).

**Approaches:** Each item is small and has one sensible way; they ship together because they touch the same files
(`src/main.js`, `renderer/app.js`). Doing them in separate sessions would collide.

**Design:**
1. **Remove layout editing.** Header button, edit bar, drag/hide/reset go away. Everyone gets the default arrangement;
   a saved `config.layout` is ignored (and dropped on save). No inline grid widths any more.
2. **Meta|Deeper switch only with Deeper data.** In the game plan the switch and the "more champions follow" note
   appear only for the 17 modelled champions; others see the plain Meta build row.
3. **Docs.** `docs/DETAILS.de.md`: Arena section (tier list, lock-in jump, no live tracking) and the new features below.
4. **Item set import.** Button next to "Import runes" writes the shown build as an item set into the client
   (starting items, core build, boots; title "Rift Coach <champion> <lane>"), only on click, replacing the previous
   Rift Coach set for that champion instead of piling up. Mock client gets the endpoint.
5. **Update hint.** On start, ask GitHub's latest-release API (no personal data sent); if its version is newer than
   `package.json`, show a small dismissible notice in the header with a link to the release. No auto-install.
6. **Champ select starts while minimized:** restore the window and flash the taskbar button; do not steal focus.
7. **Patch winners/losers.** Above the Summoner's Rift tier list: 3 champions with the largest win-rate gain and
   3 with the largest drop vs. the previous patch, only rows that already have a trend (enough games). Hidden when the
   previous patch has no data.
8. **Arena "?" in augment texts.** Look for the missing values in CommunityDragon's data; where no reliable value
   exists, drop the number from the sentence instead of showing "?" (every shown number must come from data).

**Left to the builder:** exact markup/CSS, the GitHub request timing and cache, item-set block names.
