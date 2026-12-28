# CentPilot Heute: native Widgets

## Nutzen
Ein kurzer Blick auf den Startbildschirm zeigt die aktuelle Budget-Ampel und die
Anzahl lokaler Planen-Termine und offener faelliger Aufgaben (heute und ueberfaellig).
Keine privaten Titel, Einzelbuchungen, Zugangsdaten oder Kalenderinhalte.
Externe Kalender, die nur als fluechtige Ansicht vorliegen, sind nicht enthalten.
Betragsanzeige ist bei fehlender Einstellung standardmaessig verborgen;
eine ausdrueckliche vorherige Wahl bleibt erhalten.

## Installation
Die Widgets gehoeren zur nativen Android-/iOS-App, nicht zur Web-App/PWA.
Android: native APK installieren und das Widget CentPilot Heute ueber die
Startbildschirm-Widget-Auswahl hinzufuegen.
iOS: signierte native App mit funktionierender App Group erforderlich; WidgetKit
bietet small und medium. Ein unsigned IPA oder ein erfolgreicher CI-Build
ist kein Nachweis einer installierten iPhone-App. Medium bietet Heute, Planen,
+ Ausgabe. Ohne erteilte App Group zeigt iOS nur den Schnellstart.
Keine kostenpflichtige Mitgliedschaft oder Signierung vorausgesetzt/gekauft.

## Verlaesslichkeit
Lokaler Snapshot mit Zeitstempel, ohne Netzabruf. Bei Planen-Aenderung,
sichtbarer Rueckkehr (Zeitstempel maximal alle zwei Stunden) oder neuem Inhalt
aktualisiert. Vor Einrichtung, im Demo-Modus oder bei Ruecksetzen wird ein
vorheriger Snapshot geloescht. Beide Plattformen kennzeichnen alte Tagesdaten
bei naechster System-Aktualisierung und zeigen keine alten Betrags-/Planungswerte.
Android und iOS entscheiden ueber den tatsaechlichen systemseitigen Zeitpunkt.
Die native Bridge akzeptiert nur die vorgesehenen Anzeige-Strings und Zeitstempel.

## Qualitaetsnachweise
- Browser-Bridge-Test mit synthetischen Konten, privaten Platzhaltertiteln,
  faelligen/ueberfaelligen/erledigten/kuenftigen Aufgaben, Datenschutz,
  Wiederladen und Status-Aktualisierung.
- Native Android-/iOS-CI-Builds; echte Hardware-Installation und
  Widget-Darstellung muessen getrennt auf den Geraeten verifiziert werden.
