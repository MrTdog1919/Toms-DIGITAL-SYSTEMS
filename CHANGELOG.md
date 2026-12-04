# Änderungen

## Dev v0.14.0 (4.12.2026) – nur Entwickler-Version
- Neu: Automatische Erkennung von Abos und Fixkosten aus den Umsätzen (regelbasiert, läuft auf dem Gerät, keine Kosten, keine Daten an Dritte)
- Vorschläge bestätigen, anpassen oder ablehnen; bestätigte Abos ordnen künftige Buchungen automatisch zu
- „Zu erledigen“ zeigt einen Sammelhinweis statt einzelner „Mögliches Abo“-Zeilen
- Optional: KI-Hilfe für unklare Fälle (Knopf, mit Nachfrage). Supabase-Funktion `ki-erkennung` mit Claude Haiku 5.5, Schlüssel nur als Secret. Ohne Schlüssel keine Kosten. Anleitung: sync/KI-ANLEITUNG.md
- Tests: tests/erkennung-test.js (nur fiktive Daten, KI-Antworten simuliert)

## v0.13.1 (3.12.2026)
- Ruhig-Modus mit nur einer Taste „Alles anzeigen“
