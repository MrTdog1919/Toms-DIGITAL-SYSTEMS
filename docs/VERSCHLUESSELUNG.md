# Verschlüsselung des Gerätesyncs – Stufen

Stand: 4.12.2026. Ziel: Der Sync-Server soll deine Einträge nicht lesen können.

## Wie es technisch funktioniert

- Verfahren: AES-256-GCM. Der Schlüssel wird mit PBKDF2-SHA-256 (600.000 Runden) aus deinem **Sync-Passwort** und einem zufälligen Salz berechnet (`core.js`, `MP.seal` / `MP.unseal`).
- Auf dem Server liegt nur `{ enc: 'cp1', s, iv, ct }`: Salz, Startwert und unlesbarer Inhalt. Ohne Sync-Passwort kann niemand die Daten lesen, auch nicht der Server-Betreiber.
- **Wichtig:** Geht das Sync-Passwort verloren, sind die Daten auf dem Server nicht mehr lesbar. Die Daten auf deinen Geräten und deine Backups bleiben erhalten.

## Stufe 1 – Lesen (fertig seit v0.12, 2.12.2026)

Jede App-Version ab v0.12 kann verschlüsselte und alte unverschlüsselte Stände lesen. Geschrieben wurde noch im Klartext, damit ältere Geräte nicht ausgesperrt werden.

## Stufe 2 – Schreiben (dieser Schritt, v0.17.2)

1. **App:** `SEAL_WRITE = true`. Jeder Abgleich wird vor dem Senden auf dem Gerät verschlüsselt.
2. **Schutz bei falschem Passwort (neu):** Kann ein Gerät den Server-Stand nicht entschlüsseln, schickt es nichts mehr zum Server. So kann ein Tippfehler im Sync-Passwort nie deine echten Daten überschreiben.
3. **Altstände:** Ein unverschlüsselter Stand auf dem Server wird weiter gelesen und beim nächsten Speichern automatisch verschlüsselt.
4. **Server-Sperre (optional, später):** `sync/mp-sync/index.ts` kann Klartext ablehnen. Sie ist **aus**, bis das Secret `MP_REQUIRE_SEALED=1` in Supabase gesetzt und die Funktion neu bereitgestellt ist. Erst einschalten, wenn alle Geräte v0.17.2 oder neuer haben.

### Reihenfolge zum Einschalten (nur mit Toms Okay)

1. PR mergen → Live-App v0.17.2 ist online.
2. Auf **allen** Geräten (iPhone, PC, Android) CentPilot einmal öffnen und unter Mehr prüfen: „CentPilot v0.17.2“. Falls nicht: App schließen und neu öffnen.
3. Auf einem Gerät eine kleine Änderung machen (z. B. Ruhig-Modus an/aus). Ab jetzt liegt der Stand verschlüsselt auf dem Server.
4. Optional nach ein paar Tagen: Server-Sperre einschalten (Secret setzen, Funktion neu bereitstellen).

### Rückweg

`SEAL_WRITE = false` und neue Version → die App schreibt wieder Klartext. Lesen klappt in beiden Fällen.

## Was Stufe 2 NICHT abdeckt (Stufe 3, vor einem Verkauf)

- **Bankumsätze** holt der Server selbst bei Enable Banking und speichert sie in `mp_bank_tx`. Er kann sie deshalb lesen. Lösung für später: Umsätze nach dem Abholen durch die App verschlüsselt zurückschreiben oder nach Abholung löschen.
- **Ein Passwort für alles:** Das Sync-Passwort ist gleichzeitig Zugang zum Server (`x-mp-token`) und Grundlage des Schlüssels. Für mehrere Kunden braucht es getrennte Anmeldung und getrennte Schlüssel je Nutzer.
- **Passwortstärke:** Ein kurzes Sync-Passwort ist leichter zu erraten. Empfehlung: mindestens 12 Zeichen.

## Tests

- `node test.js` – Verschlüsseln/Entschlüsseln, falsches Passwort, Altstand.
- `node tests/verschluesselung-test.js <url> moneypilot.v1` – Ende zu Ende mit gespieltem Server: nur `cp1` wird gesendet, kein Klartext auf dem Server, zweites Gerät liest, falsches Passwort schickt nichts, Altstand wird beim nächsten Speichern verschlüsselt.
