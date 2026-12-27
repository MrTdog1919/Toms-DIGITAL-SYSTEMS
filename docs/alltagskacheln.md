# Heute in v0.46.0

Fünf **automatisierte Simulationen** in Chromium mit synthetischen Daten und gesperrten externen Anfragen. Es haben keine Menschen teilgenommen. Ein Schritt entspricht einem Tippen ab der eingerichteten Heute-Ansicht. Einrichtungsdialoge, Scrollen und Lesen sind nicht mitgezählt. „Erstnutzer“ bezeichnet hier den ersten Blick auf eine bereits befüllte App. Das Verständnis von Symbolen und die Wirkung bei ADHS oder Seheinschränkungen bleiben mit Menschen zu prüfen.

| Aufgabe | Ergebnis und Schritte | Beobachtung, Schwere und Verbesserung |
|---|---|---|
| Konto und Budget finden | Beide Werte sichtbar, 0 | Frühere Geldzeilen ohne verschiedene Bildanker, gering. Karte und Münze ergänzt und geprüft. |
| Heute fällige Aufgabe finden und Tag planen | 1 zur Aufgabe, 1 zurück, 1 zum Tagesplan | Das Emoji zeigte Juli im Dezember, mittel. Kalenderblatt zeigt jetzt das Tagesdatum. Bei ausgeblendeten Kacheltexten öffnete ein Klick darauf den Planer. Der zugängliche Name blieb erhalten. Plus-Taste für den neuen Aufgabenpfad korrigiert. |
| Mit Großschrift und Kontrast zu Sparzielen | 2 über Mehr | Kein horizontaler Seitenüberlauf. Geringes Restrisiko durch Scrollwege bei vielen Kacheln. |
| Smart Home prüfen | 1 zu Offline, 1 zur ausdrücklichen Demo-Auswahl, 1 zum Ausschalten des Musterlichts | Vor Auswahl keine Geräte. Kein kritischer Befund. Separater Test mit simulierter Schnittstelle prüft Lesemodus und Sitzungsfreigabe. |
| Beträge verbergen und Umsätze öffnen | 3 mit Rückkehr | Vorher indirekter Weg, mittel. Augentaste ergänzt. Maskierung blieb aktiv und der Finanzspeicher war bytegleich. |

Wiederholung mit lokalem Webserver im Projektverzeichnis und Playwright. Alle fünf Wege bestanden nach den Änderungen.

```sh
node tests/day-widgets-test.js http://localhost:8000/
node tests/smart-home-ui-test.js http://localhost:8000/
node tests/heute-titelbild-test.js http://localhost:8000/ moneypilot.v1
node tests/design-preview-test.js http://localhost:8000/
node tests/design-preview-test.js http://localhost:8000/dev/
node tests/design-preview-test.js http://localhost:8000/freund/
```

Die Geräteprofile prüfen Browsergrößen. Eine Prüfung in Safari auf physischer Hardware steht aus.
