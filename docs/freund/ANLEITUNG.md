# CentPilot Beta für Freunde

**Adresse:** https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/freund/ (am Handy öffnen, dann „Zum Home-Bildschirm“)

## Was der Tester bekommt
- Alle Funktionen von Dev (Heute, Planen, Umsätze, Mehr mit Kochen, Fokus, Routinen, Suche …) mit **eigenen Daten auf dem eigenen Gerät**.
- Ohne Einrichtung: Kontostand eintragen oder CSV aus dem Online-Banking importieren (Mehr → Kontoauszug importieren).
- **Feedback an Tom** (Mehr → Feedback): geht direkt in Toms Feedback-Tabelle, ohne E-Mail. Mitgeschickt wird nur Text, Art, zuletzt geöffnete Seite (nur der Name, z. B. `#umsaetze`), genauer Stand der App (z. B. „Beta v0.38.0 (25.12.2026 09:20 UTC)“), Gerätetyp und freiwillig der Vorname. Gegen Spam speichert der Server dazu einen Prüfwert der Internetadresse. Keine Konto- oder Finanzdaten.

## Eigener Bankabruf (Mehr → Sync & Bank, ca. 30 Minuten, einmalig)
Der Tester richtet seinen **eigenen** Server ein. Tom hat darauf keinen Zugriff, und der Tester hat keinen Zugriff auf Toms Server. Der Assistent in der App führt durch 6 Schritte:
1. Supabase-Konto und Projekt „centpilot“ (Frankfurt, kostenlos)
2. Datenbank: SQL aus der App kopieren und im SQL Editor ausführen
3. Server-Funktion `mp-sync`: Code aus der App kopieren, im Editor einfügen, „Verify JWT“ ausschalten
4. Enable Banking: Anwendung „Production“ mit der Beta-Adresse als Weiterleitung, eigenes Konto verknüpfen
5. Drei Secrets: `EB_APP_ID`, `EB_PRIVATE_KEY`, `MP_TOKEN`
6. In der App Projekt-Adresse und Sync-Passwort eintragen, „Verbindung prüfen“

Danach in Mehr → Sync & Bank die Bank auswählen und freigeben. Abruf per Knopf „Jetzt abrufen“ (Bankgrenze ca. 4 pro Tag). Der automatische Abruf morgens und abends ist optional (siehe unten).

### Optional: automatischer Abruf morgens und abends
In Mehr → Sync & Bank oben auf „Automatischer Abruf“ tippen, „SQL kopieren“, im Supabase SQL Editor einfügen und auf Run tippen. Danach ruft dein Server die Bank täglich um 6 und 18 Uhr (Winterzeit) ab. Abschalten: `select cron.unschedule('mp-sync-morgens'); select cron.unschedule('mp-sync-abends');`. Das SQL folgt dem Muster von Toms Server, wurde aber mit einem fremden Supabase-Projekt noch nicht live ausprobiert.

## Was in der Beta bewusst fehlt
KI-Chat, Baukasten und Google Kalender (sie laufen über Toms Schlüssel und Budget), Gerätesync auf Toms Server (auch nicht in Planen → Optionen, dort gibt es Export und Import). Alles andere läuft lokal.

Firmenlogos (DuckDuckGo) sind aus, bis der Tester sie im Profil oder unter Einstellungen einschaltet.

## Betrieb (Tom)
- Bauen: `node tools/build-dev.mjs && node tools/build-freund.mjs` (CI prüft beides).
- Feedback lesen: Supabase → Table Editor → `cp2_feedback`, oder Claude bitten („Feedback lesen“).
- Server: Tabelle `cp2_feedback` (sync/beta-feedback/schema.sql) und Funktion `beta-feedback` (verify_jwt aus, Limit 10 je Absender und 120 gesamt pro Stunde).
- Tests: `node tests/freund-test.js http://localhost:8000/freund/` und `node tests/beta-feedback-test.mjs`.
