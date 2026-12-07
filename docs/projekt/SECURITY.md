# Sicherheit CentPilot

Stand: 7.12.2026

## Umgesetzt
- Daten liegen auf dem Gerät. Sync-Stand Ende-zu-Ende verschlüsselt (AES-GCM, PBKDF2 600.000), Stufe 2.
- Stufe 2b: Server kennt nur einen abgeleiteten Anmelde-Code, nicht das Sync-Passwort (aktiv, geprüft 7.12.).
- Vergleich der Anmeldung in konstanter Zeit. RLS sperrt alle Tabellen für direkte Zugriffe.
- Dev-Version und Apps schreiben nie zurück.
- Beta: Content-Security-Policy ohne Verbindungen nach außen, Datenschutz-Scan in CI.
- Tagescheck: Suche nach Schlüsseln, Tokens und echten IBANs im Repo.
- Secrets nur im Supabase-Dashboard bzw. GitHub-Secrets, nie im Repo.

## Offen
| Punkt | Risiko | Wer |
|---|---|---|
| `MP_REQUIRE_SEALED=1` setzen | mittel: Klartext wird sonst noch angenommen | Eigentümer (Dashboard) |
| `MP_TOKEN` löschen, wenn alle Geräte neu sind | gering | Eigentümer |
| `pg_net` aus Schema `public` verschieben (Supabase-Warnung) | gering | KI vorbereiten, Okay nötig |
| `cron_key`-Vergleich in konstanter Zeit | sehr gering | KI (Server-Code, Bereitstellung mit Okay) |
| Bankumsätze nur kurz auf dem Server (`MP_TX_RETENTION_DAYS`) | mittel | Eigentümer |
| Firmenlogos: Rechte prüfen vor Verkauf | rechtlich | Eigentümer |
| Fehlerüberwachung fehlt | Betrieb | KI (lokal, ohne Fremddienst) |

## Regeln
Keine Umgehung von Zugriffsschutz. Keine Daten an Dritte ohne Zustimmung. Neue Datenflüsse immer abschaltbar und unter Mehr → Daten erklärt.
