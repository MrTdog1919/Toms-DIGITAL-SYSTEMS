# Änderungen

## Dev: Pilot (4.12.2026) – nur Entwickler-Version (Dev-Patch `tools/dev-patches/20-pilot.patch`)
- Neu: „Pilot“ – Hilfe und Wissen auf einer Seite (Mehr → 🧭 Pilot, `#mehr/pilot`; `#mehr/hilfe` und `#mehr/wissen` leiten weiter)
- Fragen in normaler Sprache, ohne Sprachmodell und ohne Server: Ausgaben je Kategorie/Händler/Zeitraum, „Kann ich mir 80 € leisten?“, Tagesbudget, Monatsstand, Kontostand, Abbuchungen und Gehalt, Abos/Fixkosten (teuerstes, kündigen), Schulden, Sparziele, Vergleich zum Vormonat; sonst Suche in Wissensdatenbank, Notizen und App-Einträgen
- Eine Antwort-Karte mit großer Zahl, dazu 2–4 verknüpfte Seiten/Einträge/Notizen/Artikel; letzte 3 Fragen; Suche (🔍) bietet „Pilot fragen: …“
- Neue Datei `wissen-db.js` (Wissensdatenbank, offline); Rechenlogik in `core.js` unter `MP.pilot`. Alles lokal, keine Netzaufrufe; keine Rechts-, Steuer- oder Anlageberatung

## v0.16.0 (4.12.2026) – Haupt-App
- Übernimmt alles aus der Entwickler-Version: Erkennung von Abos & Fixkosten (Dev v0.14.0, KI-Knopf optional), Wissen/Notizen offline, eine Suche für alles oben auf Heute, aufgeräumtes Mehr, kompaktere Ansicht, Symbole je Kategorie und Firmenlogos (abschaltbar) – Details unten bei Dev v0.14.0–v0.16.0

## Dev v0.16.0 (4.12.2026) – nur Entwickler-Version
- Kompakter: kleinere Überschriften, Abstände, Kacheln und Tagesbudget-Karte; Tippflächen bleiben mind. 44 px
- Buchungen, Fixkosten und Einnahmen mit Symbol und Farbe je Kategorie (🛒 Lebensmittel, 📺 Abos, 🏠 Wohnen …)
- Echte Firmenlogos für ca. 70 bekannte Firmen (Netflix, Amazon, REWE, Telekom …) über DuckDuckGo-Icons. Abgefragt wird nur die Webadresse der Firma, nie Beträge; jedes Logo wird einmal geladen und im Gerät gespeichert (Service Worker, Cache „cp-logos“). Ohne Internet oder ausgeschaltet: farbiger Kreis mit Buchstabe. Schalter: Mehr → Einstellungen → Firmenlogos (je Gerät)
- Datenschutz-Übersicht um Firmenlogos ergänzt

## Dev v0.15.0 (4.12.2026) – nur Entwickler-Version
- Neu: Eine Suche für alles. Großes Suchfeld ganz oben auf „Heute“ (auch im Ruhig-Modus) und 🔍 oben rechts auf jeder Seite
- Findet Buchungen (auch per Betrag, z. B. „12,50“), Fixkosten/Abos, Einnahmen, Schulden, Ziele, Limits, Regeln, Notizen, Hilfe und Seiten der App („Backup“, „Regeln“ …). „In Umsätze zeigen“ übernimmt den Suchbegriff
- Läuft nur auf dem Gerät, offline, ohne Netzverkehr
- Aufgeräumt: „Mehr“ ohne doppelte Ausblick-Kachel (Tab unten) und ohne Einleitungssatz; „Monate im Überblick“ jetzt eingeklappt unter „Umsätze“; doppelte kleine „‹ Mehr“-Links entfernt (Zurück-Taste oben bleibt). Mehr auf iPhone SE: 1.685 → 1.225 px
- ADHS: „Rückgängig“ bleibt 10 statt 6 Sekunden sichtbar; Hinweistexte 14 px statt 13 px; Tippflächen (Zurück, Import-Link, Erkennung, Monate) mind. 44 px
- Dev-Patch: tools/dev-patches/zz-suche-aufraeumen.patch · Test: tests/suche-test.js

## Dev v0.14.0 (4.12.2026) – nur Entwickler-Version
- Neu: Automatische Erkennung von Abos und Fixkosten aus den Umsätzen (regelbasiert, läuft auf dem Gerät, keine Kosten, keine Daten an Dritte)
- Vorschläge bestätigen, anpassen oder ablehnen; bestätigte Abos ordnen künftige Buchungen automatisch zu
- „Zu erledigen“ zeigt einen Sammelhinweis statt einzelner „Mögliches Abo“-Zeilen
- Optional: KI-Hilfe für unklare Fälle (Knopf, mit Nachfrage). Supabase-Funktion `ki-erkennung` mit Claude Haiku 5.5, Schlüssel nur als Secret. Ohne Schlüssel keine Kosten. Anleitung: sync/KI-ANLEITUNG.md
- Tests: tests/erkennung-test.js (nur fiktive Daten, KI-Antworten simuliert)

## v0.13.1 (3.12.2026)
- Ruhig-Modus mit nur einer Taste „Alles anzeigen“
