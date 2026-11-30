# Bankabruf einrichten (einmalig, ca. 20 Minuten)

Am besten am Computer erledigen. Kosten: 0 €.

Server und Datenbank sind schon fertig. Es fehlen nur deine drei Schlüssel.

## Schritt 1: App online stellen (GitHub Pages)
1. https://github.com/MrTdog1919/Toms-DIGITAL-SYSTEMS/settings öffnen, ganz unten bei „Danger Zone“ auf **Change visibility → Public**.
2. Links auf **Pages**. Bei „Source“ **Deploy from a branch** wählen, dann Branch `claude/project-thread-uuxvih` und Ordner `/ (root)`, danach **Save**.
3. Nach 1 bis 2 Minuten prüfen, ob https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/ öffnet.

## Schritt 2: Enable Banking (kostenlos)
1. Auf https://enablebanking.com ein Konto anlegen und im **Control Panel** anmelden.
2. **API applications → Add a new application**:
   - Environment: **Production** (nicht Sandbox)
   - Name: `MoneyPilot privat`
   - Allowed redirect URLs: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/`
   - Description: `Private Finanzübersicht, nur eigene Konten`
   - Für Datenschutz- und AGB-Link geht ebenfalls `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/`
3. Beim Anlegen erzeugt der Browser einen **privaten Schlüssel** (.pem-Datei) und speichert ihn in „Downloads“. Gut aufheben und niemandem schicken, auch nicht im Chat.
4. Die **Application ID** notieren.
5. Bei der App auf **Activate by linking accounts** klicken. Danach deine Konten bei **Sparda-Bank** und **Revolut** bestätigen. Erst dann ist der kostenlose Modus aktiv.

## Schritt 3: Schlüssel bei Supabase eintragen
https://supabase.com/dashboard/project/hcmuusxtdonazyrupgui/functions/secrets öffnen und drei Secrets anlegen:

| Name | Wert |
|---|---|
| `EB_APP_ID` | Application ID aus Schritt 2 |
| `EB_PRIVATE_KEY` | kompletter Inhalt der .pem-Datei (mit `-----BEGIN…` und `-----END…`) |
| `MP_TOKEN` | ein langes Passwort, das du dir ausdenkst (Sync-Passwort) |

## Schritt 4: In der App verbinden
1. In Safari https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/ öffnen, dann Teilen → **Zum Home-Bildschirm**.
2. In der App unter **Mehr → Daten** **Neu einrichten** wählen und den heutigen Kontostand eintragen.
3. Unter **Mehr → Bankabruf** das Sync-Passwort eingeben.
4. Bank suchen (z. B. „Sparda“), antippen und bei der Bank freigeben. Danach dasselbe für Revolut.

Ab jetzt holt der Server um 6 und 18 Uhr deine Umsätze. Beim Öffnen der App kommen sie an.

## Gut zu wissen
- **Erneuern:** Die Freigabe endet nach 90 bis 180 Tagen (je nach Bank). MoneyPilot erinnert dich 14 Tage vorher unter „Zu erledigen“.
- **Wo die Daten liegen:** Deine Umsätze liegen zusätzlich in deiner Supabase-Datenbank in Frankfurt. Nur der Server darf sie lesen.
- **Ruhender Server:** Supabase legt kostenlose Projekte nach etwa 7 Tagen ohne Nutzung schlafen. Wenn du die App regelmäßig öffnest, passiert das nicht. Falls doch, im Supabase-Dashboard auf „Restore“ klicken.
- **Amazon Visa:** Kreditkarten sind oft nicht über die Schnittstelle abrufbar. Wenn sie in der Bankliste fehlt, bleibt für sie der CSV-Import.
