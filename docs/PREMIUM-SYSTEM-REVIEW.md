# CentPilot Premium System – 0.46.25

## Ausgangspunkt
0.46.24: tatsächliche mobile Browseransichten (393 × 852 CSS px): farbige, umrandete Kachelflächen, großflächiger Budget-Block, Plattform-Emoji und Illustrationen neben uneinheitlichen Icons, überlagernder Plus-Knopf, übergroßer KI-Sperrzustand. In der Planungsansicht blieb Cyan als fremder visueller Akzent sichtbar. Nutzerkritik: trotz mehrerer Überarbeitungen nicht hochwertig.

## Produktentscheidung
- Budgetbetrag führt; Kontostand und Monatswerte sekundär, knappe Budgetstatusanzeige. Ein einziger Erfassungsknopf im Kopf statt schwebend über den Daten. Bestehende Langdruck-, Fokus- und Planungsaktionen bleiben identisch.
- Eigene einheitliche SVG-Strichsymbole (kein Apple- oder Fremd-Asset, kein Icon-Font), echte Pawvi-Illustration und individuelle Nutzer-Emoji bleiben. Verschiedene Symbole für Schulden, Statistik, Ausblick.
- Helle neutrale Flächen, dunkles Graphit, Markenakzent Cornflower und gezielte unaufdringliche Grün-/Lavendelhinweise. Keine Gradienten im Standardbudget, keine farbigen Rahmen als Dekoration. Hauptnavigation monochrom, nur der aktive Eintrag akzentuiert.
- Heute, Planen, Umsätze, Einkauf, KI, Mehr, Einstellungen mit ruhigen gemeinsamen Flächen, einheitlichen Eingaben und gruppierten Listen. Mehr-Schnellzugriff und Tastatur-/Drag-Gesten unverändert, Sammlung vollständig; keine erzwungene Sichtbarkeit oder Änderung persönlicher Reihenfolgen.
- KI-Anmeldung kompakt (bestehender Sync), nicht verbundene Sprachelemente entfallen visuell, deaktiviertes Textfeld bleibt semantisch vorhanden und wird visuell ausgeblendet. Verbundener Chat bleibt uneingeschränkt.
- Kontrast, reduzierte Bewegung, gewählte Akzentfarbe, Form-/Dichteeinstellungen, größere Schriften und bestehende Datensätze bleiben erhalten. Der neue Standard ist eine Designentscheidung, kein Umgehen einer Produktfunktion.

## Abnahme
Isolierte Beispieldaten, keine externen Requests im Premium-Test; 320/393/1280, echtes Layout und Bedienhandlung, Budgetreihenfolge, 44px Erfassungsaktion und Vektoricons, sechs Favoriten / bestehende Links / individuelle Sortierung, lokale Einkaufspersistenz, Terminanbindung, KI, Smart-Home-Sprachanleitung, Finanzzustand unverändert. Separate technische und visuelle Regressionen; echte iPhone-/Apple-Watch-/Geräteprüfung nicht Teil dieses Releases.

Referenz für Designprinzipien (keine Kopie): Apple HIG Design Principles, Layout, Typography, Materials, Tab Bars. Board-Feedback wird von Pawvi separat dokumentiert.

CI-Nachprüfung: der ursprüngliche Scroll-Schutz des + bleibt aktiv (nur manuelles Runterscrollen blendet ihn aus; Hochscrollen zeigt ihn wieder). Der eingebettete Planungsrahmen misst die tatsächliche Höhe von Kopf- und Tableiste, auch bei zweizeiligen Werkzeugleisten und vergrößerter Schrift. Keine alte Testanforderung entfernt; die alte exakte Dunkel-Palettenfarbe ist an die neue Graphit-Entscheidung angepasst, Salbei bleibt identisch.

Titelbild-Prüfung: Schaltertexte erhalten weiterhin eine deckende Fläche. Interne DEV/Beta-Kennzeichen und Werkzeugleisten bleiben bei abweichenden Schriftmetriken auf schmalen Bildschirmen innerhalb der Ansicht; zusätzliche Stressprüfung mit breiterem Label.

Kurze Einstellungsübersicht: Alle acht Gruppen bleiben sichtbar und behalten mindestens 48 px Zeilenhöhe sowie lesbare Zusammenfassungen. Große Schrift und bewusst luftige Dichte werden nicht komprimiert. Die unveränderte Höhengrenze und ergänzende Tippflächen-/Lesbarkeitsprüfungen bestätigen den kompakten Aufbau.
