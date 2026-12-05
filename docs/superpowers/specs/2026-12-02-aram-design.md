# ARAM (Paket B) – Design

Freigegeben: "With bench helper" (2026-12-02).

## Daten (geprüft)
- lolalytics `queue=aram` (Queue 450), ohne `lane`:
  - `ep=list`: pro Champion `rank`, `tier` (Note 1–15 wie Ranked), `wr`, `pr`, `games`; `br` immer 0
  - `ep=build-full`: gleiche Form wie Ranked (Runen, Zauber, Start, Kern, Item 4–6, Skills, Graph)
- Vorpatch vorhanden (Trend, Winners/Losers). Regionsfilter wirkt.
- Keine Daten: Matchups (`vs`), Team-Synergien (`build-team`), ARAM: Mayhem.
- Rangfilter: lolalytics kennt Ränge auch für ARAM, aber Ranked-Ränge passen nicht zu ARAM-MMR. Darum ARAM immer `tier=all` (alle Ränge) und die gewählte Region.

## Verhalten
1. **ARAM-Tierliste:** Umschalter "Summoner's Rift | ARAM | Arena" über der Tierliste und ein ARAM-Knopf in der Leiste (unter Arena). Spalten: Tier, Win rate, Pick, Games, Trend (keine Ban-Spalte). Podium und Winners/Losers wie auf Summoner's Rift.
2. **Champion-Seite, Tab ARAM:** gleiche Seite wie Summoner's Rift ohne Lanes, Pool-Knopf, Matchups und Deeper. Kopf: ARAM-Note, "Rank N of M in ARAM". Runen und Build nur aus der Statistik (keine One-Tricks/Pros). "Import items" legt ein eigenes ARAM-Set an (Karte Howling Abyss, eigene uid), das Summoner's-Rift-Set bleibt.
3. **ARAM-Champ-Select** (Queue 450 oder gameMode ARAM): keine Picks/Bans/Spielplan/Spielerliste, auch nicht im Spiel. Die Champion-Seite des eigenen Champions öffnet sich im ARAM-Tab und folgt jedem Tausch.
4. **Bank-Helfer:** oben auf der Champion-Seite, solange die ARAM-Champ-Select läuft: eigener Champion und alle Bank-Champions mit Note, Winrate und Spielen, nach Winrate sortiert; der beste ist markiert. Klick öffnet die ARAM-Seite des Champions. Nichts wird im Client getauscht.
5. Rückblick nach dem Spiel bleibt (Match-Historie).

## Nicht im Umfang
Mayhem, Matchups, Synergien, automatisches Tauschen.
