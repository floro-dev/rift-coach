<div align="center">

# Rift Coach

**Your champ select, solved.** Picks, bans, runes and a game plan for League of Legends,<br>
built from millions of ranked games and updated every patch. Free, no account, no ads.

[**Download for Windows**](../../releases/latest) · [Features](#features) · [Install](#install) · [FAQ](#faq)

<img src="docs/images/tierlist.png" alt="Rift Coach start screen with the tier list" width="860">

</div>

## Features

### Picks that fit your draft
Every suggestion is scored on four things you can see: how it does against the enemy laner, how it pairs with your team,
how strong it is this patch, and what your team is missing (damage type, frontline, engage). Your own mastery can add a
small bonus, never enough to turn a bad pick into a good one.

<img src="docs/images/picks.png" alt="Pick suggestions in champ select" width="860">

### A game plan for your lane
Who wins early, mid and late, and why: range, mobility, crowd control, durability. Plus what to do in each phase and
which lanes on your team are strong early. Stays visible during the game.
Wrong guess who you'll face? Hover an enemy and click **vs me?** to set your lane opponent yourself.

<img src="docs/images/gameplan.png" alt="Matchup game plan" width="860">

### Runes and spells in one click
Most played and highest win rate pages for your champion and role, from all players, one-tricks or pros.
**Import runes & spells** sets the page and your summoner spells in the client. Flash stays on the key you use.
Hover any item, rune, summoner spell or ability for Riot's official description.

### Know who you're playing with
In the loading screen Rift Coach switches to **Players** and stays there until 1:30 into the game: rank, peak rank, win rate, today's record, mains,
one-trick or first time on their champion, and a heads-up when a pro or semi-pro is in your game.
Ranked champ select stays anonymous, as Riot intends.

<img src="docs/images/players.png" alt="Player analysis in the loading screen" width="860">

### Player lookup
Start typing a name: friends and players from your recent games show up with tag and profile icon, any other player
by `Name#Tag`. **My profile** opens your own. Win rate, KDA and best champions per queue (Solo/Duo, Flex, Normals, ARAM,
Arena), roles, mastery and the last games, with LP won or lost for ranked games played while Rift Coach was running.

<img src="docs/images/profile.png" alt="Player profile" width="860">

### Recap after every game
Gold lead over time, biggest lead and comeback, and how every player did against their lane opponent at 10 and
15 minutes.

<img src="docs/images/recap.png" alt="Post-game recap with gold graph" width="860">

### Every champion, every role
Click any champion for win rate history, build order with components, skill order, matchups and advanced tips
pulled from the numbers. Filter everything by rank (Iron to Challenger) and region (EUW, NA, KR and more).

<img src="docs/images/champion.png" alt="Champion page" width="860">

## Install

1. Download **Rift Coach** from the [latest release](../../releases/latest).
2. Start it. Windows may show *"Windows protected your PC"* because the app is not signed with a paid
   certificate: click **More info**, then **Run anyway**.
3. Start League of Legends. Rift Coach connects by itself and opens your next champ select.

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
pro players from [lolpros.gg](https://lolpros.gg), champion and item data from Riot's Data Dragon. Optionally,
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
