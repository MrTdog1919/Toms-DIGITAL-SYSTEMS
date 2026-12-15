# Google Kalender einrichten (CentPilot Dev)

CentPilot liest und schreibt Termine im **Hauptkalender** deines Google-Kontos über die Supabase-Funktion `gcal`.
Die Google-Freigabe (Refresh-Token) liegt nur verschlüsselt auf dem Server (Tabelle `cp2_gcal`), nie in der App oder im Repo.

Stand 11.12.2026: Tabelle `cp2_gcal` und Funktion `gcal` sind bereitgestellt. Es fehlen nur die Google-Zugangsdaten (Schritte 1–4, macht Tom).

| # | Wer | Was |
|---|-----|-----|
| 1 | Tom | console.cloud.google.com → neues Projekt „CentPilot“ (kostenlos, keine Zahlungsdaten nötig) |
| 2 | Tom | APIs & Dienste → Bibliothek → „Google Calendar API“ → Aktivieren |
| 3 | Tom | Google Auth Platform → Branding: App-Name „CentPilot“, Support-E-Mail = eigene. Zielgruppe: **Extern**, Status **Test**, eigene Gmail-Adresse als Testnutzer. Datenzugriff: Bereich `.../auth/calendar.events` hinzufügen |
| 4 | Tom | Clients → Client erstellen → Typ **Webanwendung**. Autorisierte Weiterleitungs-URI: `https://hcmuusxtdonazyrupgui.supabase.co/functions/v1/gcal` |
| 5 | Tom | Supabase → Edge Functions → Secrets: `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` aus Schritt 4 eintragen |
| 6 | Tom | Dev-App → Tab „KI“ → Karte „Google Kalender“ → Verbinden → bei Google anmelden („Google hat diese App nicht überprüft“ → Weiter, das ist dein eigenes Projekt) |

Hinweise
- Im Status „Test“ läuft die Google-Freigabe nach **7 Tagen** ab. Die App zeigt dann wieder „Verbinden“. Dauerhaft geht es erst nach Veröffentlichung + Google-Prüfung (nur nötig vor einem Verkauf).
- Gesendet werden nur Titel, Datum und Uhrzeit. Teilnehmer und Beschreibungen werden nicht gelesen.
- Trennen in der App widerruft die Freigabe bei Google und löscht sie auf dem Server.
- Tests ohne Google: `node tests/gcal-test.mjs`, `node tests/gcal-ui-test.js http://localhost:8000/dev/`.
