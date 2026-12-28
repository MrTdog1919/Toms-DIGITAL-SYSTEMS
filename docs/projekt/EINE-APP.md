# Eine App: CentPilot und CP Dev zusammengeführt (v0.39.0, 26.12.2026)

Auftrag (Tom, 25.12.2026): „passe das Design in der App und Entwickler-App synchron an und verschmelze sie zu einer App“.

## Vorher
Haupt-App und CP Dev (`/dev/`) hatten dieselben Funktionen, weil keine Dev-Patches mehr offen waren. Unterschiede gab es nur hier:

| | Haupt-App | CP Dev |
|---|---|---|
| Speicher | `moneypilot.v1` | `centpilot.dev.v1` |
| Schreiben in echte Daten, Bank verbinden | ja | gesperrt |
| Design | Blau | seit 25.12. Salbei als Vorgabe |
| Symbol, Name, Zeichen „DEV“ | nein | ja |

## Jetzt
- **Ein Code, ein Design, eine Versionsnummer.** `dev/` ist dieselbe App mit fest eingeschaltetem Testmodus (`DEV_ORDNER = true`).
- **Testmodus** (Mehr → Daten): ersetzt CP Dev als Teststufe. Er startet mit einer Kopie der Daten, liest echte Umsätze mit und schreibt nie zurück. Im Kopf steht „TEST“, ein Tipp darauf führt zum Ausschalten.
- **Nicht getrennt sind** Planen, Google-Aufgaben und Google-Termine. Das war in CP Dev auch so (im selben Browser) und steht in der App dabei.
- **Neues zuerst testen:** neue Funktionen mit `if (DEV) …` einbauen. Dann sieht man sie nur im Testmodus und in `/dev/`. Für alle freigeben = Bedingung entfernen. Die Freunde-Beta hat keinen Testmodus.

## Umzug aus CP Dev
Fixkosten, Buchungen usw. aus dem Gerätesync sind in der Haupt-App schon da. Nur auf dem Gerät liegen: Gewohnheiten, Fokus, Kochen, Notizen, KI-Chat, Baukasten, Verbindungen, Aussehen und Planen (ohne Planen-Abgleich).

- **iPhone:** CP Dev und CentPilot haben als Home-Bildschirm-Apps getrennte Speicher ([WebKit](https://bugs.webkit.org/show_bug.cgi?id=181849)). Deshalb: in CP Dev unter Mehr → Daten „Umzugsdatei speichern“, in CentPilot unter Mehr → Daten auswählen.
- **PC/Safari:** gleicher Speicher, der Knopf „Ansehen“ reicht.
- **Regeln:** Vorgeschlagen wird nur, was in der Haupt-App fehlt. Was etwas ersetzen würde, ist nicht angehakt und sagt es dazu. Geld-Einträge, die nur in CP Dev stehen, sind nie angehakt, weil es Tests sein können.
- **Sicher:** Mit Sync-Passwort ist die Datei verschlüsselt. Passwörter, App-Sperre und Bankumsätze sind nicht enthalten. Nach dem Umzug gibt es „Rückgängig machen“, solange die App offen ist. In CP Dev wird nichts gelöscht.
- **Zieht nicht um:** App-Sperre/Face ID, gelernte Muster des Assistenten, Zustimmungen aus dem Profil, Tarif.

## CP Dev abschalten (nur mit Toms ausdrücklichem Ja)
`/dev/` läuft weiter. Erst wenn Tom umgezogen ist und zustimmt:
1. `/dev/` zeigt nur noch eine Seite „Zieht um“ mit Umzugsdatei und Link zur Haupt-App (Speicher bleibt).
2. Android-/iPhone-Hülle (`tools/build-native.mjs`, `apps.yml`) aus der Haupt-App statt aus `dev/` bauen, dort gibt es eigene Speicher und eigene Umzugsfragen.
3. Tagescheck, Prüfungen und Links in `docs/SIRI-GEMINI.md` anpassen.

## Für die öffentliche Beta
`tools/build-app.mjs` im Beta-Repo sucht die Zeile `const KEY = 'moneypilot.v1';`. Beim nächsten Beta-Bau aus v0.39 oder neuer dort `const KEY = DEV ? DEV_KEY : HAUPT_KEY;` ersetzen und den Testmodus weglassen.

Prüfung: `node tests/eine-app-test.js http://localhost:8000/`

## 28.12.2026 – Abschaltung beauftragt
Tom hat die separate Entwickler-Version und Freunde-Beta ausdrücklich abgewählt. Die alten Pfade dienen nur noch dem freiwilligen Datenumzug zur Haupt-App; keine Daten werden automatisch übernommen oder gelöscht. Test-Fixtures entstehen ausschließlich im CI-Lauf. Native Haupt-App und Update-Freigabe nutzen denselben Hauptquellcode; die technische Paket-ID bleibt erhalten. Vor Merge vollständige Prüfungen und Migrationsprüfung.
