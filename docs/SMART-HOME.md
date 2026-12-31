# Smart Home – CentPilot (Archiv)

**Seit 0.46.31 entfernt:** CentPilot enthält keine Gerätesteuerung oder Smart-Home-Ansicht mehr. Konrad und Home Assistant bleiben unabhängig. Die Einkaufsliste verwendet, nur auf Wunsch, eine separate Listen-Schnittstelle. Der folgende Text dokumentiert den historischen Zustand.

Die Haupt-App bietet unter **Mehr → Smart Home** eine Demo und eine freiwillige Verbindung zum eigenen Home Assistant.

## Einrichtung

1. Home Assistant im eigenen Netzwerk einrichten und Geräte dort testen.
2. Eine vertrauenswürdige HTTPS-Adresse mit gültigem Zertifikat verwenden, bevorzugt privat über ein VPN. Den unverschlüsselten HTTP-Port nicht ins Internet freigeben.
3. Den exakten CentPilot-Origin als erlaubten CORS-Origin konfigurieren (kein Wildcard, kein Pfad); bei nativer App den WebView-Origin prüfen. Änderungen nur nach Sicherung und kontrolliertem Neustart von Home Assistant. Siehe [HTTP-Integration](https://www.home-assistant.io/integrations/http/).
4. In CentPilot die Serveradresse eingeben und bei Home Assistant anmelden. Alternativ einen eigenen, möglichst eingeschränkten Zugangstoken verwenden. Keine Zugangsdaten per Chat oder GitHub teilen. Die App-Auswahl ist keine serverseitige Zugriffsbeschränkung.
5. Lampen, Lüfter, Schalter (bis zu 20) und optional eine Einkaufsliste auswählen. Zunächst werden nur Zustände gelesen. Erst die separate Echtsteuerungsfreigabe erlaubt unterstützte Befehle in dieser Sitzung; Schalter benötigen eine zusätzliche Bestätigung.

## Freiwillige geräteübergreifende Einrichtung

Nach erfolgreicher Verbindung und aktivierter verschlüsselter CentPilot-Synchronisierung kann **Einrichtung für alle Geräte speichern** gewählt werden. Synchronisiert werden nur die private HTTPS-Serveradresse, ausgewählte Entitäts-IDs, Anzeigenamen und die Einkaufsliste als verschlüsselte CentPilot-Daten. Keine Zugangstokens, OAuth-Codes, Passwörter oder Steuerungsfreigaben.

Auf einem weiteren Gerät die CentPilot-Synchronisierung mit demselben Sync-Passwort einrichten, **Synchronisierte Einrichtung verwenden** wählen und die persönliche Home-Assistant-Anmeldung bestätigen. Der Server muss auch von diesem Gerät privat erreichbar sein. Jedes Gerät beginnt mit Lesezugriff; eine neue Echtsteuerungsfreigabe ist separat erforderlich.

Die geteilte Einrichtung kann wieder entfernt werden. Trennen entfernt die lokalen Sitzungszugangsdaten; nicht benötigte Tokens in Home Assistant widerrufen. Kamera-Bilder, Anwesenheit, Sicherheitssysteme und automationsbezogene Entitäten werden nicht abgefragt.

## Tests

- `node tests/smart-home-test.js` testet die REST-Client-Logik offline.
- `node tests/ha-sync-test.js` prüft die erlaubten Daten, Zusammenführung und Verschlüsselung.
- `node tests/ha-sync-ui-test.js` simuliert zwei Geräte mit verschlüsselter Synchronisierung und getrennten Anmeldungen.
- `node tests/smart-home-ui-test.js http://localhost:8000/` prüft die Bedienung mit simulierten Geräten.
Keine echten Zugangsdaten oder Geräte für Tests verwenden.
