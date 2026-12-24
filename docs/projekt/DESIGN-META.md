# Design nach Meta-Vorbild (v0.35.0, 24.12.2026)

Wunsch (Tom, 24.12.): „Design optimieren, nimm als Leitfaden die Meta Design und lehne sie daran an.“
Umsetzung: eigene CSS-Ebene am Ende von `app.css` („Meta-Leitfaden“) plus großer Seitentitel (`kopfGross()` in app.js). Funktionen, Plätze (Kernstamm) und Farben bleiben.

## Was übernommen wurde (Muster, keine Marke)
| Muster | Umsetzung |
|---|---|
| Heller Kopf, Fläche wie die Seite | `.top` in `--card`; in der Home-Bildschirm-App bleibt der Streifen hinter der Uhr dunkel, damit die weiße Uhrzeit lesbar bleibt (`black-translucent`). |
| Großer Seitentitel, oben erst beim Scrollen | IntersectionObserver auf `#view h1`, Name oben nur unsichtbar (Text bleibt für Tests und Vorlese-Programme). |
| Runde graue Symbol-Knöpfe | Suche und Einstellungen: sichtbar 40 px, Tippfläche 44 px. |
| Zweitknöpfe grau gefüllt, ohne Rahmen | `.btn.sec`, Chips, Filter, Segmente: `--fill`. Gewählt = helles Akzent-Blau. |
| Eingaben grau gefüllt | beim Tippen weiß mit Akzentkante. Suchfeld als Pille. |
| Flache Leiste | aktives Symbol in Akzentfarbe mit Strich oben; KI bleibt in der Mitte hervorgehoben, schwebt aber nicht mehr. |
| Runde Symbole in Listen | `.tg-ic`, `.dv-ic` usw. |
| Blatt mit Griff | `.sheet-card::before`. |
| Raster | Ecken 10/14/16 px, 4er-Abstände (angelehnt an Meta Astryx: 8/12/16 px, 0,25-rem-Schritte). |

Leitlinien: Facebook-Gestaltungsregeln (universal, menschlich, klar, einheitlich „Reduce, reuse, don't redesign“, nützlich, schnell, transparent).

## Bewusst nicht übernommen
- Keine Meta-Farben, keine Meta-Schrift, keine Logos: Die Meta-Marke darf nur mit Genehmigung genutzt werden, die „Design at Meta“-Vorlagen nur für Prototypen, nicht kommerziell. CentPilot soll verkaufbar bleiben.
- Kein Code aus Astryx (React/StyleX, CentPilot ist reines JS).
- Kontrast-Modus, Schriftgrößen, Ecken-Einstellung und Akzentfarben gelten weiter.

## Quellen
- https://principles.design/examples/facebook-design-principles
- https://astryx.atmeta.com/docs/tokens (Raster, Ecken, Abstände)
- https://www.meta.com/design-at-meta/license/ (Vorlagen nur für Prototypen)
- https://www.meta.com/en-gb/brand/resources/meta/company-brand/ (Marke nur mit Genehmigung)
