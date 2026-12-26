# Smart Home – CentPilot (Testmodus)

Unter **Mehr → Smart Home** steht zunächst eine Demo ohne Gerätezugriff zur Verfügung.
Die Funktion ist ausschließlich im Testmodus/Entwicklerstand verfügbar, nicht in der Freunde-Beta.

## Eigenes Home Assistant verbinden

1. Home Assistant im eigenen Netzwerk einrichten und Geräte in Home Assistant testen. Entitäts-IDs unter **Einstellungen → Geräte & Dienste → Entitäten** ablesen.
2. Eine vertrauenswürdige HTTPS-Adresse von Home Assistant bereitstellen, bevorzugt privat über ein VPN mit gültigem Zertifikat. Nicht den unverschlüsselten HTTP-Port ins Internet freigeben. Falls ein Reverse Proxy eingesetzt wird, diesen nach offizieller Dokumentation konfigurieren. Die App muss den Server über das private Netzwerk erreichen können.
3. In Home Assistant den exakten Origin der CentPilot-App als erlaubten CORS-Origin konfigurieren (Schema und Host, ggf. Port, kein Pfad und kein Wildcard). Bei nativer App den tatsächlichen WebView-Origin prüfen. Änderungen nur nach Sicherung und kontrolliertem Neustart von Home Assistant. Siehe [HTTP-Integration](https://www.home-assistant.io/integrations/http/).
4. Für den Gerätezugriff ein separates nicht-administratives Home-Assistant-Konto verwenden, mit möglichst eingeschränktem Zugriff. In dessen Profil einen eigenen langfristigen Zugangstoken erzeugen. Das Konto und der Token sind unabhängig von CentPilot-Finanzdaten. Der Token hat die Rechte des zugehörigen Kontos; die App-Entitätsauswahl ist **keine serverseitige Zugriffsbeschränkung**.
5. In CentPilot im Testmodus die HTTPS-Adresse, den Token und die gewünschten Entitäten (`light.`, `fan.`, `switch.`, bis zu 20) selbst eintragen. Token nicht per Chat, GitHub oder sonstigem Kanal teilen.
6. Zunächst werden nur Zustände gelesen. Erst **Echtsteuerung freigeben** erlaubt in dieser Sitzung echte An-/Aus-Befehle für ausgewählte erreichbare Entitäten. Schalter zusätzlich einzeln bestätigen. Der Status wird nach dem Befehl erneut aus Home Assistant gelesen.
7. **Trennen** oder Neuladen entfernt Adresse, Token und Freigabe aus der Sitzung. Keine Speicherung in localStorage, CentPilot-Sync, Backups oder Cloud-Datenbank. Nicht benötigte Tokens in Home Assistant widerrufen.

Kamera-Bilder, Anwesenheit, Sicherheitssysteme und automationsbezogene Entitäten werden nicht abgefragt. Schalter für sensible Geräte erst nach gesonderter Prüfung aufnehmen. Automatisierungen gehören in Home Assistant, nicht in die Finanz-App.

## Tests

`node tests/smart-home-test.js` testet die REST-Client-Logik offline.
`node tests/smart-home-ui-test.js http://localhost:8000/` testet mit Playwright den Testmodus und simulierte Geräte. Keine echten Tokens oder Geräte verwenden.
REST-Schnittstelle: [Home Assistant REST API](https://developers.home-assistant.io/docs/api/rest/).
