<div align="center">

# Rift Coach

**Your champ select, solved.** Picks, bans, runes and a game plan for League of Legends,<br>
built from millions of ranked games and updated every patch. Free, no account, no ads.

[**Download for Windows**](../../releases/latest) · [Features](#features) · [Install](#install) · [FAQ](#faq)

<img src="docs/images/tierlist.png" alt="Rift Coach start screen with the tier list" width="760">

</div>

## Features

<table>
<tr>
<td width="50%" valign="top">
<h3>Picks that fit your draft</h3>
Every suggestion is scored on four parts you can see: against the enemy picks, with your team, strength this patch, and what your team is missing (damage type, frontline, crowd control). Your mastery and your own record on the champion add a small, capped bonus.<br><br><img src="docs/images/picks.png" alt="Pick suggestions in champ select" width="100%">
</td>
<td width="50%" valign="top">
<h3>A game plan for your lane</h3>
How to play this exact matchup: who wins early, mid and late, and what to do in each phase. As jungler you get a gank rating for every lane: enemy escapes, CC on your side and when to go. Plus your build with <b>Import runes</b>. Wrong lane opponent? Hover an enemy and click <b>vs me?</b>.<br><br><img src="docs/images/gameplan.png" alt="Matchup game plan with build" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
<h3>Your champion pool</h3>
Save the champions you play per role. In champ select they are rated first. The pool page shows which of the 12 most common picks in your lane you answer well, each champion's blind-pick safety, and suggestions that close the gaps, starting with the champions you already play (mastery).<br><br><img src="docs/images/pool.png" alt="Champion pool with coverage and suggestions" width="100%">
</td>
<td width="50%" valign="top">
<h3>Coach</h3>
Your last 30 ranked games (Solo/Duo and Flex), per lane or all together, compared with your lane opponents, who play at your rank: gold at 15, CS at 10, early deaths, kill participation, damage share, vision, and how often you win when ahead. Strengths, and what to work on with a concrete tip.<br><br><img src="docs/images/coach.png" alt="Coach page with strengths and weaknesses" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
<h3>Deeper Item Thinking</h3>
Which item is really better for your champion? Rift Coach calculates two options of a build step from Riot's game data: poke, full combo, long fights with and without breaks, 2 and 4 targets, kill thresholds and gold. Win rates show what people build; this shows why. For 10 mages and 7 assassins so far.<br><br><img src="docs/images/deep.png" alt="Deeper Item Thinking on the champion page" width="100%">
</td>
<td width="50%" valign="top">
<h3>Item maths for this match</h3>
Switch your build to <b>Deeper</b> in champ select: one line per item step, calculated against the real enemy team. Which enemies your full combo kills alone, and who wins the teamfight. Hover an item for its quick comparison.<br><br><img src="docs/images/deepmatch.png" alt="Deeper item lines in the game plan" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
<h3>Know who you're playing with</h3>
In the loading screen Rift Coach shows <b>Players</b> for 20 seconds: rank, all-time peak, win rate, today's record, mains, one-trick or first time on the champion, and a heads-up when a pro is in your game. Ranked champ select stays anonymous, as Riot intends.<br><br><img src="docs/images/players.png" alt="Player analysis in the loading screen" width="100%">
</td>
<td width="50%" valign="top">
<h3>Player lookup</h3>
Start typing a name: friends and recent teammates show up with tag and icon, anyone else by <code>Name#Tag</code>. Win rate, KDA and best champions per queue, roles, mastery and the last games, with LP won or lost. <b>My profile</b> sits in the sidebar.<br><br><img src="docs/images/profile.png" alt="Player profile" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
<h3>Recap after every game</h3>
Gold lead over time, biggest lead and comeback, and how every player did against their lane opponent at 10 and 15 minutes. <b>Your game</b> grades your own play against your average, lists every death with what it cost (ganks, objectives lost right after) and shows where your lane turned.<br><br><img src="docs/images/recap.png" alt="Post-game recap with your game report" width="100%">
</td>
<td width="50%" valign="top">
<h3>Every champion, every role</h3>
Win rate history, build order with components, skill order, matchups and tips pulled from the numbers. Filter everything by rank and region (EUW, NA, KR and more).<br><br><img src="docs/images/champion.png" alt="Champion page" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
<h3>Make it yours</h3>
Pick any accent color with the color wheel, set how much counter, synergy, meta, balance, mastery and your results count, and keep the window on top during champ select.<br><br><img src="docs/images/settings.png" alt="Settings with accent color wheel" width="100%">
</td>
<td width="50%" valign="top">
<h3>And more</h3>
<ul><li><b>ARAM</b>: a tier list and an ARAM tab on every champion page with runes, items and skills from ARAM games. In ARAM champ select your champion's page opens by itself, with your bench ranked by ARAM win rate.</li><li><b>Arena</b>: a tier list with average place and 1st-place rate, plus best augments per tier, prismatic items, core build, skill order and partners for every champion. Lock in a champion in Arena and its Arena page opens by itself.</li><li><b>Runes, spells and item sets in one click</b>: most played or highest win rate, from all players, one-tricks or pros (item sets from all players and one-tricks). Flash stays on your key.</li><li><b>Hover tooltips</b> with Riot's official text for every item, rune, summoner spell and ability.</li><li><b>Bans</b> rated by pick chance times harm to your champion and team.</li><li><b>LP tracking</b> per ranked game while the app is running.</li><li><b>Tier list</b> with S+ to D grades, sortable by win rate, pick rate, ban rate and games.</li><li><b>Region and rank filter</b> for every statistic.</li></ul>
</td>
</tr>
</table>

## Install

1. Download **Rift Coach** from the [latest release](../../releases/latest).
2. Start it. Windows may show *"Windows protected your PC"* because the app is not signed with a paid
   certificate: click **More info**, then **Run anyway**.
3. Start League of Legends. Rift Coach connects by itself and opens your next champ select.

When a new version is out, a small notice at the top of the app links to the download.

**From source** (needs [Node.js](https://nodejs.org) 20 or newer):

```bash
git clone <this repository>
cd rift-coach
npm install
npm start
```

On Windows you can also double-click `Rift Coach starten.bat`, which installs everything on the first start.

## FAQ

**Can I get banned for this?**
Rift Coach does not read or change the game's memory and does not play for you. It uses the League client's own
local interface, the same way established companion apps do, and only writes to the client when you press Import.
Riot tolerates this kind of tool, but no third-party app can promise anything on Riot's behalf.

**Where does the data come from?**
Champion statistics from [lolalytics](https://lolalytics.com), pro games from [pros.lol](https://pros.lol),
pro players from [lolpros.gg](https://lolpros.gg), champion and item data from Riot's Data Dragon, Arena builds from [op.gg](https://op.gg), ability and item formulas for Deeper Item Thinking from
[CommunityDragon](https://communitydragon.org). Optionally,
[op.gg](https://op.gg) for all-time peak ranks and players on other servers (off by default, turn it on in Settings).
Everything is cached and fetched sparingly.

**What does it send where?**
Nothing about you leaves your PC except the requests to those sites. With the lolpros or op.gg lookups, the Riot IDs
of the players in your game are sent to those sites to find their profiles.

**Mac or Linux?**
Windows only for now. League's client and the app's connection to it are tested on Windows.

## For developers

```bash
npm run mock        # simulated League client on port 2997
npm run start:mock  # app connected to the simulated client
npm test            # logic tests, no internet needed
```

Technical details (scoring, data handling, limits of each source) are in [docs/DETAILS.de.md](docs/DETAILS.de.md) (German).

---

<sub>Rift Coach isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially
involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or
registered trademarks of Riot Games, Inc. Statistics belong to their respective sites. Not affiliated with lolalytics,
pros.lol, lolpros.gg or op.gg.</sub>
