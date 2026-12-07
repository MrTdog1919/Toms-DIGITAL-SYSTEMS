# Architektur CentPilot

Stand: 7.12.2026

## Überblick
Eine gemeinsame Codebasis in **Vanilla JavaScript** (kein Framework, kein Build-Schritt für Live).

| Teil | Technik | Ort |
|---|---|---|
| Rechenkern | `core.js` (Budget, Ampel, Erkennung, Pilot, Verschlüsselung `MP.seal/unseal`) | Live-Repo |
| Oberfläche | `app.js`, `app.css`, `index.html` | Live-Repo |
| Offline / PWA | `sw.js` (Cache `V`), `manifest.webmanifest` | Live-Repo |
| Dev-Version | Build aus Live + `tools/dev-patches/*.patch` (`tools/build-dev.mjs`) | `/dev/` |
| Beta | Build aus Live (`tools/build-app.mjs`), ohne Server, CSP `connect-src 'self'` | Beta-Repo |
| Android / iOS | Capacitor 7 um `dev/`, Widgets, CI-Build (`.github/workflows/apps.yml`) | `native/` |
| Lizenz | `billing/license.js`, `billing/stripe.js` | Live-Repo |
| Hosting | GitHub Pages (kostenlos) | beide Repos |
| AI & Quantum Platform | Python-Modul (NumPy; optional Qiskit Aer, Qulacs), lokal auf dem Entwicklungsrechner | `plattform/` |

## Daten
- Gerät: `localStorage` (`moneypilot.v1`, Dev `centpilot.dev.v1`, Beta `moneypilot.public-beta.v1`). Backup als JSON.
- Sync-Server (Supabase, Frankfurt): Ein-Personen-Installation. Tabellen `mp_state` (ein verschlüsselter Stand), `mp_bank_tx`, `mp_session`, `mp_config`. RLS sperrt alles, Zugriff nur über Edge Functions.
- Produkt-Server (Supabase, Frankfurt): Lizenz-Schema, Funktionen `license` (JWT nötig) und `stripe-webhook` (aus).

## Server-Funktionen
| Funktion | Zweck | Anmeldung |
|---|---|---|
| `mp-sync` | Gerätesync, Bankabruf (Enable Banking), 2× täglich per Zeitplan | abgeleiteter Code (`x-mp-auth`), alt `x-mp-token` |
| `ki-erkennung` | optionale KI-Prüfung unklarer Abos | wie oben, nur mit API-Schlüssel |
| `license` | Lizenz abfragen | Supabase-JWT |
| `stripe-webhook` | Zahlungen (vorbereitet, aus) | Stripe-Signatur |

## Datenflüsse nach außen
Sync/Bank (nur mit Sync-Passwort), Firmenlogos über DuckDuckGo (abschaltbar), Kündigen per `mailto`. Beta: keine.

## Tests
`.github/workflows/checks.yml` („Prüfungen“): Rechenkern, Verschlüsselung, Lizenz, Erkennung, Pilot, 20 Browser-Tests (Playwright) für Live, Dev und App-Brücke. Täglich `tools/tagescheck.mjs`.

## Zielbild
Gemeinsame Codebasis bleibt. Nächste Architektur-Schritte: Benutzerkonten im Produkt-Server, Module statt einer großen `app.js`, Typprüfung per JSDoc.
