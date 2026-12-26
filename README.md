# CentPilot (Web-App / PWA)

Finanz-Überblick für Menschen mit ADHS. Läuft im Browser und lässt sich auf dem iPhone wie eine App installieren. **Daten liegen auf dem Gerät.** Optional: Gerätesync per Sync-Passwort und Bankabruf über einen eigenen Supabase-Server (siehe `sync/ANLEITUNG.md`).

**Für Entwickler:** Aufbau, Versionen, Builds, Tests und Freigabe-Ablauf stehen in [`docs/ENTWICKLUNG.md`](docs/ENTWICKLUNG.md).

## Funktionen (v0.19.0)

- **Proaktive Hinweise:** Pilot warnt von selbst bei Budget-Tempo, Töpfen, Engpass, Sparzielen und ungewöhnlichen Ausgaben, mit Zahlen und Kennzeichnung Prognose/Auffällig
- **Suche für alles:** Suchfeld oben auf Heute und 🔍 auf jeder Seite (Buchungen, Abos, Notizen, Hilfe, Seiten), offline
- **Erkennung Abos & Fixkosten:** regelbasiert auf dem Gerät, Vorschläge übernehmen/anpassen/ablehnen; KI-Hilfe optional (nur mit eigenem Schlüssel)
- **Wissen:** eigene Notizen + Offline-Suche, nur im Gerät
- **Startseite anpassen** (Kacheln verschieben, größer/kleiner, ausblenden), **Ruhig-Modus** mit einer Taste
- **Symbole je Kategorie, Firmenlogos** (abschaltbar unter Mehr → Einstellungen)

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
- `app.js`, `app.css`, `index.html` – Oberfläche
- `sw.js`, `manifest.webmanifest`, `icons/` – Installation & Offline
- `dev/` – Entwickler-Version (gebaut, nicht von Hand ändern)
- `native/` – Android-/iOS-Hülle um `dev/`
- `sync/` – Server-Funktionen (Supabase) für Gerätesync, Bankabruf und optionale KI
- `tests/` – Browser-Tests (Playwright), `tools/` – Build- und Prüfskripte
- `wartung.html`, `wartung.json` – Wartungsseite mit Schalter

## Auf dem iPhone installieren
1. Die veröffentlichte Adresse in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. CentPilot startet danach als eigene App, auch offline.

## Lokal starten
`python3 -m http.server 8000` im Ordner, dann http://localhost:8000 öffnen.

Nur fiktive Beispieldaten.

## Eine App mit Testmodus (seit v0.39.0)
Haupt-App und Entwickler-Version sind derselbe Code. Testen: Mehr → Daten → **Testmodus**. `/dev/` ist dieselbe App mit fest eingeschaltetem Testmodus und bleibt vorerst. Einzelheiten: [docs/projekt/EINE-APP.md](docs/projekt/EINE-APP.md).
- Adresse: https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/ (eigenes Symbol mit „DEV“)
- Eigener Speicher (`centpilot.dev.v1`), die Haupt-App (`moneypilot.v1`) bleibt unberührt
- Liest deine Daten und Bankumsätze per Sync-Passwort, **schreibt nie zurück** (kein `state-put`, Bank verbinden/trennen gesperrt)
- Bauen: `node tools/build-dev.mjs` (aus dem Hauptordner), prüfen: `node tests/dev-test.js http://localhost:8000/dev/`
- Ablauf: neue Funktion mit `if (DEV) …` einbauen → Tom testet im Testmodus → bei Okay die Bedingung entfernen, danach die Beta

### Erkennung Abos & Fixkosten (seit v0.16.0 auch live)
- Erkennt wiederkehrende Abbuchungen auf dem Gerät, ohne KI-Dienst und ohne Kosten: gleicher Empfänger (bereinigt, auch PayPal), ähnlicher Betrag (±15 %), regelmäßiger Abstand (monatlich, vierteljährlich, halbjährlich, jährlich)
- Vorschläge unter Mehr → Fixkosten & Abos: Übernehmen / Anpassen / Nein, „Alle sicheren übernehmen“, Rückgängig
- Übernommene Merkmale ordnen neue Bankbuchungen automatisch zu (Speicher `centpilot.dev.v1.erkennung`, je Gerät)
- Optional KI-Hilfe für unklare Fälle: `sync/ki-erkennung/index.ts` (Supabase-Funktion, Claude Haiku 5.5), Einrichtung in `sync/KI-ANLEITUNG.md`
- Test: `node tests/erkennung-test.js` (Rechenkern) bzw. mit Adresse für den Browser-Test
- **Wissen** (seit v0.16.0 auch live): Mehr → Wissen. Eigene Notizen + Offline-Suche über Fixkosten, Einnahmen, Schulden, Ziele, Limits, Regeln und Hilfe. Ohne KI, ohne Server. Notizen liegen nur im Gerät (`<Speicher>.wissen`), nicht im Sync, nicht im Backup (eigener Export). Bankumsätze werden nicht durchsucht. Test: `node tests/wissen-test.js http://localhost:8000/dev/`
