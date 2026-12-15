# Entscheidungspaket Verkaufsgrundlagen (Business Engine, Maßnahme 4)

Stand: 15.12.2026 · Status: **Vorschlag, nichts entschieden.** Jede Zeile braucht ein Ja/Nein von Tom.
Keine Rechts- oder Steuerberatung. Alles Rechtliche (Gewerbe, Marke, Impressum, Datenschutz) vor dem Start mit der zuständigen Stelle bzw. einer Fachperson klären. Keine Ausgabe ohne Toms Freigabe (Rahmen: max. 50 € Startkapital).

Quellen: `docs/business-engine/AUDIT-PHASE1.md`, `docs/projekt/DECISIONS.md`, `docs/projekt/MONETIZATION.md`, `docs/MONETARISIERUNG.md`.

## Wie entscheiden? (je Zeile eine Antwort reicht)

| # | Frage | Vorschlag der KI | Kosten | Folge bei „Ja“ | Wer macht es |
|---|---|---|---|---|---|
| 1 | **Free/Plus abgrenzen:** Was bleibt gratis, was kostet? Heute sind fast alle Plus-Funktionen schon frei. | Bestandsschutz für Tom und Beta-Tester (Lifetime/manuell). Neue Nutzer: Free mit Grenzen (z. B. 3 Budget-Töpfe, 1 Sparziel, Ausblick 7 Tage), Export/Erkennung/Pilot-Tiefe in Plus. Details: `docs/MONETARISIERUNG.md` 2.6 | 0 € | Es gibt einen Kaufgrund. Alte Funktionen werden nie nachträglich gesperrt, nur neue Nutzer sehen Grenzen | Tom entscheidet, KI baut in /dev/ |
| 2 | **Repo-Schutz:** Code ist öffentlich und hat keine LICENSE. | Entweder (a) LICENSE „alle Rechte vorbehalten“ ins Repo oder (b) Repo privat. Bei (b) braucht GitHub Pages ggf. ein bezahltes Konto: vorher prüfen | (a) 0 €, (b) offen, prüfen | (a) Code bleibt sichtbar, aber nicht frei nutzbar. (b) Code nicht mehr einsehbar | Tom entscheidet. KI legt (a) als Draft-PR an |
| 3 | **Markenname „CentPilot“:** Konflikte prüfen. | Kostenlose Recherche im DPMA-Register und EUIPO selbst durchsehen, Ergebnis hier eintragen. Anmeldung (kostet) erst nach Ergebnis | Recherche 0 € | Klarheit vor Verkauf. Bei Treffer: Namen ändern, bevor Nutzer da sind | Tom (Recherche), KI hilft beim Auswerten |
| 4 | **Gewerbe:** Wann anmelden? | Erst wenn die erste Zahlung geplant ist. Zuständiges Gewerbeamt bzw. Steuerberatung fragen, ob und wie (Kleinunternehmerregel, Nebengewerbe). Hier keine Aussage | je Gemeinde | Rechtlich saubere Einnahmen | Tom |
| 5 | **Anbieterangaben (Impressum) + Datenschutztext:** Wer steht drin? | Erst nötig, wenn Fremde die App öffentlich nutzen. Eine Adresse, die Tom öffentlich nennen will (private Adresse nie ohne Toms Ja). Datenschutztext: KI liefert Entwurf auf Basis der echten Datenflüsse (Konto: nur E-Mail; Feedback: anonym), Tom lässt ihn prüfen | 0 € Entwurf | Voraussetzung für Konten und Feedback-Senden | Tom (Angaben), KI (Entwurf) |
| 6 | **Konten + Feedback-Senden einschalten?** | Erst nach 3 + 5. Dann `billing/konto.js` und `billing/feedback.js`: URL und publishable Key von `centpilot-prod` eintragen, Supabase-Auth einstellen (Mail-Bestätigung, Redirects, SMTP), Funktionen `license` + `feedback` bereitstellen (`--no-verify-jwt` nur bei `feedback`) | 0 € (Free-Tarif) | Anmelden und anonymes Feedback funktionieren | Tom gibt frei, KI trägt ein und testet |
| 7 | **Zahlungsweg:** Stripe zuerst nur im Testmodus. | Web-Verkauf per Stripe, Testmodus zuerst. Apple (99 €/Jahr) und Google (25 $ einmalig) erst, wenn Web-Verkauf Nachfrage zeigt | Stripe: Gebühr je Zahlung, keine Grundgebühr (laut Audit) | Erste echte Zahlung möglich | Tom (Konto), KI (Anbindung, Test) |
| 8 | **Fokus:** Quantum/Plattform einfrieren? | Ja einfrieren (Bestand bleibt). Kein messbarer Kundennutzen laut eigenem Bericht | 0 € | Weniger Wartung, mehr Zeit für Nachfrage und Konten | Tom |

## Reihenfolge, die am wenigsten kostet
1. Nr. 8 und Nr. 1 entscheiden (0 €, kein Risiko).
2. Nr. 2 (a) und Nr. 3 (Recherche) (0 €).
3. Erst dann 5, 6, 4, 7.

## Was die KI bis dahin NICHT tut
Nichts einschalten, nichts bezahlen, keine Behörden- oder Kundenkontakte, kein Impressum veröffentlichen, kein Produktivserver-Eintrag.
