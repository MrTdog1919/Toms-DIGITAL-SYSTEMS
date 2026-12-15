# Profil (Dev-Patch 99zm): Nutzerprofil für weitere Personen

Ziel (Tom, 15.12.2026): CentPilot soll später auch anderen Leuten gegeben werden können. Jede Person legt beim ersten Start ein eigenes Profil an, das nie Toms Daten enthält.

## Was das Profil enthält
| Feld | Inhalt |
|---|---|
| Name | freiwillig, höchstens 40 Zeichen, nur zur Anrede |
| Arbeitsweise | Ruhig / Ausgewogen / Alles (kommt aus dem Einrichtungsassistenten, dort vorgewählt) |
| Ziele | Ausgaben, Impulskäufe, Sparen, Schulden, Tag, Kochen (wie im Assistenten) |
| Datenquellen | Handeingabe (immer), CSV, Bankabruf, Google Kalender, Postfach |
| Datenschutz-Entscheidungen | 8 Stück (Logos, KI, Wetter, Kalender, Postfach, Bankabruf, Sync, Rückmeldung). Alle anfangs **nein**. Gespeichert mit Datum und Textversion. Ändert sich ein Text, wird neu gefragt. |

## Wo es liegt und was nie passiert
- Nur auf dem Gerät: `<Speicher-Schlüssel der App-Ausgabe>.profil` (Dev, Freunde-Beta und Live haben getrennte Schlüssel, also getrennte Profile).
- Kein Server, keine Anmeldung, kein Upload, nicht im Gerätesync, nicht im Backup der Umsätze.
- Kern: `billing/profil.js` (ohne Netz, ohne Abhängigkeiten, Test `tests/profil-test.js`). Er enthält keine Adressen oder Namen des Entwicklers.

## Wo man es findet
- Erster Start: nach „Einrichten“ (Kontostand) erscheint ein Profil-Fenster (Name + Entscheidungen), danach der Einrichtungsassistent. „Später“ legt nichts an.
- Heute: Karte „Dein Profil“ solange keins angelegt ist („Nein danke“ blendet sie aus).
- Mehr → Konto & Einstellungen → **Profil**: alles ändern, Profil exportieren/laden, Profil löschen, **Alle Daten auf diesem Gerät löschen**.

## Export, Laden, Löschen
- Export: JSON `CentPilot-Profil-<Datum>.json` (Profil + Entscheidungen, keine Umsätze, keine Schlüssel). Laden auf anderem Gerät stellt es wieder her.
- „Alle Daten löschen“ entfernt nur Einträge dieser App-Ausgabe (Präfix des Speicher-Schlüssels). Planen (Life OS, `lifeos.*`) und Google-Anmeldung liegen separat und bleiben. Server (Sync, Bankabruf) löscht man unter Mehr → Sync & Bank.

## Wirkung
Mit Profil gilt jede Entscheidung an der Stelle, wo die Daten die App verlassen (`profilPruefen(id)` in app.js):
- logos: Firmenlogos · wetter: Wetter, Abfahrten, Ortssuche · ki: KI-Chat, Vertrag lesen, Erkennung · kalender: gcalPost · postfach: pfPost und Gmail unter Google-Dienste · drive: Google Drive unter Google-Dienste (Dev-Patch 99zn; kalender gilt dort auch) · bank: Konten/Bankabruf · sync: Gerätesync (Abruf und Hochladen) · feedback: Rückmeldung senden (sonst „Text kopieren“).
- Ausnahme: das Feedback-Formular der Freunde-Beta sendet nur auf deinen ausdrücklichen Tipp und bleibt davon unberührt.
- Ohne Profil (Toms eigene Nutzung) bleibt alles wie bisher.

## Offen vor der Weitergabe an Fremde (Entscheidungen für Tom)
1. KI, Google und Sync laufen heute über Toms Server und Schlüssel. Für Fremde braucht es eigene Server (wie in der Freunde-Beta) oder ein Abomodell. Nicht eingeschaltet.
2. Mehrere Personen auf einem Gerät: bewusst nicht gebaut (ein Profil je Gerät/Browser). Bei Bedarf eigener Patch.
3. Datenschutzerklärung und Impressum für die öffentliche Weitergabe (siehe DECISIONS/SECURITY).
