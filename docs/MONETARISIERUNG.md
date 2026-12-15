# CentPilot Monetarisierung – Phase 1 (Bestandsaufnahme) und Phase 2 (Architektur)

Stand: 6.12.2026, Basis Live v0.17.7 (Commit 12bfb0e), Beta 1.10. Phase 1+2 = Analyse und Plan. Phase 3 Schritte 1–4 umgesetzt, nur in `/dev/` (siehe Abschnitt 3). Keine Datenbank, keine Konten, keine Zahlungen.

Status-Kennzeichen: ✅ fertig implementiert · 🧪 erfolgreich getestet · ⏳ noch nicht getestet · 🔒 externe Freigabe erforderlich · 🛠 manuelle Einrichtung erforderlich · ⚖️ rechtlich ungeprüft

---

## PHASE 1 – BESTANDSAUFNAHME

### 1.1 Architektur heute

| Teil | Technik | Ort |
|---|---|---|
| Web-App / PWA (Live) | Vanilla JS ohne Framework: `core.js` (Rechenkern, 1.226 Zeilen), `app.js` (Oberfläche, 2.019 Zeilen), `sw.js` (offline) | GitHub Pages, Repo `MrTdog1919/Toms-DIGITAL-SYSTEMS` |
| Dev-Version | Build aus Live + Patches (`tools/build-dev.mjs`), schreibt nie zurück | `/dev/` |
| Beta | Build aus Live (`tools/build-app.mjs`), **kein Server**, CSP `connect-src 'self'`, nur Beispieldaten | Repo `Centpilot-beta/Centpilot-beta` |
| Android/iOS | Capacitor 7.6.11 um `dev/`, App-ID `de.centpilot.dev`, Debug-APK + unsignierte IPA per GitHub Actions | `native/` |
| Server | Supabase-Projekt „moneypilot-sync“ (Frankfurt), 2 Edge Functions: `mp-sync` (v13), `ki-erkennung` (v6), beide `verify_jwt=false` | Supabase |
| Bankabruf | Enable Banking (privater Zugang), Cron 2×/Tag | Supabase |

### 1.2 Datenbank und Benutzerverwaltung (geprüft 6.12.2026, nur gelesen)

| Tabelle | Zeilen | Zweck |
|---|---|---|
| `mp_state` | 1 | **Ein** App-Stand (`id = 1` per Check erzwungen), JSON, ab v0.17.2 verschlüsselt (AES-GCM) |
| `mp_bank_tx` | 827 | Bankumsätze |
| `mp_session` | 3 | Bank-Sitzungen |
| `mp_config` | 7 | interne Werte (cron_key u. a.) |

**Wichtigster Befund:** Es gibt **keine Benutzerkonten**. Die ganze Server-Seite ist eine **Ein-Personen-Installation** für Tom. Anmeldung = ein gemeinsames Sync-Passwort (`MP_TOKEN` bzw. abgeleitet `MP_AUTH`). Keine Supabase-Auth, keine `user_id`, RLS sperrt alles für `anon`/`authenticated`, Zugriff nur über Service-Role in den Funktionen.

Daten der Nutzer liegen im **localStorage** des Geräts (`moneypilot.v1`, Dev `centpilot.dev.v1`, Beta `moneypilot.public-beta.v1`). Backup = JSON-Datei.

Folge: Eine serverseitige Lizenz „pro Benutzerkonto, plattformübergreifend“ ist **mit dem heutigen Server nicht möglich**. Dafür braucht es echte Konten.

### 1.3 Vorhandene Funktionen vs. geplante Tarife

| Geplante Plus-Funktion | Vorhanden? | Wo |
|---|---|---|
| Unbegrenzte Budgets | ja, unbegrenzt | Kategorien/Limits, Budget-Töpfe |
| Erweiterte Statistiken | teilweise | Monate, Händler-Bericht, Ausblick-Grafik; keine eigene Statistik-Seite |
| Erweiterte Prognosen | ja | Tab „Ausblick“ (30 Tage, tiefster Stand, Puffer-Warnung) |
| Schulden- und Ratenverwaltung | ja | Mehr → Schulden |
| Erweiterte Sparziele | ja (Grundform) | Sparziele + Startseiten-Kachel |
| Wiederkehrende Buchungen | ja | Fixkosten & Abos, regelmäßige Einnahmen, Erkennung |
| CSV-Import und -Export | ja | Import mit Spaltenerkennung, Export seit v0.17.7 |
| Erweiterte Analysen | teilweise | Erkennung Abos, Pilot (Offline-Fragen), Händler-Bericht |
| Individuelle Anpassung | ja | Startseite (Kacheln), Ruhig-Modus, Anzeige-Einstellungen |

Free-Funktionen (Einnahmen/Ausgaben, Kategorien, Monatsübersicht, Budget, Bearbeiten/Löschen): alle vorhanden.

**Konflikt im Auftrag:** Fast alle Plus-Funktionen sind **heute schon kostenlos** in der App. „Keine bestehenden Funktionen sperren“ und „vorhandene Funktionen der neuen Tarifstruktur zuordnen“ widersprechen sich. Vorschlag siehe 2.6.

Nicht in der Tarifliste, aber vorhanden und kostenintensiv: **Bankabruf** und **Gerätesync** (Serverkosten, Enable Banking nur privat). KI-Erkennung (Anthropic-Kosten pro Abfrage).

### 1.4 Plattformen

| Plattform | Stand | Für Verkauf fehlt |
|---|---|---|
| Web/PWA | läuft (Live, Beta) | Konten, Bezahlweg, Rechtstexte |
| Android | Debug-APK, nur Dev, auf echten Geräten ungetestet | Release-Signatur, Play-Konto, Play Billing, eigene App-ID |
| iOS | unsignierte IPA, Sideloading | Developer-Konto (99 €/Jahr), StoreKit, App-Review |

### 1.5 Technische Risiken

| Risiko | Schwere | Gegenmaßnahme |
|---|---|---|
| Kein Benutzermodell; Server ist Toms Privatinstanz mit echten Bankdaten | hoch | **Neues, getrenntes Produkt-Backend.** `moneypilot-sync` bleibt unverändert |
| Daten nur lokal → bei „App neu installieren“ weg, außer Backup/Sync | hoch | Lizenz am Konto, Finanzdaten bleiben lokal (Free) bzw. optional verschlüsselter Sync |
| Enable Banking ist privater Zugang, kommerziell nur auf Anfrage | hoch | Bankabruf nicht in Plus zum Start; separat als späteres Zusatzprodukt |
| Lokaler Premium-Status manipulierbar (JS im Browser) | mittel | Server-signierter Entitlement-Token, Ablaufzeit, Prüfung bei Serverfunktionen; reine Offline-Funktionen sind nie 100 % schützbar |
| Apple/Google verlangen IAP für digitale Freischaltung in der App | hoch | Pro Plattform eigener Bezahlweg, Web-Käufe nur im Web (3.1.3(b)) |
| Kein Framework, große Einzeldateien | mittel | Neues Modul `license.js` getrennt, Feature-Flags zentral |
| Lifetime 49,99 € ≈ 17 Monate Plus; dauerhafte Server-/Supportkosten | mittel | Lifetime nur für Plus-Umfang ohne Bankabruf |
| Gültige Lizenz offline | mittel | Token 30 Tage offline gültig, danach Free bis erneute Prüfung (kein Datenverlust) |

---

## PHASE 2 – ARCHITEKTUR

### 2.1 Produktkatalog (Entwurf)

| Produkt-ID | Name | Preis | Typ Web (Stripe) | Typ iOS | Typ Android |
|---|---|---|---|---|---|
| `cp_free` | CentPilot Free | 0,00 € | – | – | – |
| `cp_plus_monthly` | Plus monatlich | 2,99 € | Price, recurring month | Auto-Renewable Subscription | Subscription, Base Plan monatlich |
| `cp_plus_yearly` | Plus jährlich | 24,99 € | Price, recurring year | Auto-Renewable (gleiche Gruppe) | Base Plan jährlich |
| `cp_lifetime` | Lifetime | 49,99 € | Price, one-time | Non-Consumable | One-time product (nicht verbrauchbar) |

Preise brutto inkl. USt. ⚖️ Preisangaben, Kleinunternehmerregelung und USt.-Ausweis ungeprüft.

### 2.2 Lizenzstatus

`FREE`, `PLUS_MONTHLY`, `PLUS_YEARLY`, `LIFETIME`, `EXPIRED`, `CANCELLED` (gekündigt, läuft bis Periodenende), `PAYMENT_PENDING` (Grace/Retry), `REFUNDED`.

Regel „wirksamer Tarif“: `LIFETIME` schlägt alles. Sonst aktives Abo mit `expires_at > jetzt` (auch `CANCELLED` bis Ablauf, `PAYMENT_PENDING` während Kulanzzeit). Sonst `FREE`. `REFUNDED` entzieht sofort.

### 2.3 Lizenzverwaltung (Entitlement-Architektur)

```
App (Web/iOS/Android)
  ├─ license.js: Flags lesen, Token prüfen, Funktionen freischalten
  ├─ Web: Stripe Checkout (gehostet) → Rückkehr
  ├─ iOS: StoreKit 2 über Capacitor-Plugin → Transaktion an Server
  └─ Android: Play Billing über Plugin → purchaseToken an Server
          │
          ▼
Produkt-Backend (NEUES Supabase-Projekt, z. B. „centpilot-prod“)
  ├─ Supabase Auth (E-Mail-Link / Apple / Google)
  ├─ Edge Function `license`:  GET /me → wirksamer Tarif + signierter Token (JWT, 30 Tage)
  ├─ Edge Function `verify-apple`: App Store Server API, JWS prüfen
  ├─ Edge Function `verify-google`: Play Developer API, acknowledge
  ├─ Edge Function `stripe-webhook`: Signatur prüfen, idempotent
  ├─ Apple Server Notifications v2 / Google RTDN (Pub/Sub) → gleiche Verarbeitung
  └─ Tabellen (siehe 2.4), RLS: Nutzer liest nur eigene Zeilen, Schreiben nur Server
```

- **Wiederherstellung / Gerätewechsel:** Anmelden mit demselben Konto → `GET /me`. Zusätzlich „Käufe wiederherstellen“ (StoreKit `sync`, Play `queryPurchases`) für Store-Käufe.
- **Doppelte Zuweisung verhindern:** Eindeutige Schlüssel `(provider, original_transaction_id)` bzw. `purchase_token` bzw. Stripe `subscription_id`; ein Kauf gehört genau einem Konto.
- **Idempotenz:** `payment_events.provider_event_id` UNIQUE; Ereignis wird nur einmal angewendet.
- **Manipulationsschutz:** Status kommt nur vom Server, Token signiert (Ed25519/ES256), App prüft Signatur mit öffentlichem Schlüssel. Kein Kauf wird nur auf Basis der App-Meldung freigeschaltet.
- **Finanzdaten bleiben getrennt:** Das Produkt-Backend speichert **keine** Buchungen. Nur Konto, Käufe, Ereignisse.

**Option statt Eigenbau:** RevenueCat (verwaltet Apple+Google+Stripe, laut Preisseite kostenlos bis 2.500 $ monatlichem Umsatz, danach 1 % auf den gesamten Betrag). Spart viel Store-Code, ist aber ein Drittanbieter mit Kaufdaten (Datenschutz-Prüfung, AV-Vertrag). **Empfehlung:** Eigenbau für Web (Stripe) und eine schlanke serverseitige Prüfung für Apple/Google; RevenueCat als Ausweichplan, falls Store-Prüfung zu aufwendig wird.

### 2.4 Datenbankmigration (neues Projekt, nur additiv)

Neue Tabellen im **neuen** Projekt (nicht in `moneypilot-sync`):

| Tabelle | Wichtige Spalten |
|---|---|
| `product_catalog` | `id`, `name`, `kind` (subscription/lifetime), `period`, `price_cents`, `currency`, `stripe_price_id`, `apple_product_id`, `google_product_id`, `active` |
| `user_entitlements` | `user_id` (PK), `status`, `product_id`, `source` (stripe/apple/google/manual), `expires_at`, `updated_at` |
| `purchases` | `id`, `user_id`, `provider`, `provider_ref` (UNIQUE mit provider), `product_id`, `status`, `started_at`, `expires_at`, `raw_ref` (nur IDs) |
| `payment_events` | `id`, `provider`, `provider_event_id` UNIQUE, `type`, `received_at`, `processed_at`, `result` (keine Kartendaten) |
| `billing_history` | über Stripe Customer Portal statt eigener Tabelle (weniger Datenhaltung) |

`subscriptions` und `purchases` werden zu **einer** Tabelle `purchases` zusammengefasst (weniger Doppelung).

Migrationsplan: (1) SQL-Datei `sync/billing/schema.sql` im Repo, (2) erst in Supabase-Branch oder lokaler Instanz testen, (3) Anwenden nur mit Toms Okay. Bestehende Daten: **keine Änderung**, weil getrenntes Projekt. Toms localStorage-Daten bleiben wie sie sind.

### 2.5 Feature-Flags

Neue Datei `flags.js` (bzw. Feld in `config.js` der Beta), Standard:

```js
MONETIZATION_ENABLED = false   // Upgrade-Seite, Kaufknöpfe
PREMIUM_ENABLED      = false   // Sperren aktiv; false = alles frei wie heute
BETA_MODE            = true
```

Mit `PREMIUM_ENABLED=false` ruft die App `can(feature)` auf und bekommt immer `true` → **keine sichtbare Änderung**. Fernschalter wie bei `wartung.json` möglich (`flags.json`), aber Sperren wird nie per Fernschalter erzwungen, ohne dass die App-Version es kennt.

### 2.6 Vorschlag Free vs. Plus (Entscheidung erst vor Release)

Damit niemand etwas verliert:
1. **Bestandsschutz:** Wer CentPilot vor dem Release nutzt (Tom, Beta-Tester), bekommt `LIFETIME` (Quelle `manual`) oder Free mit allen heutigen Funktionen.
2. Für **neue** Nutzer Free mit Grenzen statt harter Sperre, z. B. 3 Budget-Töpfe, 1 Sparziel, Ausblick 7 statt 30 Tage, CSV-Import frei, CSV-Export Plus.
3. Erkennung, Pilot, Statistiken ausführlich → Plus.

### 2.7 Zahlungsanbieter (Recherche 6.12.2026)

| Anbieter | Ergebnis | Quelle (abgerufen 6.12.2026) |
|---|---|---|
| **Stripe (Web)** | EWR-Standardkarten 1,5 % + 0,25 €, SEPA-Lastschrift 0,35 €, Stripe Billing 0,7 % des Abo-Volumens, keine Grundgebühr. Testmodus kostenlos. Beispiel 2,99 €-Abo: ca. 0,32 € Gebühr (eigene Rechnung) | https://stripe.com/de/pricing |
| **Apple** | 3.1.1: Freischalten von Funktionen in der App nur per In-App-Kauf, Wiederherstellen anbieten. 3.1.2(a): Abos müssen auf allen Geräten des Nutzers verfügbar sein. 3.1.3(b): Web-Käufe dürfen in der App genutzt werden, **wenn dieselben Produkte auch als IAP angeboten werden**. Links zu externen Käufen nur USA frei, EU nur mit Entitlement + Gebühren (neue einheitliche EU-Bedingungen ab 1.10.2026). Seitendatum auf der Guideline-Seite nicht ausgewiesen | https://developer.apple.com/app-store/review/guidelines/ ; https://developer.apple.com/support/apps-using-alternative-payment-providers-in-the-eu/ |
| **Google** | Play Billing Pflicht für digitale Funktionen/Abos; Hinweise auf andere Bezahlwege nur in Programmen für berechtigte Regionen. Neues Gebührenmodell ab 30.6.2026 in USA/UK/EWR: 10 % Servicegebühr (erste 1 Mio. $ und Abos) + 5 % bei Nutzung von Play Billing. Richtlinienseite ohne Datum (©2026) | https://support.google.com/googleplay/android-developer/answer/9858738 ; https://android-developers.googleblog.com/2026/06/play-expanded-billing.html (Juni 2026) |
| **RevenueCat** | kostenlos bis 2.500 $ MTR, dann 1 % vom Gesamtbetrag | https://www.revenuecat.com/pricing/ |

Hinweis: Apple- und Google-Seiten ändern sich häufig. Vor Phase 5 erneut prüfen.

**Folge für den Aufbau:** In der iOS- und Android-App keine Stripe-Knöpfe und keine Links zum Web-Kauf (EU). Im Web: Stripe. Ein Konto sieht alle Käufe, egal wo gekauft.

### 2.8 Implementierungsplan (Phase 3, kleine Schritte, alles zuerst `/dev/`)

| # | Schritt | Kosten | Status |
|---|---|---|---|
| 0 | Sicherungspunkt: Git-Tag `vor-monetarisierung-v0.17.7` | 0 € | ⏳ |
| 1 | `flags.js` + `license.js` (`can()`, Tarifanzeige), alle Flags aus → Tests: App verhält sich exakt wie v0.17.7 | 0 € | ⏳ |
| 2 | Upgrade-Seite + „Mein Tarif“ unter Mehr, nur sichtbar mit `MONETIZATION_ENABLED` (in Dev per Schalter) | 0 € | ⏳ |
| 3 | Produktkatalog + SQL-Schema als Datei, Edge Functions `license` / `stripe-webhook` mit Testmodus, Tests mit nachgebildeten Ereignissen | 0 € | ⏳ |
| 4 | Automatische Tests der 15 Szenarien aus dem Auftrag gegen die Lizenzlogik (ohne echten Anbieter) | 0 € | ⏳ |
| 5 | Neues Supabase-Projekt + Auth anlegen | 0 € (Free-Tarif) | 🛠 🔒 Tom |
| 6 | Stripe-Konto im Testmodus, Produkte anlegen, Webhook verbinden, Sandbox-Kauf | 0 € | 🛠 Tom |
| 7 | Android: Play-Konto, Billing-Plugin, Testkäufe mit Lizenztestern | 25 $ einmalig | 🔒 Tom |
| 8 | iOS: Developer-Programm, StoreKit-Plugin, Sandbox-Käufe | 99 €/Jahr | 🔒 Tom |
| 9 | Live/Beta-Übernahme mit Flags aus | 0 € | 🔒 Toms Okay |

Schritte 1–4 gehen ohne Konto, ohne Geld und ohne Risiko für Bestandsdaten.

### 2.9 Benötigte externe Dienste und Zugangsdaten

| Dienst | Was | Kosten | Status |
|---|---|---|---|
| Supabase (neues Projekt „centpilot-prod“) | URL, anon key, Service-Role (nur als Secret) | Free-Tarif 0 €; Limit 2 aktive Gratis-Projekte (NeuroConnect ist pausiert) | 🛠 🔒 |
| Stripe | Konto (Name, Adresse, Bankverbindung, ggf. Gewerbe), `STRIPE_SECRET_KEY` (Test), `STRIPE_WEBHOOK_SECRET`, Price-IDs | 0 € fix | 🛠 🔒 |
| Apple Developer Program | Konto, App-ID, IAP-Produkte, App Store Server API Key (`.p8`, Key-ID, Issuer-ID), Shared Secret, Sandbox-Tester | 99 €/Jahr | 🔒 |
| Google Play Console | Entwicklerkonto, App, Produkte, Service-Account (JSON) für Play Developer API, Pub/Sub für RTDN, Lizenztester | 25 $ einmalig | 🔒 |
| Signatur-Schlüssel Lizenz-Token | Schlüsselpaar, privat nur als Secret | 0 € | 🛠 |
| Gewerbeanmeldung | Voraussetzung für Stripe/Stores als Verkäufer | je nach Gemeinde ca. 20–60 € | 🔒 ⚖️ |
| Rechtstexte | AGB, Widerrufsbelehrung (digitale Inhalte), Datenschutz (Stripe, Apple, Google als Empfänger), Impressum, Preisangaben | ggf. Generator/Anwalt | ⚖️ ungeprüft |
| Marke „CentPilot“ | Markenrecherche/Anmeldung DPMA | ab 290 € | 🔒 ⚖️ |

Keine dieser Stellen wurde angelegt oder bezahlt.

### 2.10 Datenschutz und Recht (alles ⚖️ ungeprüft)

- Keine Kartendaten bei uns (Stripe Checkout gehostet). Nur IDs speichern.
- Produkt-Backend ohne Finanzbuchungen. Analytik nur aus Kauf-/Kontotabellen (MRR, ARR, Conversion, Kündigungen), keine Buchungen, kein Werbe-Tracking.
- Konto löschen: Löschen von Konto + `purchases` nach Ablauf gesetzlicher Aufbewahrungsfristen (Rechnungen ggf. 10 Jahre bei Stripe) – rechtlich zu klären.
- Widerrufsrecht bei digitalen Inhalten/Abos, Button „zahlungspflichtig bestellen“, Kündigungsbutton im Web (§ 312k BGB) – rechtlich zu prüfen, nicht als erfüllt anzusehen.
- AV-Verträge: Supabase, Stripe, ggf. RevenueCat.

### 2.11 Testszenarien (geplant, ⏳)

Neuer Nutzer = Free · Kauf Plus monatlich · jährlich · Lifetime · Kündigung (läuft bis Ende) · Ablauf → Free · Zahlung fehlgeschlagen → PAYMENT_PENDING → Free · Erstattung → sofort Free · Gerätewechsel · Neuinstallation · Wiederherstellen · Anmeldung iOS+Android gleiches Konto · Sync Status · Offline mit Token (30 Tage) · Finanzdaten unverändert (Vergleich localStorage vor/nach) · Webhook doppelt → nur einmal angewendet · gefälschter Token → abgelehnt.

---

## PHASE 3 – Schritte 1–4 (6.12.2026, nur `/dev/`)

| Teil | Datei | Status |
|---|---|---|
| Sicherungspunkt | Git-Bundle `sicherung-vor-monetarisierung-v0.17.7.bundle` im Projektordner (Tag-Push über den Proxy nicht möglich; Commit 12bfb0e bleibt im Live-Zweig) | ✅ |
| Feature-Flags + Lizenz-Kern | `billing/license.js` (Katalog, Status, `effective`, `applyEvent`, `can`, ES256-Token) | ✅ 🧪 |
| Stripe-Übersetzung + Signatur | `billing/stripe.js` | ✅ 🧪 (nachgebildete Ereignisse) · ⏳ echtes Stripe |
| Tarif-Seite + „Mein Tarif“ | `tools/dev-patches/30-tarif.patch` → `dev/` | ✅ 🧪 |
| Sperr-Haken (nur mit Flags an) | 2. Sparziel, CSV-Export → Hinweis + Tarif-Seite, keine Daten weg | ✅ 🧪 (Flags im Test eingeschaltet) |
| Datenbank-Schema | `sync/billing/schema.sql` (neues Projekt, additiv, RLS) | ✅ · ⏳ nicht angewendet |
| Server-Funktionen | `sync/billing/license/index.ts`, `sync/billing/stripe-webhook/index.ts` (+ `_shared/` per `node tools/build-billing.mjs`) | ✅ typgeprüft (`deno check`) · ⏳ nicht bereitgestellt |
| Kennzahlen ohne Finanzdaten | View `kpi_overview` (Konten, Plus, Lifetime, MRR, ARR) | ✅ · ⏳ |

Tests: `node tests/billing-test.js` (53 Prüfungen: 15 Szenarien, Manipulation, Idempotenz, fremdes Konto, Reihenfolge, Stripe), `node tests/tarif-test.js <url>/dev/` (26 Prüfungen inkl. „Finanzdaten unverändert“, „kein Aufruf zu Zahlungsanbietern“). Alle bisherigen Tests für Live und Dev grün.

Bewusst noch nicht gebaut (braucht Konten/Freigabe): Anmeldung in der App, Stripe Kundenportal (Abo verwalten, Rechnungen), Konto löschen, Apple/Google-Adapter, Erstattung bei Abos (Abo-ID an der Zahlung fehlt ohne Stripe-Abfrage).

### Nächste Schritte (alle 🔒 Toms Freigabe)
5. Neues Supabase-Projekt „centpilot-prod“ + Auth · 6. Stripe-Konto im Testmodus · 7. Google Play (25 $) · 8. Apple (99 €/Jahr) · 9. Übernahme in Live/Beta mit Flags aus.

### Produkt-Server eingerichtet (6.12.2026, auf Toms Freigabe)

| Teil | Status |
|---|---|
| Supabase-Projekt `centpilot-prod` (Ref `xjcbnvznnmyiwikqzwwm`, Frankfurt, Free-Tarif, 0 €) | ✅ angelegt |
| Schema (Migrationen `billing_schema_v1`, `billing_grants_kpi_v1`), Katalog mit 4 Produkten | ✅ 🧪 (anon liest nur Katalog; Käufe/Ereignisse für anon gesperrt) |
| Funktion `license` (verify_jwt an) | ✅ 🧪 Start + „Bitte anmelden“ ohne Konto · ⏳ mit echtem Konto |
| Funktion `stripe-webhook` (verify_jwt aus, eigene Signaturprüfung) | ✅ 🧪 gefälschte Signatur → 400 · ⏳ mit echtem Stripe |
| Öffentlicher Lizenz-Schlüssel in der Dev-App (`CPL_PUB`) | ✅ |
| Secret `LICENSE_PRIVATE_JWK` | 🛠 Tom trägt im Dashboard ein (Datei im privaten Projektordner) |
| Secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_URL` | 🔒 nach Stripe-Testkonto |
| Anmeldung (Auth) in der App | ⏳ nächster Bau-Schritt |

`moneypilot-sync` wurde nicht verändert.

## Benutzerkonten (Entwurf, 7.12.2026)
- `billing/konto.js` (CPK): Anmelden, Konto erstellen, Passwort vergessen, Token erneuern, Abmelden über Supabase Auth (GoTrue-REST) im Produkt-Projekt. Holt danach die Lizenz über `license/me` und legt den signierten Token lokal ab.
- Dev-Patch `tools/dev-patches/99zf-konto.patch`: Mehr → Konto. Standardmäßig **aus** (kein Server eingetragen). Ohne Konto läuft alles wie bisher.
- Datenschutz: Das Konto überträgt nur E-Mail, Passwort und Token. Keine Finanzdaten. Test: `tests/konto-test.js` (Server nachgebildet).
- Einschalten (nur mit Freigabe): URL + öffentlichen Schlüssel in `CONFIG` eintragen; in Supabase Auth: E-Mail-Bestätigung an, Weiterleitungs-Adressen der App eintragen, eigener Mailversand (SMTP) vor echtem Start.
- Konto löschen ist gebaut (15.12., Server-Route `license/delete`, noch nicht bereitgestellt). Fehlt noch vor Start: Datenschutzerklärung um Konten ergänzen.
