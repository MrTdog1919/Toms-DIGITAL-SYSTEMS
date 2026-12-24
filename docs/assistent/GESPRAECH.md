# Gesprächsmodus

Stand 24.12.2026, v0.33.0. Code: `app.js` (`gs…`), reine Textlogik: `assistent.js` (`saetze`, `sprechText`, `jaNein`, `sprachBefehl`), Test: `tests/gespraech-test.js`.

## Ablauf
Knopf (Wellen) → „Ich höre.“ → zuhören → KI fragen → satzweise vorlesen → wieder zuhören.
Zweimal Stille führt zur Pause. Beim Wechsel in eine andere App geht das Gespräch auf Pause, die App-Sperre beendet es.

## Warum so gebaut (iPhone)
- WebKit-Fehler [321436](https://bugs.webkit.org/show_bug.cgi?id=321436), offen: Seit iOS 27 bleibt die Spracherkennung taub, wenn die vorige Aufnahme mit `stop()` oder `abort()` beendet wurde. Laut mehreren Berichten dort hilft: `continuous=false`, Aufnahmen von selbst enden lassen und vor jeder Aufnahme kurz sprechen. Genau so läuft der Modus auf dem iPhone.
- Während das iPhone spricht, hört es nichts (gleicher Bericht). Unterbrechen geht darum nur durch Antippen.
- WebKit-Fehler [225298](https://bugs.webkit.org/show_bug.cgi?id=225298): In Apps auf dem Home-Bildschirm war die Erkennung lange gar nicht verfügbar. Neuere Berichte sind gemischt. Meldet das Gerät „nicht erlaubt“, wechselt der Modus zu Schreiben oder Tastatur-Mikrofon.
- Siri oder die Diktierfunktion muss am iPhone eingeschaltet sein.

## Datenschutz
Ton verarbeitet das Gerät bzw. der Browser (Apple, Google), CentPilot lädt keine Aufnahme hoch. An die KI geht nur der erkannte Text, wie beim Tippen.

## Nicht geprüft
Der Test bildet Mikrofon und Stimme nach. Echte Geräte prüft er nicht.

## Weiterer Ausbau
Eigene Spracherkennung über einen Server (wie ChatGPT) würde das iPhone-Problem umgehen, kostet aber pro Minute und schickt Ton an einen Anbieter. Nur nach Freigabe.
