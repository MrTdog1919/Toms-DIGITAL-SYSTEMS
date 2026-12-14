# Postfach (Gmail) einrichten (CentPilot Dev)

CentPilot wertet dein Gmail-Postfach aus und kann es auf Wunsch aufräumen, über die Supabase-Funktion `gmail`.
Die Google-Freigabe (Refresh-Token) liegt nur verschlüsselt auf dem Server (Tabelle `cp2_gmail`), nie in der App oder im Repo.

## Was die Funktion tut und nicht tut
- **Liest nur Kopfzeilen** der neuesten 150 Posteingangs-Mails: Absender (Name und Domain), ob ungelesen, ob ein Abmelde-Link da ist. Kein Betreff, kein Mailtext, keine Anhänge. Dazu Zahlen (Posteingang, ungelesen, Kategorien).
- **Aufräumen** = Mails aus dem Posteingang nehmen und das Label `CentPilot/Aufgeräumt` setzen. Mails mit Stern bleiben. Je „Übernehmen“ höchstens 500 Mails.
- **Rückgängig** direkt danach in der App, oder später in Gmail über das Label.
- **Nie** endgültig löschen, nie in den Papierkorb, nie senden, nie Entwürfe. Die App schickt keine freie Suche, nur eine feste Auswahl (Kategorie + Alter oder ein Absender).
- Nach „Neu auswerten“ kennt die KI Absendernamen und Zahlen (nur mit gesetztem Haken „Überblick mitschicken“). Sie kann nur Vorschläge aus der Liste vorschlagen, du bestätigst jeden.

## Einrichtung (macht Tom, ca. 10 Minuten)
| # | Wer | Was |
|---|-----|-----|
| 1 | Tom | console.cloud.google.com → dasselbe Projekt wie beim Kalender → APIs & Dienste → Bibliothek → „Gmail API“ → Aktivieren |
| 2 | Tom | Google Auth Platform → Datenzugriff → Bereich `https://www.googleapis.com/auth/gmail.modify` hinzufügen |
| 3 | Tom | Clients → „Webclient 1“ → Autorisierte Weiterleitungs-URI **zusätzlich**: `https://hcmuusxtdonazyrupgui.supabase.co/functions/v1/gmail` |
| 4 | Claude | Funktion `gmail` + Tabelle `cp2_gmail` bereitstellen (erst nach Toms Okay), `ki-chat` aktualisieren |
| 5 | Tom | Dev-App → Tab „KI“ → Karte „Postfach“ → Verbinden → bei Google anmelden („nicht überprüft“ → Weiter) → „Postfach auswerten“ |

Die Secrets `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` sind dieselben wie beim Kalender, es ist nichts Neues einzutragen.

## Wichtig vor einem Verkauf
- Gmail-Bereiche gelten bei Google als **eingeschränkt** (restricted). Für andere Nutzer braucht die App die Google-Überprüfung und ein jährliches Sicherheitsgutachten (CASA), das meist vierstellig kostet. Für Tom allein im Testmodus entfällt das.
- Im Testmodus läuft die Google-Freigabe nach **7 Tagen** ab, die Karte zeigt dann wieder „Verbinden“.
- Datenschutzerklärung und Verarbeitungsverzeichnis müssen Gmail und die KI-Auswertung nennen, bevor Fremde es nutzen.

## Tests
`node tests/gmail-test.mjs` (Regeln, ohne Netz), `node tests/postfach-ui-test.js http://localhost:8000/dev/` (App mit nachgebildetem Server, fiktive Mails).
