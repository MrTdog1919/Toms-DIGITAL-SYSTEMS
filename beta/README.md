# MoneyPilot Beta (öffentliche Testversion)

Adresse: https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/beta/

- `index.html` – Beta-Startseite (Installation, Ablauf, Hinweise)
- `app/` – die Beta-App. **Nicht von Hand ändern**: wird mit `node tools/build-beta.mjs` aus der Live-App im Hauptordner erzeugt.
- `impressum.html`, `datenschutz.html`, `bedingungen.html` – Rechtstexte (Entwurf, keine Rechtsberatung)
- `config.js` – Anbieterangaben. Leer = geschlossene Beta (nur auf Einladung). Vor öffentlicher Bewerbung ausfüllen.

Unterschiede zur Live-App: eigener Speicher (`moneypilot.beta.v1`), kein Server, kein Bankabruf, kein Gerätesync,
Beispieldaten optional, Zustimmung zu Bedingungen beim Start, Feedback-Fenster (sendet nichts automatisch),
Feedback-Erinnerung nach 7 Tagen. Seiten sind `noindex` (nicht in Suchmaschinen).

Neue Live-Version → Beta aktualisieren: `node tools/build-beta.mjs`, testen, committen.
