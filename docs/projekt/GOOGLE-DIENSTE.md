# Google-Dienste: Gmail, Kalender, Drive (Dev-Patch 99zn)

Stand: 15.12.2026 · nur Dev (`/dev/`) und Freunde-Beta, Live unverändert

Eine gemeinsame Schnittstelle für drei Google-Dienste. Jeder Dienst ist **einzeln** und **anfangs aus**. Die Verbindung läuft **direkt zwischen dem Gerät und Google**, ohne CentPilot-Server und ohne Supabase.

## Aufbau

| Teil | Datei |
|---|---|
| Kern (ohne Oberfläche, in Node testbar) | `billing/google.js` → `dev/google.js` (`window.CPG`) |
| Oberfläche | Patch `tools/dev-patches/99zn-google-dienste.patch`: Mehr → Verbindungen → **Google-Dienste** (`#mehr/google`), Abschnitt in **Mehr → Daten** |
| Profil-Entscheidung | `billing/profil.js`: neue Entscheidung `drive`. Gmail nutzt `postfach`, Kalender nutzt `kalender` |
| Tests | `tests/google-test.js` (Kern), `tests/google-ui-test.js` (Oberfläche, Google nachgebildet) |

## Bereiche (Scopes), je Dienst genau einer

| Dienst | Bereich | Was CentPilot damit tut | Google-Einstufung |
|---|---|---|---|
| Gmail | `gmail.metadata` | Anzahl ungelesen, letzte 10 Absender mit Betreff. Kein Mailtext, keine Anhänge, keine Änderungen | eingeschränkt (restricted) |
| Kalender | `calendar.events.readonly` | Termine der nächsten 7 Tage (Titel, Beginn, Ende), nur lesen | sensibel (sensitive) |
| Drive | `drive.file` | Backup auf Tippen speichern, eigene Backups auflisten, letztes Backup rückgängig machen | nicht sensibel |

Jeder Dienst hat eine eigene Anmeldung mit `include_granted_scopes=false`. Ein Token gilt im Code nur für die Adressen seines Dienstes (`CPG.apiErlaubt`). Gibt Google mehr Bereiche als angefragt zurück, verbindet CentPilot nicht und widerruft die Freigabe sofort.

## Datenfluss und Datenschutz

- **OAuth-Ablauf für Browser** (`response_type=token`): kein Client-Secret, kein Refresh-Token, kein Server.
- Das Zugangs-Token liegt nur im **Sitzungsspeicher** (`sessionStorage`), gilt höchstens 1 Stunde und wird sofort aus der Adresszeile entfernt.
- **Dauerhaft gespeichert** werden nur die Client-ID und die Zustimmungen (Datum und Textversion), unter `<Speicher>.google`.
- Mails, Termine und Dateilisten liegen **nur im Arbeitsspeicher**. Sie werden nicht gespeichert, nicht synchronisiert und **nie an die KI** geschickt.
- Das Drive-Backup ist `MP.sharedPart(S)`, also **ohne Sync-Passwort**. Es liegt danach unverschlüsselt im Drive des Nutzers. Hochgeladen wird erst nach einer Rückfrage.
- **Trennen** widerruft die Freigabe bei Google (`oauth2.googleapis.com/revoke`) und löscht Token, Zustimmung und angezeigte Inhalte. **Alles vergessen** macht das für alle drei Dienste und löscht zusätzlich die Client-ID.
- Getrennt davon laufen die bestehenden Server-Funktionen `sync/gcal` (Kalender eintragen) und `sync/gmail` (Postfach aufräumen). Diese Aufgabe hat sie nicht geändert.

## Einrichtung durch Tom (Google Cloud, kostenlos)

Keine Schlüssel in dieses Repo schreiben. Die Client-ID wird nur **in der App** eingetragen.

1. https://console.cloud.google.com → bestehendes Projekt „CentPilot“ wählen oder ein neues anlegen.
2. **APIs & Dienste → Bibliothek**: *Gmail API*, *Google Calendar API* und *Google Drive API* aktivieren. Für einen Dienst, den du nicht nutzt, kannst du die API weglassen.
3. **OAuth-Zustimmungsbildschirm** (Google Auth Platform → Zielgruppe):
   - Nutzertyp *Extern*, Status *Test*
   - Unter *Testnutzer* dein eigenes Google-Konto eintragen
   - Unter *Datenzugriff* diese Bereiche eintragen: `.../auth/gmail.metadata`, `.../auth/calendar.events.readonly`, `.../auth/drive.file`
4. **Clients → Client erstellen**, Typ **Webanwendung**, Name z. B. „CentPilot Dev (Browser)“:
   - *Autorisierte JavaScript-Quellen*: `https://mrtdog1919.github.io`
   - *Autorisierte Weiterleitungs-URIs*: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/`
   - Für die Freunde-Beta zusätzlich: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/freund/`
   - Für lokale Tests optional: Quelle `http://localhost:8000`, Weiterleitung `http://localhost:8000/dev/`
5. Die **Client-ID** kopieren (`…apps.googleusercontent.com`). Das **Client-Secret brauchst du nicht**. Gib es nirgends ein und schreib es nicht ins Repo.
6. In CentPilot Dev: **Mehr → Verbindungen → Google-Dienste → Google-Client-ID** einfügen → *Speichern*.
7. Je Dienst: Zustimmung ankreuzen → *Einschalten* → *Bei Google anmelden*.

Hinweise:
- Im Status *Test* zeigt Google den Hinweis „Google hat diese App nicht überprüft“. Bei eigenen Testnutzern ist das normal.
- Vor einem Verkauf oder einer Öffnung für fremde Nutzer: `gmail.metadata` ist ein eingeschränkter Bereich. Dafür verlangt Google eine Überprüfung und ein Sicherheitsgutachten. `calendar.events.readonly` braucht eine Überprüfung. `drive.file` braucht keine.
- Widerrufen geht jederzeit auch bei Google: https://myaccount.google.com/connections

## Offen / nächste Schritte

- Toms Test in `/dev/` mit dem eigenen Konto.
- Übernahme nach Live erst mit Toms Okay. Danach Weiterleitungs-URI und JavaScript-Quelle für die Live-Adresse ergänzen.
- Optional später: Kalender-Termine auf „Heute“ anzeigen und ein Backup aus Drive laden. Beides geht ohne zusätzliche Bereiche.
