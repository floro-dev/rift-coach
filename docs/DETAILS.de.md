# Rift Coach – technische Details

Champ-Select-Analyse für League of Legends (Windows): Pick- und Ban-Empfehlungen, Spielplan, Runen
und Builds aus aktuellen Statistiken. Der Rang-Filter ist einstellbar (Standard: **Diamant II+**).
Kostenlos, ohne Konto, ohne API-Key.
Die Oberfläche ist auf Englisch (Champion-, Item- und Runennamen sowie Riots Tipps ebenfalls in Englisch).

Die App liest aus dem Client. Sie schreibt nur, wenn du **Import** drückst (eine Runenseite "Rift Coach" und in der
Champ Select deine Beschwörerzauber). Picks und Bans setzt sie nie. Im Spiel prüft sie nur, ob der Ladebildschirm
vorbei ist; sonst liest sie keine Live-Daten aus dem Spiel.

## Start

Doppelklick auf **Rift Coach starten.bat** (oder die fertige Version aus den GitHub-Releases). Danach League starten. Die App verbindet sich von selbst.

## Was die App zeigt

- **Picks:** die besten Champions für deine Rolle in genau diesem Draft, mit Gesamtscore und vier
  getrennten Teilwerten. Karte anklicken zeigt jedes einzelne Matchup mit Winrate und Spielzahl.
- **Bans:** Champions, die wahrscheinlich kommen und dann schaden. Mit einem Hover zählen die echten
  Matchup-Daten deines Champions.
- **Spielplan:** dein Champion gegen deinen Lane-Gegner. Wer gewinnt die frühe Phase, die Mitte, das
  späte Spiel? Warum (Reichweite, Mobilität, Kontrolle, Robustheit, Skalierung)? Und wie spielst du
  deshalb Früh, Mitte und Spät? Dazu jede Lane mit "früh stark / früh schwach", für Jungler mit Gank-Zielen.
  Oben die Zeile **Your build** (Runen, Zauber, Start, Core, Skills) mit dem Umschalter **Meta | Deeper**:
  Deeper ersetzt Core durch eine Zeile pro Build-Schritt, gerechnet gegen die echten Gegner (siehe Deeper Item Thinking).
  Als Jungler darunter **Ganks**: pro Lane (Top, Mid, Bot) *worth it*, *okay*, *rather not* oder *unknown* mit Begründung
  (`src/ganks.js`). Jede Flucht des Gegners zählt −1 (Abklingzeit bis 6 s: −2; Sprünge nur auf einen Gegner und globale
  Teleports zählen nicht), jeder Kontrolleffekt deiner Laner +1 (höchstens 2), dein eigener +1, eine früh gewinnende Lane +1.
  Haben alle Fluchten eine lange Abklingzeit (ab 12 s) oder sind nur die R, steht dabei, nach welcher Fähigkeit du ganken solltest.
  Invade- und 1-gegen-1-Urteile gibt es bewusst nicht: Die Daten reichen dafür nicht für verlässliche Aussagen.
- **Runen & Build:** für den Champion, den du gerade ausgewählt hast, aus drei Quellen:
  - **Statistik** – gewählter Rang: meistgespielte Runen und die mit der höchsten Winrate, dazu Start-Items,
    Kern-Build und Optionen für Item 4–6 mit Winrate und Spielzahl.
  - **One-Tricks** – nur Spieler, die hauptsächlich diesen Champion spielen (lolalytics "1trick").
  - **Pros** – die letzten Solo-Queue-Spiele von Profispielern (pros.lol): häufigste Runenseiten,
    beliebteste Items und jedes Spiel mit Spieler, Team, KDA, Gegner, Runen, Zaubern und Items.
- **Arena:** Kein Live-Tracking (keine Champ-Select-Ansicht, keine Spielerliste, kein Spielplan, kein Rückblick).
  Stattdessen eine **Arena-Tierliste** (oberster Knopf links oder **Summoner's Rift | Arena** über der Tierliste):
  Stufe S+ bis D und Rang von op.gg, Winrate, Ø-Platz, 1.-Platz-Quote, Pick- und Banrate, Spiele.
  Sobald du in Arena (Queue 1700/1710) einen Champion **einlockst** (nicht nur hoverst), öffnet sich seine
  Champion-Seite im Arena-Tab: Arena-Tier rechts im Kopf, Ø-Platz, 1. Platz, Winrate, Fähigkeiten wie auf der
  normalen Seite, die 3 besten Augments je Stufe (Silber, Gold, Prismatic), die 3 besten Prismatic-Items, den
  häufigsten Kern-Build und gute Partner. Augments sortiert nach Winrate, nur mit mindestens 1 % der Spiele des
  Champions (mindestens 50). Augment-Texte zeigen nur Zahlen, die sich aus den Daten ergeben; Werte, die von
  Champion-Stats abhängen, fallen weg statt als "?" zu erscheinen.
  Auf der Champion-Seite schaltet **Summoner's Rift | Arena** um. Daten: op.gg (alle Regionen, 12 h gespeichert),
  Namen, Icons und Beschreibungen von CommunityDragon (`src/arena.js`). lolalytics hat für Arena keine Schnittstelle.
- **ARAM:** Kein Live-Tracking (keine Picks, Bans, Spielplan oder Spielerliste, auch nicht im Spiel). Stattdessen:
  **ARAM-Tierliste** (Knopf links oder **Summoner's Rift | ARAM | Arena** über der Tierliste) mit Note, Winrate,
  Pickrate, Spielen und Trend, dazu Winners/Losers. Auf der Champion-Seite der Tab **ARAM**: Note und Rang, Verlauf,
  Build-Reihenfolge, Fähigkeiten, Tipps und Runen aus ARAM-Spielen (nur Statistik, keine One-Tricks/Pros; Tipps zu
  First Blood und erstem Turm fallen weg, weil sie für Summoner's Rift geschrieben sind). **Import items** legt ein
  eigenes Set für Howling Abyss an. In der ARAM-Champ-Select (Queue 450) öffnet sich die ARAM-Seite des eigenen
  Champions und folgt jedem Tausch; darüber zeigt **Your bench** den eigenen Champion und die Bank nach ARAM-Winrate,
  der beste ist markiert. Getauscht wird nur im Client. Daten: lolalytics `queue=aram`, immer alle Ränge
  (Ranked-Ränge passen nicht zur ARAM-Wertung), gewählte Region. Keine Matchups, keine Synergien, kein ARAM: Mayhem.
- **Im Spiel:** Spielplan, Runen und Build aus der letzten Champ Select bleiben sichtbar, auch nach einem
  Neustart der App. Im **Ladebildschirm** springt die App für 20 Sekunden auf den Tab **Players**,
  danach auf den **Game plan**. Der Players-Tab bleibt jederzeit anklickbar.
- **Lane-Gegner selbst wählen:** In der Gegnerliste über einen Gegner fahren und **vs me?** klicken. Er tauscht die
  Position mit dem geschätzten Gegner; Spielplan und Matchup-Runen richten sich danach. Nochmal klicken = wieder automatisch.
- **Hover-Fenster:** Über Items, Runen, Beschwörerzauber und Fähigkeiten fahren zeigt Riots offizielle Beschreibung
  (Data Dragon, CommunityDragon) mit Werten, Abklingzeit und Kosten.
- **Players (Spieler-Analyse):** alle Spieler im Match, auch du: aktueller Rang mit Winrate, Peak-Rang,
  heutige Bilanz, Winrate der letzten Spiele, Mains, One-Trick / Main / First time auf dem aktuellen Champion,
  Serien. In Ranked ist die Champ Select anonym: Gegner erscheinen erst ab dem Ladebildschirm.
  Karte anklicken öffnet das ganze Profil. Antwortet der Client im Ladebildschirm zu langsam, lädt die App den
  Match-Verlauf alle 15 Sekunden erneut ("Match history loading …").
- **Pro-Erkennung:** Ist ein Profi oder Semi-Profi im Spiel (lolpros.gg, vor allem EU-Server), erscheint oben
  ein Hinweis mit Name, Team, Position, Rang und Link. Gezählt wird nur ein exakter Treffer der Riot-ID.
- **Spielersuche:** oben in der Suche tippen. Ab zwei Buchstaben erscheinen Vorschläge mit Tag und Profilbild:
  Freunde, zuletzt mitgespielte Spieler und Spieler aus geladenen Profilen (der Client bietet keine weltweite
  Namenssuche). Alle anderen über `Name#Tag`. **My profile** oben öffnet das eigene Profil. Profil mit Solo/Duo-, Flex- und Peak-Rang,
  Winrate, KDA, CS/min und heutiger Bilanz, beste Champions, Rollen, höchste Mastery und die letzten Spiele.
  Ein Filter wählt die Queue (Solo/Duo, Flex, Normals, ARAM, Arena, Alle); alle Werte beziehen sich darauf,
  Standard ist Ranked Solo/Duo. Remakes zählen nie. Funktioniert für Spieler auf deinem Server (Daten aus dem Client).
- **LP pro Spiel:** Der Client speichert keine LP-Änderungen. Die App merkt sich deinen Rang vor jedem Ranked-Spiel
  (Solo/Duo, Flex) und danach; im eigenen Profil und bei "Last game" steht dann z. B. **+21 LP**. Nur für Spiele,
  die mit laufender App gespielt wurden; Auf- und Abstiege werden mitgerechnet (`coach-data/lp-history.json`).
- **Peak-Rang und Bilanz:** Der Client kennt nur diese und die letzte Saison und verbirgt bei fremden Spielern die
  Niederlagen (sonst stünde dort 100 %; jetzt steht dort "losses hidden"). Für Profis kommt der Peak aller Saisons von
  lolpros.gg. Optional (Einstellung "Use op.gg for peak ranks", standardmäßig aus) ergänzt op.gg für alle Spieler den
  höchsten Rang aller Saisons und die echte Bilanz. Der höhere Peak gewinnt.
- **Weltweite Spielersuche** (braucht die op.gg-Einstellung): Nicht auf deinem Server gefunden oder Tag nennt einen anderen Server (z. B. `#KR1`):
  Die App zeigt Rang, Bilanz, All-time peak und alle Saisons von op.gg, Server wählbar. Match-Verlauf und
  Champion-Werte gibt es nur für deinen Server (der Client liefert nur die eigene Region).
- **Region:** zusammen mit dem Rang im Filter-Knopf oben wählbar (World = alle Server, oder EUW, EUNE, NA, KR, BR, LAN, LAS, OCE, TR, RU, JP, VN,
  SG, TW). Gilt wie der Rang für alle Statistiken: Tier-Liste, Picks, Bans, Runen, Builds, Spielplan, Champion-Seite.
  Kleine Regionen haben deutlich weniger Spiele: Die Datenlage an jeder Empfehlung zeigt das.
- **Champion-Pool:** Eigene Champions pro Rolle (höchstens 8), über **Champion pool** in der Seitenleiste, das Feld
  „Add a champion“ oder **Add to … pool** auf der Champion-Seite. In der Champ Select stehen sie im Tab Picks unter
  **Your pool** zuerst (umschaltbar auf **All picks**); ist ein Champion außerhalb des Pools deutlich besser (≥ 1,5 Punkte),
  steht er als Hinweis daneben. In der Tier-Liste tragen Pool-Champions einen Stern. Die Pool-Seite zeigt:
  - pro Champion Rating, Winrate, **Blind safety** (nach Pickrate gewichteter Schnitt gegen die 12 häufigsten Picks der
    Lane, in bereinigten Winrate-Punkten) sowie „Strong vs“ und „Weak vs“,
  - die 12 häufigsten Picks der Lane mit der besten Antwort aus dem Pool (gut ab 50,8 % bereinigt),
  - Vorschläge: zuerst **Champions you already play** (eigene Mastery ab 30k Punkten, auf der Lane gewertet; schwächere
    mit Hinweis), dann Blind Pick zum Start, zweiter Blind Pick mit anderem Spielstil, Champions, die die Lücken schließen,
    und bei reinem AD- oder AP-Pool die fehlende Schadensart.
  Mit der Einstellung „Factor in my champion mastery“ bekommen alle Vorschläge einen kleinen Mastery-Bonus (höchstens +0,9).
  Matchups kommen aus den Builds der häufigen Gegner (lolalytics); wie in der Pick-Bewertung wird jede Winrate mit
  n / (n + 600) Richtung 50 % gezogen.
- **Eigene Ergebnisse in der Bewertung** (Einstellung, standardmäßig an): Bilanz auf dem Champion in den letzten Spielen auf
  Summoner's Rift (aus den letzten 50 Spielen des Clients), geglättet mit 10 gedachten Spielen bei 50 %: 7:3 = +1,5,
  3:7 = −1,5, ab 3 Spielen, höchstens ±1,5. Auf der Pick-Karte als Chip "You 7W 3L · +1,5".
- **Gewichte der Bewertung:** In den Einstellungen je ein Regler (0–200 %) für Counter, Synergy, Meta, Balance, Mastery
  und eigene Ergebnisse. 100 % = Standard.
- **Coach:** Die letzten bis zu 30 eigenen Ranked-Spiele (Solo/Duo und Flex, ohne Remakes; aus den letzten 50 Spielen,
  die der Client liefert), gesamt und pro Lane umschaltbar (Standard: die Lane mit den meisten Spielen), je
  Spiel einmal Match und Timeline aus dem Client geladen und in `coach-data/coach-games.json` gemerkt. Verglichen wird
  mit dem Lane-Gegner (gleicher Rang): Gold bei 15, CS bei 10, Vision; dazu Tode vor Minute 15, Tode pro Spiel,
  Kill-Beteiligung und Schadensanteil (Ziel je nach Rolle des Spiels), Siege mit 1,5k+ Gold Vorsprung bzw. Rückstand
  bei 15 Minuten. Bewertet wird ab 4 Spielen mit Daten; Stärken und Schwächen mit konkretem Tipp, Champions-Tabelle
  und Spielliste mit Link zum Rückblick.
- **Seitenleiste:** Die Rollen (All, Auto, Top, Jungle, Mid, Bot, Support) und **My profile** sitzen als Symbolleiste links.
  Beim Drüberfahren fährt sie mit Beschriftung aus und legt sich über den Inhalt.
- **Akzentfarbe:** In den Einstellungen per Farbrad (Farbton und Sättigung), Helligkeitsregler, acht Vorlagen oder Hex-Code.
  Die Vorschau wirkt sofort, gespeichert wird mit Save; Cancel stellt die alte Farbe wieder her. Die Rangfarben
  (S+ golden, S rosa, A blau) bleiben fest, damit die Tier-Liste lesbar bleibt.
- **Immer im Vordergrund:** Pin-Knopf oben rechts oder Schalter in den Einstellungen, wirkt sofort.
- **Rückblick nach dem Spiel:** öffnet sich nach jedem Spiel von selbst (auch später über die Startseite oder ein
  Spiel im Profil): Sieg/Niederlage, Goldvorsprung als Verlauf (größter Vorsprung, größter Rückstand, Comeback,
  verspielter Vorsprung), Teamwerte und für alle zehn Spieler KDA, Kill-Beteiligung, CS/min, Gold, Schaden
  (Anteil am Team), Vision und Items. Dazu der Vergleich mit dem direkten Gegner: Gold und CS bei 10 und 15 Minuten,
  Gold und Schaden am Ende. Direkt nach dem Spiel kommen die Werte vom End-of-Game-Bildschirm, der Goldverlauf
  folgt automatisch, sobald der Client das Match bereitstellt.
  **Your game** (nur normale Kluft-Queues ohne Remakes unter 5 Minuten, sobald die Timeline da ist): Zeugnis mit den sieben Coach-Werten dieses Spiels
  neben dem eigenen Schnitt aus den gespeicherten Spielen derselben Rolle und desselben Kontos (ab 3), daraus die zwei deutlichsten Stärken und Baustellen;
  jeder eigene Tod mit Minute, Killer und Zahl der Gegner, markiert bei Gank vor Minute 15 (2+ Gegner, mindestens einer außerhalb der eigenen Lane; in der Bot-Lane zählen
  beide Gegner zur Lane), bei 2k+
  Team-Vorsprung und wenn der Gegner innerhalb von 60 s einen Turm oder ein episches Monster nimmt; Lane-Phase als
  Golddifferenz zum Lane-Gegner bis Minute 15 mit der größten Wende in 2 Minuten (ab 400 Gold, mit Tod in dem
  Zeitraum). Item-Käufe und Wards stehen nicht in der Timeline des Clients und fehlen darum (`src/gamecoach.js`).
- **Import:** im Runen-Bereich übernimmt **Import runes & spells** die gewählte Runenseite in den Client
  (eine eigene Seite "Rift Coach" wird ersetzt, bei vollem Seiten-Inventar die aktuelle bearbeitbare Seite) und
  setzt in der Champ Select die empfohlenen Beschwörerzauber. Zauber, die du schon hast, bleiben auf ihrer Taste
  (Flash auf F bleibt auf F). Die empfohlenen Zauber stehen mit Winrate unter den Runen.
- **Runen:** dargestellt wie im Client mit Original-Icons, Winrate, Pickrate und Spielzahl. Bis zu drei Varianten.
- **Draft:** beide Teams mit Positionen, was deinem Team fehlt, Schadensverteilung der Gegner.
- **Startseite:** Oben die Top 3 der aktuellen Sortierung als Ladebildschirm-Karten (S+ mit Goldrahmen). Beim Start immer **All**: alle Champions, jeder auf seiner Hauptrolle. Sonst Tier-Liste der gewählten Rolle im aktuellen Patch mit Rating (S+, S, S-, A+ … D-, von lolalytics für den
  gewählten Rang), Winrate, Pick-, Banrate, Spielen und Trend zum Vorpatch. Sortierbar per Klick auf die
  Spaltenköpfe (Tier, Win rate, Pick, Ban, Games): der erste Klick zeigt immer die Besten zuerst (höchste Winrate, Pickrate …), nochmal klicken dreht die Reihenfolge. S+ leuchtet golden,
  S rosé, S- violett, A blau. Darüber das letzte eigene Spiel mit Link zum Rückblick.
- **Champion-Seite:** Jedes Champion-Porträt in der App ist anklickbar, oben gibt es eine Suche. Die Seite zeigt
  für jede Lane des Champions (gewählter Rang, aktueller Patch):
  - Winrate, Pickrate, Banrate, Spiele, Platz auf der Lane und den Winrate-Verlauf der letzten Wochen als Graph
  - Build-Reihenfolge: Start-Items, frühe Käufe bis Minute 10, 1./2./3. Item mit Alternativen und
    typischer Minute, Schuhe. Beim ersten Item steht, welche Einzelteile du zuerst baust (aus Riots Rezepten).
  - Fähigkeiten: Priorität und die häufigste Skill-Reihenfolge Level 1–18, Beschwörerzauber
  - Tipps & Tricks: Riots eigene Tipps (als und gegen den Champion) und Tipps aus den Zahlen
    (stark früh oder spät, Schadensart)
  - Matchups: stark und schwach gegen, bereinigt (Δ2), ab 300 Spielen
  - Runen & Build mit allen drei Quellen (Statistik, One-Tricks, Pros)
  - Build-Reihenfolge einklappbar: eingeklappt nur die Hauptwahl als Icon, aufgeklappt Alternativen und Einzelteile
  - Fortgeschrittene Tipps aus den Zahlen statt Grundlagen: Schneeball-Abhängigkeit (Winrate mit/ohne First Blood),
    unterschätzte Schlüsselrunen, Items, Zauber und Skill-Reihenfolgen (nur bei signifikantem Unterschied),
    frühe Käufe, die mit Siegen einhergehen. Riots Grundlagen-Tipps sind eingeklappt.
  - **Deeper Item Thinking** (bisher 10 Magier und 7 Assassinen): zwei Items eines Build-Schritts rechnerisch verglichen, siehe unten.
- **Item-Sets:** Neben "Import runes" legt **Import items** den angezeigten Build (Start, Kern, Optionen) als
  Item-Set im Client an (Shop links). Ein älteres Rift-Coach-Set desselben Champions wird ersetzt, eigene Sets bleiben.
- **Tierliste:** Über der Tabelle stehen **Winners/Losers this patch**: die drei größten Winrate-Änderungen zum
  Vorpatch (nur mit mindestens 300 Spielen im Vorpatch). In Arena ausgeblendet.
- **Update-Hinweis:** Gibt es auf GitHub eine neuere Version, erscheint oben ein Hinweis mit Download-Link
  (wegklickbar pro Version). Es wird nichts automatisch heruntergeladen.
- **Champ Select bei minimierter App:** Das Fenster erscheint wieder, ohne den Fokus zu stehlen, und blinkt in der Taskleiste.
- Das frühere **Layout-Bearbeiten** (Widgets ziehen/ausblenden) ist entfernt; die Anordnung ist fest.

Die Rolle kommt aus der Champ Select. Oben lässt sie sich jederzeit von Hand festlegen.
Daneben stellst du den **Rang** ein: ab einem Rang (Gold+, Platin+, Smaragd+, Diamant+, Diamant II+,
Master+, Grandmaster+, Challenger, Alle) oder genau ein Rang (Eisen bis Grandmaster). Alle Statistiken,
Empfehlungen und der Spielplan richten sich danach. Höhere Ränge haben weniger Spiele: Die Datenlage
an jeder Empfehlung zeigt, wie belastbar die Zahlen sind.

## Wie der Score entsteht

Persönliche Daten fließen nur über die Mastery ein (in den Einstellungen abschaltbar). Der Score ist die Summe aus vier Teilen (plus optional Mastery),
gemessen in Winrate-Punkten:

| Teil | Bedeutung | Quelle |
|---|---|---|
| **Counter** | Wie gut ist der Champion gegen jeden gewählten Gegner? | Matchup-Winrates, bereinigt (Δ2) |
| **Synergie** | Wie gut passt er zu jedem Verbündeten? | Winrates im selben Team, bereinigt (Δ2) |
| **Meta** | Wie stark ist er im Patch auf dieser Lane? | Lane-Winrate minus Durchschnitt, Gewicht 0,6 |
| **Balance** | Schließt er eine Lücke (Schadensart, Frontline, Kontrolle)? | Regeln auf Riots Champion-Einstufung |
| **Mastery** (optional) | Deine Erfahrung mit dem Champion | Mastery-Punkte aus dem Client: höchstens +1,5, unter 20k Punkten 0. Voll nur bei Draft-Score ≥ 0, darunter weniger, ab −2 gar nicht. So wird ein viel gespielter, aber unpassender Champion nie zum Vorschlag. |

Δ2 ist bei lolalytics der Effekt eines Matchups oder einer Paarung, bereinigt um die allgemeine Stärke
beider Champions. Deshalb zählt die allgemeine Stärke nur einmal (in Meta), und Counter und Synergie
messen wirklich die konkrete Draft-Situation.

**Zuverlässigkeit.** Jeder statistische Wert wird mit `n / (n + K)` gewichtet (n = Spiele; K = 600 für
Matchups und Meta, 1500 für Synergien). Wenige Spiele ziehen einen Wert Richtung 0. Fehlt ein Wert, zählt
er als 0 und senkt die angezeigte Datenlage. Es wird nichts geschätzt. Champions mit unter 2 % Pickrate
werden vor allem von Spezialisten gespielt, deshalb zählt ihre Winrate bei Meta nur anteilig.

**Balance ist keine Statistik**, sondern eine feste Regel (höchstens +3, mindestens −2 Punkte). Die
Einstufung der Champions stammt von Riot.

Die Gewichte stehen oben in `src/advisor.js`.

## Wie der Spielplan entsteht

Grundlage sind die lolalytics-Daten genau dieses Matchups (Diamond II+):

- **Winrate nach Spiellänge** (0–15, 15–20, … 40+ Minuten), zusammengefasst zu Früh (0–20), Mitte (20–30)
  und Spät (30+). Spiele, die früh enden, gewinnt fast immer das Team, das früh vorne lag. Wer kurze
  Spiele gewinnt, gewinnt also die frühe Phase.
- **First Blood und erster Turm:** wie oft dein Team sie in diesem Matchup holt.
- **Sicherheit:** Jede Aussage wird gegen 50 % getestet. "gesichert" = 95 %, "Tendenz" = 80 %, darunter
  "offen". Bei "offen" behauptet die App keine Richtung.
- **Gründe:** Reichweite (Data Dragon), Mobilität, Kontrolle, Robustheit, Nah-/Fernkampf (Riots
  Champion-Einstufung). Ein Grund wird nur genannt, wenn er zur gemessenen Richtung passt. Beispiel:
  Hat ein Fernkämpfer gegen einen Assassinen früh keinen Vorteil, sagt die App das, statt "mehr Reichweite"
  als Vorteil zu behaupten.
- **Tipps** sind feste Regeln, abhängig von Rolle und Phase. Champion-spezifisches Wissen (Fähigkeiten,
  Combos) gibt es nicht.

Im Spiel bleibt der Plan aus der Champ Select sichtbar. Die App liest dabei nichts aus dem laufenden Spiel:
Werkzeuge, die die Minimap auslesen oder live Anweisungen geben, verbietet Riot.

## Daten

| Quelle | Wofür | Aktualisierung |
|---|---|---|
| Riot Data Dragon | aktueller Patch, Champion-Namen, Porträts | Prüfung alle 30 Minuten |
| CommunityDragon | Runen (Baum, Namen, Original-Icons), Riots Champion-Einstufung | bei neuem Patch |
| lolalytics | Winrate, Pickrate, Banrate, Matchups, Synergien, Runen, Builds, One-Tricks | Tier-Listen alle 6 h, Rest alle 12 h |
| pros.lol | letzte Solo-Queue-Spiele von Profispielern | alle 3 h |
| League-Client (lokal) | Champ Select: Picks, Bans, Hover, Positionen | etwa jede Sekunde |
| League-Client (lokal) | Spielerprofile: Rang, Match-Verlauf (50 Spiele), Mastery, Spiele und Timelines für den Rückblick | Profile 10 min |
| lolpros.gg | Profis und Semi-Profis (Name, Team, Position, Peak) | 24 h pro Riot-ID |
| op.gg (öffentliche Profilseite, optional) | Ränge aller Saisons, echte Bilanz, Spieler auf anderen Servern | 24 h pro Riot-ID |

- Filter für alle Statistiken: einstellbarer Rang (Standard Diamant II+), einstellbare Region (Standard alle), Ranked Solo/Duo, aktueller Patch.
- Oben rechts stehen Patch, Rang-Filter und das Alter der ältesten verwendeten Daten. Ein Klick lädt neu.
- Bei einem neuen Patch lädt die App alles neu. Hat der neue Patch im gewählten Rang noch weniger als
  ein Viertel der Spiele des Vorpatches, zeigt sie die Daten des Vorpatches und sagt das deutlich.
- Schlägt eine Aktualisierung fehl, erscheint eine Warnung. Daten, die älter als 7 Tage sind, werden
  nicht mehr verwendet.

### Einschränkungen der Quellen

- **lolalytics:** Die App nutzt dieselbe Schnittstelle wie die Website. Sie ist nicht offiziell
  dokumentiert und kann sich jederzeit ändern. Dann zeigt die App eine Warnung statt falscher Zahlen.
  Die Daten gehören lolalytics. Die App ist für den privaten Gebrauch gedacht und ruft sparsam ab
  (Cache, höchstens zwei Abrufe gleichzeitig, rund 15 Abrufe pro Champ Select).
- **Riot Games API:** nicht genutzt. Sie liefert keine fertigen Winrates. Man müsste selbst hunderttausende
  Spiele sammeln, und ein persönlicher Schlüssel läuft nach 24 Stunden ab.
- **pros.lol:** gleiche Art Schnittstelle wie lolalytics (gehört dazu). Meist 15 Spiele pro Champion:
  Die App zeigt deshalb Anzahlen statt Winrates.
- **U.GG, League of Graphs, probuildstats:** nicht genutzt. Sie sperren automatische Abrufe.
- Die Daten gelten für einen Patch. Am Anfang eines Patches und bei seltenen Matchups sind die
  Spielzahlen klein. Das zeigt die Datenlage an jeder Empfehlung.

## Testen ohne League

Zwei Terminals im Ordner:

```bash
npm run mock
```

```bash
npm run start:mock
```

Simuliert wird nur der Client: Lobby, Planung, Bans, Picks, Ladebildschirm, Spiel, Spielende mit Rückblick,
zehn erfundene Spielerprofile mit Verlauf, Spielersuche (z. B. `Shadow#ZED`) und Import. Alle Statistiken kommen
auch dann echt von lolalytics. Logik-Tests ohne Internet: `npm test`.

## Aufbau

```
src/main.js          Fenster, Ablauf, Verbindung der Teile
src/lcu.js           Verbindung zum League-Client
src/static-data.js   Patch, Champions, Runen, Champion-Einstufung
src/lolalytics.js    Statistik-Abrufe mit Cache und Fehlerbehandlung
src/cache.js         Cache auf der Festplatte
src/advisor.js       Bewertung: Picks und Bans
src/runes.js         Runenempfehlung
src/matchup.js       Spielplan: Wann und Wieso eines Matchups
src/pros.js          Pro-Spiele von pros.lol
src/champion.js      Champion-Seite (Build-Reihenfolge, Skills, Tipps, Matchups)
src/players.js       Spieler-Analyse und Profil der Spielersuche
src/suggest.js       Vorschläge der Spielersuche (Freunde, zuletzt mitgespielt)
src/lp.js            LP-Gewinn/-Verlust pro eigenem Ranked-Spiel
src/pool.js          Champion-Pool: Abdeckung der häufigen Gegner und Vorschläge
src/coach.js         Coach: Stärken und Schwächen über die letzten Spiele
src/theorycraft/     Deeper Item Thinking: Spieldaten, Formeln, Kampf-Simulation, Item-Vergleich, Texte
src/lolpros.js       Profi-Erkennung über lolpros.gg
src/recap.js         Rückblick nach dem Spiel
src/gamecoach.js     Coach pro Spiel im Rückblick (Zeugnis, Tode, Lane-Phase)
src/opgg.js          Saison-Historie und Bilanz von op.gg
renderer/            Oberfläche
```

## Deeper Item Thinking

Rechnet Items nach, statt nur Winrates zu zeigen. Auf der Champion-Seite als eigenes Widget (verschiebbar wie die anderen).

- **Panel:** Build-Schritt wählen (1./2./3. Item, nur Schritte mit mindestens zwei Optionen), Level (9/11/13/16; Standard
  9, 11 oder 13 je nach Schritt), Item A gegen Item B, mit ⇄ tauschen, unter „compare with“ die dritte Option als B.
  Darunter ein Satz als Fazit, neun Szenario-Karten (Schaden A gegen B, Vorsprung in %, ✓ = Ziel stirbt),
  Kill-Schwellen des vollen Combos, Gold, „wins when …“ für beide Items und Warnungen.
- **Was mitgerechnet wird:** die meistgebauten Items der Schritte davor, Schuhe nur wenn sie laut Statistik meist vor dem
  verglichenen Item fertig sind, Keystone, Scorch und Adaptive-Force-Splitter der Runenseite aus „Runen & Build“,
  Skill-Ränge aus der Fähigkeiten-Priorität. Die Fußzeile nennt Level, Items davor, Runen, Patch und Annahmen.
- **Texte** (`explain.js`): feste Vorlagen statt Sprachmodell, jede Zahl im Text steht so im Vergleich. Fazit „A ist fast
  überall stärker“ ab 7 von 9 Szenarien (und nicht schlechter bei den Kill-Schwellen), sonst situativ nach Burst/Poke,
  Teamfights und langen Kämpfen.
- **Grenzen:** Items ohne modelliertes Passiv zählen nur mit ihren Werten und bekommen einen Hinweis; nicht modellierte
  Keystones (z. B. Conqueror) fallen weg, auch mit Hinweis. Die Spieldaten lädt die App im Hintergrund (`service.js`),
  bis dahin zeigt das Panel einen Platzhalter.
- **Champ Select und Spielplan:** In „Your build“ schaltet **Meta | Deeper** um (wird gemerkt). Deeper zeigt pro
  Build-Schritt das meistgebaute gegen das zweithäufigste Item, das empfohlene fett und hervorgehoben, dazu eine Zeile:
  größte Vorsprünge (Poke, All-in), welche Gegner der volle Combo allein tötet, und der Teamfight (2 Rotationen gegen
  alle bekannten Gegner). Empfohlen wird nach Szenario-Siegen, Kills (×2) und Teamfight (×2), bei knappem Ergebnis
  „Both are fine“. Klick auf die Zeile öffnet die Champion-Seite mit genau diesem Vergleich.
- **Gegnerprofile** (`enemies.js`): Leben, Magieresistenz und Rüstung aus den Grundwerten des Champions (Data Dragon) auf
  deinem Level, plus Lebens-Splitter und eine grobe Item-Schätzung nach Klasse (pro Item: Tank +400 HP/+20 MR/+30 Rüstung,
  Fighter +300/+10/+15, Support +150/+5/+5, Magier +60 HP/+5 Rüstung, Assassine +30 HP, Schütze nichts). Gegner haben so viele Items wie du nach dem Kauf.
  Sind die Gegner noch unbekannt, steht dort das allgemeine Fazit aus den festen Szenarien.
- **Hover-Fenster:** Items aus den Deeper-Zeilen bekommen im Spielplan und im Runen-Panel eine Zeile
  „vs Blackfire Torch: +28% poke, +12% all-in, ±0% teamfights“.

- **Daten:** CommunityDragon-Spieldateien des Patches (Fähigkeiten mit Werten pro Rang und Riots Formeln, Item-Konstanten).
  Data Dragon enthält diese Zahlen nicht mehr; nur fehlende Abklingzeiten (z. B. Lux Q) kommen aus Data Dragon.
  Dazu die Grundwerte des Champions (AD, Rüstung, Leben pro Level) und ältere „Effect Amounts“ (z. B. Kha'Zix).
  Pro Patch verkleinert unter `coach-data/theorycraft/` gespeichert.
- **Formeln** (`calc.js`): wertet Riots Rechenbausteine aus (auch uneinheitlich geschriebene Namen wie `rAPCoefficient`);
  unbekannte Bausteine werfen einen Fehler statt 0. Auch Werte des Ziels (Zeds Passiv: % max. Leben) und Verweise auf Unterformeln.
- **Item-Modelle** (`items.js`): Luden's Echo (6 Echos, übrige mit 20 % aufs Hauptziel, 12 s), Blackfire Torch (Brand 3 s,
  +4 % AP pro brennendem Champion), Stormsurge (25 % max. HP in 2,5 s -> Squall nach 2 s), Shadowflame (+20 % unter 40 % HP),
  Liandry's (Brand 2 % max. HP/s, bis +6 % Schaden im Kampf), Malignance (+20 Haste auf R, Bodenbrand und −10 MR nach R),
  Night Harvester (125 + 15 % AP pro Champion, 30 s), Riftmaker (bis +8 % Schaden, AP aus Bonus-Leben),
  Archangel's/Seraph's (AP aus Bonus-Mana), Rocketbelt (Aktive zum Combo-Start). Reine Werte: Rabadon (+30 % AP), Void Staff
  und Cryptbloom (% Durchdringung), Sorcerer's Shoes, Zhonya's, Morello, Rylai's, Banshee's, Cosmic Drive.
  Assassinen: Lich Bane (Spellblade nach jeder Fähigkeit, 1,5 s), Voltaic Cyclosword (Energized: 8 % aktuelles Leben und
  +15 Lethality, einmal pro Kampf), Bastionbreaker (True-Schaden auf Fähigkeiten, 20 s), Lord Dominik's (bis +15 % nach
  Bonus-Leben), The Collector (Exekution unter 5 %), Duskblade (bis +16 % auf Fähigkeiten nach fehlendem Leben), Black Cleaver
  (−6 % Rüstung pro Stapel), Profane Hydra (Aktive zum Start, Cleave), Opportunity (+11 Lethality), Prowler's Claw (10 %
  aktuelles Leben aus dem Busch). Reine Werte: Youmuu's, Eclipse, Serylda's, Serpent's Fang, Axiom Arc, Hubris, Edge of Night.
  Das Verhalten steht im Code, alle Zahlen kommen aus den Spieldaten.
- **Runen** (`runes.js`): Electrocute, Arcane Comet (Distanz-Bonus als Annahme, Standard halbe Reichweite), Dark Harvest
  (Seelen als Annahme), First Strike, Scorch, Adaptive-Force-Splitter. Electrocute, Comet und Dark Harvest skalieren auch mit
  Bonus-AD und machen adaptiven Schaden (physisch bei mehr Bonus-AD als AP); bei AD-Champions gibt ein Splitter 5,4 AD. Die Zahlen stehen nur im Beschreibungstext von
  `perks.json` und werden per Muster gelesen; passt ein Text nicht mehr, gilt die Rune als nicht modelliert.
- **Simulation** (`sim.js`): Zeitachse mit Rotationen, Pausen (0/6/12 s), mehreren Zielen, Bränden, Schaden über Zeit,
  Mehrfachtreffern mit Steigerung (Xerath R), Exekutionen (Veigar R), % max. Leben (Malzahar R) und verzögerten Treffern;
  Abklingzeiten mit Ability Haste, Magieresistenz nach Durchdringung und MR-Senkung. Ziele können verletzt starten.
  Die Trainingspuppe hat 1700 max. HP für Effekte nach % Leben, stirbt aber nie. Annahme: jede Fähigkeit trifft.
  Physischer Schaden mit Rüstung: erst %-Rüstungsdurchdringung, dann Lethality als feste Durchdringung (1 Lethality = 1 Rüstung,
  steht in den Annahmen). Auto-Attacks (100 % AD) nur, wo das Combo-Skript sie nennt, mit On-Hit-Effekten. Dazu Markierungen
  (Zed R), Isolation (Kha'Zix Q nur gegen ein Ziel), Schaden pro weiterem Ziel (Diana R), % max. Leben (Evelynn E),
  %-MR-Senkung (Evelynn W) und Krit unter einer Lebensschwelle (Evelynn R).
- **Vergleich** (`compare.js`): neun Szenarien (Poke, Ultimate allein, voller Combo, 1–3 Rotationen mit Pausen, 2 und 4 Ziele),
  Kill-Schwellen gegen Squishy (1500 HP/30 MR/60 Rüstung), Bruiser (1700/50/90), Tank (2500/90/150); bei AD-Champions zeigt
  die App Rüstung statt MR, Gold und Schaden pro 1000 Gold, „Wins when“, Warnungen.
- **Geprüft** gegen zwei Community-Vergleiche: Luden's gegen Blackfire (gleiche Gewinner in allen sechs Szenarien) und
  Stormsurge gegen Shadowflame (Stormsurge vorn bei einer großen Schadensinstanz und knapp im Combo, Shadowflame-Krit ≈ 25 Schaden).
- **Champions bisher:** Magier Syndra, Orianna, Ahri, Lux, Viktor, Veigar, Annie, Xerath, Vex, Malzahar; Assassinen Zed, Talon,
  Kha'Zix (physisch) und LeBlanc, Diana, Evelynn, Akali (magisch, mit Auto-Attacks) (Combo-Skripte mit
  Reihenfolge, Treffern und Annahmen in `combos.js`; Skill-Ränge pro Level aus der Priorität, z. B. Q > W > E).

## Hinweise

Rift Coach ist ein kostenloses Fan-Projekt für den privaten Gebrauch. Die Statistiken gehören den jeweiligen Seiten
(lolalytics, pros.lol, lolpros.gg, op.gg); die App ruft sie sparsam und mit Cache ab und kann jederzeit von ihnen
gesperrt werden. Nicht mit lolalytics, pros.lol, lolpros.gg oder op.gg verbunden.

Rift Coach isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially
involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or
registered trademarks of Riot Games, Inc.
