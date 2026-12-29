# CentPilot: Premium-Produktprüfung und Umsetzung 0.46.24

## Ausgangspunkt

Die veröffentlichte 0.46.23 wurde mit synthetischen Beispieldaten in einer isolierten iPhone-Browseransicht geprüft; kein Zugriff auf Benutzerkonten, Bankdaten oder Geräte. Acht Hauptrouten: Heute, Planen, KI, Umsätze, Mehr, Einkauf, Einstellungen, Smart Home. Keine beobachteten JavaScript-Fehler oder horizontalen Überläufe. Der Planungs-iframe benötigt einen eigenen Lade- und Interaktionstest statt eines Screenshots direkt nach der Navigation.

Die App hat bereits eine funktionierende Offline-Hülle, eine getrennte Berechnungslogik, einen eingebetteten Planer, verschlüsselten Gerätesync und eine optionale Home-Assistant-/Alexa-Anbindung. Ein vollständiger technischer Neustart würde Kompatibilität, Datenhaltung und erprobte Funktionen unnötig gefährden. Deshalb erfolgt der Umbau auf den stabilen Schnittstellen.

## Priorisierte Produktentscheidungen

| Beobachtung | Umsetzung |
|---|---|
| Auf Heute stehen Navigation und Geld klar im Vordergrund; eine echte zeitnahe Aufgabe kann trotzdem erst weiter unten auftauchen. | Genau ein nächster konkreter Schritt direkt nach dem Budget: laufender oder bevorstehender Termin, sonst überfällige oder heute fällige Aufgabe. Kein Hinweis bei fehlenden Daten. Ruhemodus und versteckte Karten bleiben respektiert. |
| Zwölf gleich gewichtete Schnellzugriffe in Mehr erzeugen visuelle Konkurrenz. | Sechs Standardfavoriten, die übrigen Funktionen als thematische Sammlung. Bestehende individuelle Reihenfolge und Ausblendungen bleiben erhalten. Die Begriffe „Pilot & Wissen“ und „KI-Lernregeln“ erklären ihren eigenen Nutzen neben dem Chat. |
| Unverbundene KI wirkte wie ein nicht bedienbarer Chat: Beispiele und Eingabe inaktiv. | Klare Anmeldung und tatsächlich benutzbare lokale Wege zu Budget, Planung und Einkauf, kein fingiertes Modellresultat. Die Kontextfreigabe bleibt bei verbundenem Chat vorhanden. Der Original-Pawvi bleibt freiwillig und reagiert mit reduzierbarer Animation. |
| Einkauf nutzte teils Standard-HTML-Eingabefelder und unklare Listentrennung. | Einheitliches Eingabefeld, getrennte lokale und gemeinsame Liste mit sichtbarem lokalem Fortschritt. Keine automatische Übertragung. |
| Überschriften, Auswahlzustände und eingebetteter Planer haben unterschiedliche Gestaltungssprachen. | Einheitliche Systemtypografie für Titel, B612 für Budgetwerte, ruhige Inhaltsflächen, eindeutige Auswahl und zugängliche Navigation. Funktionale Farben, persönliche Akzente, Kontrast, Schriftgröße, reduzierte Bewegung und eingestellte Kachelordnung bleiben maßgeblich. Hoher Kontrast wird jetzt auch an den eingebetteten Planer weitergegeben. |

## Prüfkriterien

- Mobil 320/393 px, Desktop, hell/dunkel, keine horizontalen Überläufe; erreichbare Bedienelemente, semantisch eindeutige aktuelle Navigation.
- Echt interaktive synthetische Wege: Planungsaufgabe aus Heute öffnen, KI ohne Konto, Einkauf hinzufügen/abhaken/neu laden, Mehr durchsuchen, personalisierte und unveränderte Legacy-Layouts, Umsätze, Siri-/Watch-Anleitung.
- Keine Änderung am Finanzdatenbestand durch die neuen Ansichten oder den lokalen Einkauf. Keine zusätzliche Fernkommunikation durch die neuen Funktionen.
- Bestehende Browser-, Gesten-, Design-, Kern- und Gerätefreigabetests bleiben vorgesehen. Versioniertes Offline-Bundle aktualisieren. Nur die genehmigten Änderungen in die Haupt-App übernehmen.
- Physische iPhone-/Apple-Watch-Installation und echtes Modell bzw. Smart Home wurden in diesem Designauftrag nicht ausgeführt.

## Produktstrategie

CentPilot soll ein ruhiger, freundlicher Alltagsbegleiter sein, kein Sammelsurium von Bedienoberflächen. Der Kaufgrund wäre eine verlässliche Verbindung aus verständlichem Tagesbudget, konkretem nächsten Schritt und Alltagserleichterung; farbliche Gestaltung allein beweist weder Nutzbarkeit noch Zahlungsbereitschaft. Die weitere technische Bereinigung der gewachsenen CSS-Kaskade sollte modular und testgestützt erfolgen, nicht durch einen unkontrollierten Rewrite.
