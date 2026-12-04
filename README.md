# CentPilot (Web-App / PWA)

Finanz-Überblick für Menschen mit ADHS. Läuft im Browser und lässt sich auf dem iPhone wie eine App installieren. **Alle Daten bleiben auf dem Gerät** (kein Server, kein Konto).

## Funktionen (v0.13.0)

- Neu in v0.13.0: Startseite anpassen (Kacheln verschieben, größer/kleiner, ausblenden; lange drücken oder „Startseite anpassen“)

- **Heute:** Tagesbudget bis Monatsende, Ampel, Restbudget ohne Doppelzählung (geplant vs. gebucht)
- **Kaufcheck:** Ja / Knapp / Nein, bei „Knapp“ Merkliste mit 24-Stunden-Regel
- **Zu erledigen:** fehlende Abbuchungen, unkategorisierte Umsätze, Dubletten, mögliche Abos, überzogene Töpfe
- **Umsätze:** schnell eintragen (+), Monatsansicht, Filter (Alle, Ausgaben, Einnahmen, Umbuchungen, Hinweise)
- **CSV-Import:** Spaltenerkennung (Sparkasse, ING u. a.), Auto-Kategorien per Regeln, Dublettenprüfung
- **Bankabruf:** zweimal täglich automatisch über Enable Banking + Supabase (siehe `sync/ANLEITUNG.md`)
- **Einnahmen:** Einnahmeart wählen (Gehalt, Prämie, Erstattung, Zuschuss, Sonstiges), einmalig oder jeden Monat; „Nächste Einnahme“ auf Heute (zählt erst, wenn das Geld da ist)
- **Zurück:** Zurück-Taste oben links auf jeder Unterseite; als iPhone-App vom linken Rand nach rechts wischen; Android-Zurück-Geste und Safari/Chrome-Wischen führen über den Verlauf zur Startseite
- **Ruhiger Einstieg (Nutzertest 01.12.2026):** einmalige Wahl Ruhig/Alles, „Pause“ statt „Stopp“, Warnung nur einmal, kurzes Eintrage-Fenster (Rest unter „Mehr Angaben“), Suche verzeiht Tippfehler, ↓/↑ bei Beträgen, Einstellung „Beträge runden“, Import-Anleitung in Schritten
- **Ausblick (Tab):** Abbuchungen und Einnahmen der nächsten 30 Tage, geschätzter Kontostand-Verlauf, tiefster Stand, Warnung unter Puffer
- **Kündigen:** bei jedem Abo „Kündigen …“: Text wird erstellt, Versand über das eigene Mail-Programm (mailto, kein Server), Hinweise für Netflix/Amazon/Disney+/Spotify, Nachfrage nach 7 Tagen
- **Mehr als Kacheln** + **Hilfe** (offline, durchsuchbar)
- **Fixkosten & Abos, Regelmäßige Einnahmen, Schulden, Kategorien/Limits, Regeln, Einstellungen, Backup (JSON)**

Logik übernommen aus der Excel-Version v0.2 (Demo-Werte: Restbudget 1.979,04 €, Tagesbudget 123,69 € am 15.11.2026).

## Dateien
- `core.js` – Rechenkern ohne Oberfläche (in Node testbar: `node test.js`)
- `tests/start-test.js` – Starttest im Browser mit Altdaten + Sync (Playwright, Supabase wird blockiert)
- `app.js`, `app.css`, `index.html` – Oberfläche
- `sw.js`, `manifest.webmanifest`, `icons/` – Installation & Offline

## Auf dem iPhone installieren
1. Die veröffentlichte Adresse in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. CentPilot startet danach als eigene App, auch offline.

## Lokal starten
`python3 -m http.server 8000` im Ordner, dann http://localhost:8000 öffnen.

Nur fiktive Beispieldaten.

## Entwickler-Version (`/dev/`)
Zum Testen neuer Funktionen mit deinen echten Daten, bevor sie in die Haupt-App kommen.
- Adresse: https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/ (eigenes Symbol mit „DEV“)
- Eigener Speicher (`centpilot.dev.v1`), die Haupt-App (`moneypilot.v1`) bleibt unberührt
- Liest deine Daten und Bankumsätze per Sync-Passwort, **schreibt nie zurück** (kein `state-put`, Bank verbinden/trennen gesperrt)
- Bauen: `node tools/build-dev.mjs` (aus dem Hauptordner), prüfen: `node tests/dev-test.js http://localhost:8000/dev/`
- Ablauf: neue Funktion → zuerst nur `dev/` aktualisieren → Tom testet → bei Okay in den Hauptordner (Live) und die Beta

### Nur in der Entwickler-Version: Erkennung Abos & Fixkosten (Dev v0.14.0)
- Liegt als `tools/dev-patches/erkennung-abos.patch` (Live bleibt unverändert, bis Tom freigibt)
- Erkennt wiederkehrende Abbuchungen auf dem Gerät, ohne KI-Dienst und ohne Kosten: gleicher Empfänger (bereinigt, auch PayPal), ähnlicher Betrag (±15 %), regelmäßiger Abstand (monatlich, vierteljährlich, halbjährlich, jährlich)
- Vorschläge unter Mehr → Fixkosten & Abos: Übernehmen / Anpassen / Nein, „Alle sicheren übernehmen“, Rückgängig
- Übernommene Merkmale ordnen neue Bankbuchungen automatisch zu (Speicher `centpilot.dev.v1.erkennung`, je Gerät)
- Optional KI-Hilfe für unklare Fälle: `sync/ki-erkennung/index.ts` (Supabase-Funktion, Claude Haiku 5.5), Einrichtung in `sync/KI-ANLEITUNG.md`
- Test: `node tests/erkennung-test.js` (Rechenkern) bzw. mit Adresse für den Browser-Test
- Dev-Funktion **Wissen** (`tools/dev-patches/wissen.patch`): Mehr → Wissen. Eigene Notizen + Offline-Suche über Fixkosten, Einnahmen, Schulden, Ziele, Limits, Regeln und Hilfe. Ohne KI, ohne Server. Notizen liegen nur im Gerät (`<Speicher>.wissen`), nicht im Sync, nicht im Backup (eigener Export). Bankumsätze werden nicht durchsucht. Test: `node tests/wissen-test.js http://localhost:8000/dev/`
