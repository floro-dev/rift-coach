# Werbevideo (Blender)

Kurzvideo für TikTok/Reels: 1080 × 1920, 30 fps, 21 Sekunden, Eevee. Material sind die Screenshots aus
`docs/images` (nur erfundene Mock-Spieler).

| Datei | Inhalt |
|---|---|
| `helpers.py` | Farben, Schriften, Bausteine (Screenshot-Ebenen, Texte, Schlüsselbilder) |
| `setup.py` | leere Szene, Format, Kamera, Glow, MP4-Ausgabe |
| `scenes_1_2.py` | Untertitel, Titel „CHAMP SELECT“ mit Timer-Ring, Fragezeichen-Kacheln |
| `scenes_3_7.py` | App-Fenster mit Pick-Karte, Kluft mit Phasen, Runen-Import, Spielerkarten mit S+-Münze, Logo |
| `changes_v2.py` | Version 2: echte Champions und Minimap (Data Dragon), Import-Knopf in 3D, Schluss „Link in bio“ |
| `sharpen_v2.py`, `polish_v2.py`, `polish_v3.py` | schärfere Screenshots (App mit Faktor 1,6), Feinschliff, S+ als Goldbuchstaben |
| `preview.py` | einzelne Vorschaubilder (`FRAMES`, `PCT` vorher setzen) |

## Neu bauen

Bilder laden: Minimap und Ladebildschirm-Artworks von Riots Data Dragon nach `video/assets/`, App-Screenshots mit
`--force-device-scale-factor=1.6` nach `video/assets/hi/` (Namen `hi_picks.png`, `hi_gameplan.png`, `hi_players.png`).
Beide Ordner sind nicht im Repository.

Die Skripte finden den Projektordner über die gespeicherte `.blend`-Datei in `video/`; für eine neue, ungespeicherte
Szene vorher die Umgebungsvariable `RIFT_COACH_ROOT` auf den Projektordner setzen.

In Blender (MCP-Add-on oder Scripting-Tab) nacheinander ausführen: `setup.py`, `scenes_1_2.py`, `scenes_3_7.py`,
`changes_v2.py`, `sharpen_v2.py`, `polish_v2.py`, `polish_v3.py`.

## Rendern

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b video\rift-coach-promo.blend -a
```

Das Video landet in `video/render/` (nicht im Repository). Musik am besten direkt in TikTok wählen.
