# Projektstatus CentPilot

Stand: 7.12.2026 · geprüft mit Tagescheck, CI und Server-Abfragen (nur lesend)

## Kurzfazit
Die App ist stabil und breit ausgebaut. Alle Prüfungen sind grün. Es gibt keinen kritischen Fehler.
Für einen Verkauf fehlen vor allem **Benutzerkonten, Zahlungen, signierte Store-Apps und Rechtliches**. Das meiste davon kostet Geld oder braucht Konten des Eigentümers.

## Versionen
| Teil | Stand | Prüfung 7.12.2026 |
|---|---|---|
| Live (Haupt-App) | v0.19.0 (Design 2.0) | nach Merge online, `?v=0.19.0` |
| Dev `/dev/` | v0.18.0 + Patch „Mein Tarif“ | Tagescheck 16/16 grün, Online = Repo |
| Beta | 1.12 (Stand Live v0.18.0) | Tagescheck 16/16 grün, Online = Repo |
| Android / iOS | Dev-Variante, CI-Build grün | Debug-APK, unsignierte IPA |
| Server Sync (`mp-sync`) | v13, Verschlüsselung Stufe 2b im Code | Anmeldung v2 (abgeleiteter Code) aktiv |
| Server Produkt (`license`, `stripe-webhook`) | bereitgestellt, nicht in Benutzung | Zahlungen aus |

## Funktioniert
- Tagesbudget, Ampel, Kaufcheck mit 24-Stunden-Merkliste, Ruhig-Modus, anpassbare Startseite
- Umsätze, CSV-Import (Spaltenerkennung) und CSV-Export, Kategorien, Töpfe/Limits, Regeln
- Fixkosten & Abos, Erkennung wiederkehrender Zahlungen (regelbasiert), Kündigen-Assistent
- Einnahmen (einmalig/monatlich), Schulden, Sparziele, Ausblick 30 Tage mit Puffer-Warnung
- „Zu erledigen“: fehlende Abbuchungen, ausstehende Einnahmen, Dubletten, überzogene Töpfe, Bank-Freigabe läuft ab
- Pilot: Offline-Assistent mit Wissensdatenbank (99 Artikel) und Notizen
- Proaktive Hinweise (seit v0.18.0): Budget-Tempo, Topf-Prognose, Engpass, Sparziel in Gefahr, ungewöhnliche Ausgabe; gekennzeichnet als Prognose oder Auffällig
- Suche für alles, Firmenlogos (abschaltbar), Wartungsseite, Barrierefreiheit (44 px, 14 px, Kontrast AA)
- Gerätesync mit Ende-zu-Ende-Verschlüsselung (AES-GCM), Bankabruf (nur Eigentümer, Enable Banking)
- Lizenz-Kern Free/Plus/Lifetime (alles freigeschaltet, Flags aus)

## Fehlt
| Bereich | Was fehlt | Kostet Geld / braucht Eigentümer |
|---|---|---|
| Konten | Benutzerkonten (Anmeldung, Profil) | nein (Supabase Free) |
| KI | Echte Sprach-KI (Server-Funktion vorhanden, ohne API-Schlüssel aus) | ja, pro Abfrage |
| Bank für Kunden | Bankabruf für Dritte (heute nur privater Zugang) | ja (z. B. finAPI) |
| Zahlungen | Stripe-Konto, Apple In-App, Google Play Billing | ja |
| Apps | Store-Varianten (eigene App-ID, Signatur), Store-Texte, Screenshots | ja (Apple 99 €/Jahr, Google 25 $) |
| Recht | vollständiges Impressum, geprüfter Datenschutz, Gewerbe, Markenprüfung „CentPilot“ | Eigentümer |
| Betrieb | Fehlerüberwachung (heute nur täglicher Tagescheck) | lokal ohne Kosten möglich |
| Support | Feedback-Adresse in der Beta ist leer | Eigentümer |
| Erinnerungen | Push-Benachrichtigungen | mittel/hoch |

## Fehlerhaft oder offen
- Keine kritischen Fehler gefunden.
- Server-Hinweis (Supabase, Warnung): Erweiterung `pg_net` liegt im Schema `public`. Gering, Änderung am Produktivserver nur mit Okay.
- Server-Sperre `MP_REQUIRE_SEALED` und Löschen von `MP_TOKEN`: laut Plan offen, von außen nicht prüfbar.
- Secret `LICENSE_PRIVATE_JWK` im Produkt-Server: Status unbekannt (wird erst für Lizenzen gebraucht).
- Veraltete Entwurf-PRs Live #36 und Beta #13 am 7.12.2026 geschlossen.

## Technische Schulden
- `app.js` ist eine große Datei (ca. 2.000 Zeilen, 170 KB), ohne Typprüfung.
- Dev-Funktionen als `.patch`-Dateien: bricht leicht, wenn Live sich ändert.
- `docs/ENTWICKLUNG.md` nennt noch Stand v0.16.0.
- Speicher heißt noch `moneypilot.v1` (bewusst gelassen, sonst Datenverlust).
- Keine `LICENSE`-Datei, Repo öffentlich (Code für alle sichtbar).

## Monetarisierung
Vorbereitet, **ausgeschaltet** (`MONETIZATION_ENABLED=false`, `PREMIUM_ENABLED=false`, `BETA_MODE=true`). Details: [MONETIZATION.md](MONETIZATION.md).
