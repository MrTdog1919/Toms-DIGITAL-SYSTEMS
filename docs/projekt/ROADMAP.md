# Roadmap CentPilot

Stand: 7.12.2026 · Priorität nach Nutzen, Risiko, Aufwand, Abhängigkeit

## P0 – Jetzt (risikoarm, ohne Kosten)
1. ✓ Projektdateien anlegen (diese Dateien), Entwicklungs-Doku auf v0.17.7
2. ✓ Veraltete Entwurf-PRs schließen
3. ✓ **Proaktive Hinweise im Pilot** (live seit v0.18.0, 7.12.): Budget-Tempo („Monatsbudget wird voraussichtlich um X € überschritten“), ungewöhnliche Ausgabe (deutlich über üblichem Betrag beim Händler/in der Kategorie), Sparziel in Gefahr. Nur aus echten Daten, mit Kennzeichnung Berechnung/Prognose.

## P1 – Qualität und Sicherheit (ohne Kosten)
4. Lokales Fehlerprotokoll im Gerät (Mehr → Daten → „Fehler melden“ als Text, kein Fremddienst)
5. Monatsvergleich: diesen Monat vs. Vormonat je Kategorie (Pilot-Frage + Kachel)
6. Server: `MP_REQUIRE_SEALED=1`, `MP_TOKEN` löschen, `pg_net` verschieben (nur mit Okay, Anleitung in docs/VERSCHLUESSELUNG.md)
7. `app.js` schrittweise in Module teilen, Typprüfung per JSDoc + `tsc --checkJs` (ohne Laufzeitänderung)

## P2 – Konten und Beta-Ausbau (ohne Kosten)
8. Anmeldung/Profil mit Supabase Auth im Produkt-Server, zuerst nur `/dev/`
9. Lizenz an Konto koppeln (Free/Plus/Lifetime, weiter alles frei)
10. Feedback-Weg der Beta (Adresse vom Eigentümer), öffentliche Beta vorbereiten
11. Leere Zustände mit Anleitung, Erinnerungen in der App (ohne Push)

## P3 – Release (braucht Freigabe und teils Geld)
12. Rechtliches: Impressum, Datenschutz, Gewerbe, Marke
13. Store-Apps: eigene App-ID, Signatur, Store-Texte, Screenshots
14. Zahlungen: Stripe (Web), Apple In-App, Google Play Billing, Kaufwiederherstellung
15. Bankabruf für Kunden (Anbieter mit Kosten), echte Sprach-KI (Kosten pro Abfrage)

## Release-Bedingungen (vor Launch)
Web stabil · iOS + Android funktionsfähig · Zahlungen + Wiederherstellung + Lizenz getestet · Datenschutz + Sicherheit geprüft · Store-Anforderungen · Support-Weg. Freigabe nur durch den Eigentümer.
