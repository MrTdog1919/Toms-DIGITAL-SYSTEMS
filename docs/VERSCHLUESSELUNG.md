# Verschlüsselung des Gerätesyncs – Stufen

Stand: 4.12.2026. Ziel: Der Sync-Server soll deine Einträge nicht lesen können.

## Wie es technisch funktioniert

- Verfahren: AES-256-GCM. Der Schlüssel wird mit PBKDF2-SHA-256 (600.000 Runden) aus deinem **Sync-Passwort** und einem zufälligen Salz berechnet (`core.js`, `MP.seal` / `MP.unseal`).
- Auf dem Server liegt nur `{ enc: 'cp1', s, iv, ct }`: Salz, Startwert und unlesbarer Inhalt. Ohne Sync-Passwort kann niemand die Daten lesen. Mit Stufe 2b (nach dem Einschalten) kennt der Server das Passwort nicht mehr.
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

## Ehrliche Grenze von Stufe 2 (gefunden 4.12.2026)

Der Server prüfte das Sync-Passwort, indem er es mit dem Secret `MP_TOKEN` verglich. **Er kannte also das Passwort, aus dem der Schlüssel entsteht.** Wer Zugriff auf die Supabase-Secrets hat (heute nur Tom), könnte die Daten entschlüsseln. Für Toms eigene Nutzung ist das kein Problem, für einen Verkauf schon. Stufe 2b behebt das.

## Stufe 2b – Anmeldung und Schlüssel trennen (gebaut in v0.17.4)

**Idee:** Die App schickt dem Server nicht mehr das Sync-Passwort, sondern einen daraus abgeleiteten **Anmelde-Code** (`x-mp-auth`, PBKDF2 mit eigenem festen Salz, `MP.authCode`). Der Schlüssel zum Verschlüsseln entsteht getrennt (zufälliges Salz). Aus dem Code lässt sich der Schlüssel nicht berechnen. Der Server kennt nur noch den Code (`MP_AUTH`), nicht das Passwort. Danach stimmt „der Server kann deine Einträge nicht lesen“ wirklich.

**Ohne Aussperren:** Der Server nimmt `MP_AUTH` (neu) **oder** `MP_TOKEN` (alt), solange `MP_TOKEN` gesetzt ist. Kennt der Server `MP_AUTH` noch nicht, fällt die App einmal auf das alte Verfahren zurück (ein Fehlversuch, dann läuft es wie bisher). Ist der Server schon umgestellt und das Passwort falsch, sendet die App das Passwort **nicht**.

### Einschalten (Reihenfolge, nur mit Toms Okay)

1. **App ausrollen:** PR mergen (Live v0.17.4). Funktioniert mit dem alten Server unverändert (Rückfall).
2. **Server-Funktionen neu bereitstellen:** `sync/mp-sync/index.ts` und `sync/ki-erkennung/index.ts` (nehmen jetzt `x-mp-auth` an, `MP_TOKEN` weiter erlaubt).
3. **Code holen:** In der App unter Mehr → Sync & Bankabruf → „Server-Einrichtung (einmalig)“ → „Anmelde-Code anzeigen“ → Kopieren. (Der Code ist kein Schlüssel für die Daten, aber trotzdem nicht weitergeben.)
4. **Secret setzen:** In Supabase unter Edge Functions → Secrets `MP_AUTH` = der kopierte Code.
5. **Testen:** App auf allen Geräten öffnen, „Jetzt abrufen“ oder eine Änderung machen. Alles läuft jetzt mit dem Code.
6. **Altes abschalten:** Secret `MP_TOKEN` löschen. Ab jetzt kennt der Server das Passwort nicht mehr.

**Vorsicht bei Schritt 6:** Geräte mit alter App (bis v0.17.2) und **die Android-/iPhone-App „CP Dev“** (enthält den Stand vom letzten Bauen, GitHub Actions → „Apps bauen“) melden sich nur mit `MP_TOKEN` an. Erst neu bauen und installieren, dann `MP_TOKEN` löschen. Solange `MP_TOKEN` gesetzt ist, geht alles weiter.

### Rückweg
`MP_TOKEN` wieder als Secret setzen (gleiches Sync-Passwort): alte Apps melden sich wieder an. `MP_AUTH` kann stehen bleiben.

## Stufe 3a – Bankumsätze nur kurz auf dem Server (gebaut, Entwurf, standardmäßig aus)

- App: Nach dem Abholen merkt sich die App den Zeitpunkt (`pendingAck`). Erst wenn der verschlüsselte Gerätesync erfolgreich gespeichert wurde, schickt sie `tx-ack`.
- Server: Secret `MP_TX_RETENTION_DAYS` (Zahl ≥ 7) einschalten, dann löscht `purgeOld()` Umsätze, die älter als die Frist **und** bestätigt sind. Ohne das Secret passiert nichts.
- Das letzte Buchungsdatum je Konto bleibt als `lastbook:<Konto>` in `mp_config`, damit der nächste Abruf nicht von vorn beginnt (Abruf startet 10 Tage davor, die App erkennt Doppelte an der Bank-ID).
- Grenzen: Ein Gerät, das länger als die Frist nicht geöffnet wird, bekommt die Umsätze trotzdem über den Gerätesync von einem anderen Gerät. Nicht gegen echtes Supabase getestet (nur gespielter Server); vor dem Einschalten Frist 30 Tage wählen und beobachten.
- Einschalten nur mit Toms Okay, erst nach Stufe 2b.

## Stufe 3 – vor einem Verkauf (größer, ca. 15–25 h, Kosten prüfen)

### 3a Bankumsätze auf dem Server
- Heute: Der Server holt Umsätze bei Enable Banking und speichert sie im Klartext in `mp_bank_tx`. Das geht nicht anders, weil der Server sie abholt.
- Plan: **Kurze Aufbewahrung.** Die App übernimmt neue Umsätze in den (verschlüsselten) Gerätesync-Stand. Danach löscht der Server sie automatisch, z. B. 14 Tage nach dem Abholen (genug Zeit für alle Geräte). Ergebnis: Klartext liegt nur kurz auf dem Server, dauerhaft nur verschlüsselt.
- Alternative (stärker, aufwendiger): Die App holt Umsätze selbst direkt bei der Bank-Schnittstelle. Das geht bei Enable Banking nicht ohne Server-Schlüssel, deshalb vorerst nicht.

### 3b Mehrere Kunden
- Eigene Anmeldung pro Nutzer (Supabase Auth), eigene Zeilen pro Nutzer mit Row Level Security, eigene Bank-Sitzungen.
- Schlüssel pro Nutzer, nur auf dem Gerät. **Wiederherstellungs-Schlüssel** zum Ausdrucken, sonst sind die Daten bei vergessenem Passwort weg.
- CORS nur für die eigene App-Adresse statt `*`, Anfrage-Begrenzung gegen Passwort-Raten.

### 3c Recht und Vertrauen (Einschätzung, keine Rechtsberatung)
- Datenschutzerklärung und Auftragsverarbeitung (Supabase, Enable Banking) für Kunden.
- Kurze Sicherheitsbeschreibung für Kunden: was der Server sieht und was nicht.
- Vor dem Verkauf eine unabhängige Prüfung des Verschlüsselungs-Codes erwägen.

### Empfohlene Reihenfolge
1. ✓ **Stufe 2b** (Anmeldung trennen) – gebaut, wartet auf Einschalten.
2. **3a** Aufbewahrung der Bankumsätze begrenzen.
3. **3b/3c** erst, wenn der Verkauf konkret wird.

## Tests

- `node test.js` – Verschlüsseln/Entschlüsseln, falsches Passwort, Altstand.
- `node tests/verschluesselung-test.js <url> moneypilot.v1` – Ende zu Ende mit gespieltem Server: nur `cp1` wird gesendet, kein Klartext auf dem Server, zweites Gerät liest, falsches Passwort schickt nichts, Altstand wird beim nächsten Speichern verschlüsselt.
