# So funktioniert CentPilot (für Entwickler)

Stand: v0.17.7 (7.12.2026). Kurz und praktisch: was wo liegt, wie gebaut, getestet und freigegeben wird.

Projektstand, Roadmap, Sicherheit und Entscheidungen: [`docs/projekt/`](projekt/README.md).

## 1. Die drei Versionen

| Version | Adresse | Daten | Zweck |
|---|---|---|---|
| **Live (Haupt-App)** | https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/ | echte Daten, Sync + Bankabruf, Speicher `moneypilot.v1` | Toms tägliche App |
| **Dev** | …/Toms-DIGITAL-SYSTEMS/dev/ | liest echte Daten + Bank, **schreibt nie zurück**, Speicher `centpilot.dev.v1` | dieselbe App mit fest eingeschaltetem Testmodus (seit v0.39.0, siehe `docs/projekt/EINE-APP.md`) |
| **Beta** | https://centpilot-beta.github.io/Centpilot-beta/ (App unter `/app/`) | **nur Beispieldaten**, kein Server, keine Bank, keine KI, keine Firmenlogos | öffentliche Testversion für Tester |

Repos:
- Live + Dev: `MrTdog1919/Toms-DIGITAL-SYSTEMS`, GitHub-Pages-Zweig `claude/project-thread-uuxvih`
- Beta: `Centpilot-beta/Centpilot-beta`, Zweig `main`

## 2. Aufbau der App

- `core.js` – Rechenkern ohne Oberfläche (Budget, Ampel, Erkennung, Verschlüsselung `MP.seal/unseal`). In Node testbar.
- `app.js` / `app.css` / `index.html` – Oberfläche, ein Bildschirm pro Tab (Heute, Umsätze, Ausblick, Mehr).
- `sw.js` – Service Worker (offline). Konstante `V` = Cache-Version.
- `sync/` – Supabase-Funktionen: `mp-sync` (Gerätesync + Bankabruf über Enable Banking), `ki-erkennung` (optional, nur mit eigenem Schlüssel als Secret). Einrichtung: `sync/ANLEITUNG.md`, `sync/KI-ANLEITUNG.md`.
- `native/` – Capacitor-Hülle (Android/iOS) um `dev/`, siehe `native/README.md`.
- `billing/` – Lizenz-Kern Free/Plus/Lifetime (alles aus, siehe `docs/MONETARISIERUNG.md`). `sync/billing/` = Funktionen für den getrennten Produkt-Server (`_shared` per `node tools/build-billing.mjs`).
- `wartung.html` + `wartung.json` (`{"aktiv":true}` schaltet die Wartungsseite ein).

## 3. Bauen

| Was | Befehl |
|---|---|
| Dev aus dem Hauptordner bauen | `node tools/build-dev.mjs` |
| Native Web-Teil bauen | `node tools/build-native.mjs` |
| Beta-App aus Live bauen | im Beta-Repo: `node tools/build-app.mjs <Pfad-zum-Live-Repo>` |
| Lokal starten | `python3 -m http.server 8000`, dann http://localhost:8000/ bzw. /dev/ |

**Dev-Patches:** Funktionen, die noch nicht live sind, liegen als `tools/dev-patches/*.patch`. `build-dev.mjs` wendet sie auf eine Kopie an; der Hauptordner bleibt unverändert. Bei Freigabe: Patch im Hauptordner anwenden und Patch-Datei löschen.

**`dev/` nie von Hand ändern.** Die GitHub-Prüfung baut `dev/` neu und schlägt fehl, wenn es nicht aktuell ist.

## 4. Versionen erhöhen (bei jeder Änderung)

1. Live: `CentPilot vX.Y.Z` in `app.js`, `?v=` in `index.html`, `V` in `sw.js`.
2. `/dev/`: dieselbe Nummer wie Live, `build-dev.mjs` hängt einen Zeitstempel an (`X.Y.Z-dev.JJJJMMTTHHMM`).
3. Eintrag in `CHANGELOG.md` (Live- und Dev-Einträge getrennt kennzeichnen).

## 5. Testen

Alle Prüfungen stehen in `.github/workflows/checks.yml` (Workflow „Prüfungen“, läuft bei jedem Push und PR).

```bash
node test.js                          # Rechenkern + Verschlüsselung
node tests/erkennung-test.js          # Erkennung (Rechenkern)
node tests/pilot-test.js              # Pilot (Rechenkern)
node tests/billing-test.js            # Lizenz Free/Plus/Lifetime
python3 -m http.server 8000 &
node tests/start-test.js http://localhost:8000/        # Start mit Altdaten
node tests/feature-test.js http://localhost:8000/ moneypilot.v1
node tests/dev-test.js http://localhost:8000/dev/      # Dev schreibt nie zurück
# … weitere: nav, ux, quickfix, wartung, home, wissen, suche, einstellungen, pilot, wisch, tarif, widget, update
```

Browser-Tests nutzen Playwright/Chromium und blockieren bzw. spielen den Server. **Nie** einen echten Bankabruf auslösen („Jetzt abrufen“ in Dev = echter Abruf, PSD2-Limit ca. 4/Tag).

Tägliche Gesamtprüfung: `node tools/tagescheck.mjs main` (Haupt-App samt Umzugsseiten `/dev/` und `/freund/`) bzw. `node tools/tagescheck.mjs beta <Beta-Repo>` (Umzugsseite der eingestellten Beta; optional `--url`, `--json <Datei>`).

## 6. Freigabe-Ablauf

1. Neue Funktion → mit `if (DEV) …` einbauen (nur im Testmodus und in `/dev/` sichtbar) → Entwurf-PR. Dev-Patches gehen weiter, sind aber nur noch in `/dev/` sichtbar.
2. Dev-Updates (nur `dev/`, `tools/`, `tests/`) dürfen nach grünen Prüfungen gemergt werden.
3. Tom testet im Testmodus (Mehr → Daten) oder in `/dev/`.
4. Erst mit Toms Okay: in den Hauptordner (Live) übernehmen, danach Beta neu bauen (`build-app.mjs`).
5. Nach dem Merge Live-Adresse prüfen (lädt, Version stimmt, keine Konsolenfehler).

## 7. Automatische Helfer (geplante Aufgaben)

| Name | Wann (Berlin) | Was |
|---|---|---|
| Tagescheck Dev | täglich 5:52 | prüft `/dev/`, Fehler als Entwurf-PR |
| Tagescheck Beta | täglich 6:17 | prüft Beta, Fehler als Entwurf-PR |
| CentPilot Entwickler | täglich 19:13 | arbeitet die Aufgabenliste ab, eine Aufgabe pro Lauf, Entwurf-PR |
| CentPilot Support | Mo 18:41 | prüft Live, Dev, Beta |
| Produkt-Coach | Do 18:35 | Stand, Feedback, Verkaufs-Voraussetzungen |
| Design-Coach | Sa 10:37 | UX/UI-Prüfung für neurodivergente Nutzer |

Alle Helfer: nur Entwurf-PRs, nie mergen oder live stellen ohne Toms Okay.

## 8. Feste Regeln

- Repo ist **öffentlich**: keine echten Daten, Tokens, Schlüssel oder Passwörter. Nur fiktive Beispieldaten.
- Keine Ausgaben, keine bezahlten Dienste, keine neuen Konten ohne Toms Zustimmung.
- Keine fremden Bibliotheken ohne passende Lizenz (die App soll später verkauft werden können).
- Datenschutz: neue Datenflüsse (z. B. Logos, KI) immer abschaltbar und in Mehr → Daten erklären.
