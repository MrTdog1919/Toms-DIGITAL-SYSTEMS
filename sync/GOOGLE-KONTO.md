# Google-Konto mit CentPilot verknüpfen (Kalender, Postfach, Google Tasks, Google Drive)

Eine Anmeldung bei Google reicht für alles. Tasks und Drive (ab v0.36.0) nutzen dieselbe Freigabe wie der Kalender (`cp2_gcal`). Die Anmeldung läuft über die Supabase-Funktion `gcal`, das Postfach selbst über `gmail`.
Die Google-Freigabe (Refresh-Token) liegt nur verschlüsselt auf dem Server (Tabellen `cp2_gcal`, `cp2_gmail`), nie in der App oder im Repo.

## Verbinden (in der App)
Mehr → Verbindungen → **Google-Konto verbinden** → Konto wählen → „Google hat diese App nicht überprüft“ → Weiter → **Alle auswählen** → Weiter.
Danach zeigt `google.html`, was geklappt hat. Die App merkt es von selbst.

## Was Google wissen muss (einmalig, Google Cloud)
| # | Was | Stand 24.12.2026 |
|---|-----|------------------|
| 1 | Projekt mit **Google Calendar API** und **Gmail API** (Bibliothek → Aktivieren) | Kalender läuft. Ist Gmail aus, zeigt die App nach dem Verbinden den Knopf „Gmail einschalten“ |
| 1b | Für Tasks und Drive zusätzlich **Google Tasks API** und **Google Drive API** aktivieren | offen (Tom). Ist eine aus, zeigt die App nach dem Verbinden den passenden Knopf „… einschalten“ |
| 2 | Zielgruppe **Extern**, eigene Gmail-Adresse als Testnutzer | erledigt |
| 3 | Client „Webanwendung“ mit **einer** Weiterleitungsadresse: `https://hcmuusxtdonazyrupgui.supabase.co/functions/v1/gcal` (gilt auch fürs Postfach) | erledigt |
| 4 | Supabase-Secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | erledigt |

Die Seite `…/functions/v1/gcal?check=1` prüft ohne Anmeldung, ob Google den Anmelde-Link annimmt (`"google":"bereit"`).

## Anmeldung läuft nach 7 Tagen ab
Steht das Google-Projekt auf „Test“, beendet Google jede Anmeldung nach 7 Tagen. Google nennt die Frist beim Verbinden, die App zeigt sie an und erinnert am letzten Tag in „Mein Tag“.
Dauerhaft für den eigenen Gebrauch: Google Auth Platform → Zielgruppe → **App veröffentlichen**, danach einmal neu verbinden. Kostenlos. Ohne Google-Prüfung bleibt der Hinweis „nicht überprüft“, und mehr als 100 Konten gehen nicht ([Google-Hilfe](https://support.google.com/cloud/answer/15549945), [Ausnahmen von der Prüfung](https://support.google.com/cloud/answer/13464323)).
Alternative von Google für reine Eigennutzung: ein neues Projekt im „Personal mode“ (keine Prüfung, keine 7-Tage-Frist). Ein bestehendes Projekt lässt sich nicht umstellen.

## Bereiche und Datenschutz
| Bereich | Wofür |
|---|---|
| `calendar.events` | Termine lesen und, nach „Übernehmen“, im Hauptkalender eintragen, ändern, löschen |
| `calendar.calendarlist.readonly` | Namen der eingeblendeten Kalender, damit auch „Familie“ & Co. erscheinen (nur lesen, höchstens 8, ohne Feiertage und Geburtstage) |
| `gmail.modify` | Postfach auswerten und aufräumen, siehe [GMAIL.md](GMAIL.md) |
| `tasks` | Einkaufsliste mit einer Google-Tasks-Liste abgleichen, Kündigungsfristen als Aufgaben. CentPilot löscht dort nie, es hakt nur ab ([Google: Tasks-Bereiche](https://developers.google.com/workspace/tasks/auth)) |
| `drive.file` | Nur Dateien, die CentPilot selbst anlegt: Ordner „CentPilot“, verschlüsselte Sicherungen, Umsätze als Google Tabelle. Laut Google „nicht sensibel“ und empfohlen ([Google: Drive-Bereiche](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)). Das ganze Drive (`drive`) wäre „eingeschränkt“ und wird bewusst nicht genutzt |

- Gelesen werden nur Titel, Datum und Uhrzeit. Teilnehmer, Beschreibungen und Kalender-Adressen gehen nicht an die App.
- Einzeln trennen: Tab KI. Das andere läuft weiter. **Trennen** unter Mehr → Verbindungen widerruft die Freigabe bei Google und löscht beides auf dem Server.
- Sicherungen in Drive nimmt der Server nur verschlüsselt an (Sync-Passwort). Die Google Tabelle mit den Umsätzen ist nicht verschlüsselt, das steht in der Zustimmung.
- Vor einem Verkauf: Google-Prüfung für alle Bereiche, für Gmail zusätzlich das jährliche Sicherheitsgutachten (CASA).

## Tests ohne Google
`node tests/gcal-test.mjs`, `node tests/gmail-test.mjs`, `node --experimental-strip-types tests/google-server-test.mjs` (beide Funktionen mit nachgebildetem Google), `node tests/google-ui-test.js http://localhost:8000/`, `node tests/gcal-ui-test.js …`, `node tests/postfach-ui-test.js …`.
