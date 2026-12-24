# Externe Dienste in CentPilot (Stand 24.12.2026, v0.35.0, Zustimmung im Profil: `unterwegs` für Tankpreise und Wechselkurse)

Grundregel: **nur offizielle Wege, nichts verlässt das Gerät, bevor jemand tippt, CentPilot verschickt nie selbst.** Keine Schlüssel im Repo, keine Kosten.
Einstellungen liegen in `<KEY>.dienste` (nur dieses Gerät, kein Sync).

| Dienst | Weg | Was geht raus | Kosten / Bedingungen | Quelle |
|---|---|---|---|---|
| WhatsApp | Link `https://wa.me/?text=…` (Kontaktauswahl in WhatsApp) | Nur der Text, erst beim Tipp, gesendet wird in WhatsApp | kostenlos | https://faq.whatsapp.com/5913398998672934/ |
| Teilen-Menü | `navigator.share` (Signal, Telegram, Mail …) | wie oben | kostenlos | Web Share API |
| PayPal.Me | Link `https://paypal.me/<name>/<betrag>EUR` im Nachrichtentext | Name und Betrag, erst wenn die andere Person tippt | Link kostenlos; Gebühren nicht geprüft | https://www.paypal.com/de/cshelp/article/was-ist-paypalme-help432 |
| Google Maps | Maps-URL `https://www.google.com/maps/dir/?api=1&destination=…&travelmode=…` | Ziel, beim Tipp | kein Schlüssel, keine Kosten | https://developers.google.com/maps/documentation/urls/get-started |
| Apple Karten | `https://maps.apple.com/directions?destination=…&mode=…` (ab iOS 18.4) | Ziel, beim Tipp | kostenlos | https://developer.apple.com/documentation/mapkit/unified-map-urls |
| Parkplatz | Standort des Geräts (`geolocation`) | nichts (bleibt auf dem Gerät) | – | – |
| Tankpreise | Tankerkönig `json/list.php`, eigener Schlüssel je Nutzer | Standort auf ca. 1 km gerundet + Schlüssel, nur auf Tipp, max. 1×/Minute | kostenlos, CC BY 4.0 (Quelle nennen), Schlüssel nie veröffentlichen, nicht für Mineralölfirmen | https://creativecommons.tankerkoenig.de/ , AGB https://onboarding.tankerkoenig.de/geschaeftsbedingungen |
| Wechselkurse | Frankfurter `api.frankfurter.dev/v2/rates?base=EUR&quotes=XXX` | nur die Währung, nur auf Tipp; laut Anbieter keine Protokolle | kostenlos, ohne Schlüssel, auch kommerziell erlaubt, Nennung erwünscht | https://frankfurter.dev/ |
| Kalender-Datei | `.ics` mit Wiederholung und Erinnerung, entsteht auf dem Gerät | nichts; nach dem Import liegt sie im Kalender der Person | – | RFC 5545 |
| Fokus-Musik | Playlist-Link (Spotify, Apple Music, YouTube, Deezer, SoundCloud, Amazon Music), nur https, bekannte Domains | nichts, bis man tippt | kostenlos | – |
| Abo verwalten | Offizielle Abo-Seiten im Kündigen-Fenster (Netflix, Spotify, YouTube, Google Play, Apple, PayPal) | – | – | Hilfeseiten der Anbieter |

## Bewusst nicht gebaut
- **WhatsApp-Chats lesen/automatisch senden:** keine offizielle Schnittstelle für private Konten; die Business-Plattform ist nicht für Privatnutzung. Inoffizielle Clients verstoßen gegen die Nutzungsbedingungen (EWR, gültig ab 17.08.2026: kein Zugriff „through automated means“ in unerlaubter Weise) und können zur Sperre führen.
- **Spotify-Schnittstelle (Wiedergabe, Hörverlauf):** Personal-Stufe braucht Premium beim App-Inhaber, max. 5 weitere Nutzer, nur nichtkommerziell; Steuerung per Sprachassistent und Analyse/Profilbildung sind laut Developer Policy untersagt. Für ein verkaufbares Produkt ungeeignet → nur Link.
- **Google Maps Platform (APIs mit Schlüssel):** braucht Abrechnungskonto. Die URLs reichen.
- **Tankerkönig-Schlüssel im Code:** verboten (Anbieter) und unsicher. Jede Person beantragt ihren eigenen.

## Vor einem Verkauf prüfen
- Tankerkönig: Freischaltung pro Nutzer ist Handarbeit; für viele Nutzer kostenpflichtiger Vertrag oder eigener Server nötig.
- PayPal.Me: Darstellung des Betrags mit Nachkommastellen am echten Konto testen.
