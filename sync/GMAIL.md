# Postfach (Gmail) einrichten (CentPilot Dev)

CentPilot wertet dein Gmail-Postfach aus und kann es auf Wunsch aufräumen, über die Supabase-Funktion `gmail`.
Die Google-Freigabe (Refresh-Token) liegt nur verschlüsselt auf dem Server (Tabelle `cp2_gmail`), nie in der App oder im Repo.

## Was die Funktion tut und nicht tut
- **Liest nur Kopfzeilen** der neuesten 150 Posteingangs-Mails: Absender (Name und Domain), ob ungelesen, ob ein Abmelde-Link da ist. Kein Betreff, kein Mailtext, keine Anhänge. Dazu Zahlen (Posteingang, ungelesen, Kategorien).
- **Aufräumen** = Mails aus dem Posteingang nehmen und das Label `CentPilot/Aufgeräumt` setzen. Mails mit Stern bleiben. Je „Übernehmen“ höchstens 500 Mails.
- **Rückgängig** direkt danach in der App, oder später in Gmail über das Label.
- **Nie** endgültig löschen, nie in den Papierkorb, nie senden, nie Entwürfe. Die App schickt keine freie Suche, nur eine feste Auswahl (Kategorie + Alter oder ein Absender).
- Nach „Neu auswerten“ kennt die KI Absendernamen und Zahlen (nur mit gesetztem Haken „Überblick mitschicken“). Sie kann nur Vorschläge aus der Liste vorschlagen, du bestätigst jeden.

## Einrichtung
Anmeldung und Google Cloud: siehe [GOOGLE-KONTO.md](GOOGLE-KONTO.md). Eine eigene Weiterleitungsadresse für Gmail ist seit 24.12.2026 nicht mehr nötig.
Danach: Tab „KI“ → „Postfach auswerten“.

## Wichtig vor einem Verkauf
- Gmail-Bereiche gelten bei Google als **eingeschränkt** (restricted). Für andere Nutzer braucht die App die Google-Überprüfung und ein jährliches Sicherheitsgutachten (CASA), das meist vierstellig kostet. Für Tom allein im Testmodus entfällt das.
- Im Testmodus läuft die Google-Freigabe nach **7 Tagen** ab, die App erinnert am letzten Tag und zeigt danach „Neu anmelden“.
- Datenschutzerklärung und Verarbeitungsverzeichnis müssen Gmail und die KI-Auswertung nennen, bevor Fremde es nutzen.

## Tests
`node tests/gmail-test.mjs` (Regeln, ohne Netz), `node tests/postfach-ui-test.js http://localhost:8000/dev/` (App mit nachgebildetem Server, fiktive Mails).
