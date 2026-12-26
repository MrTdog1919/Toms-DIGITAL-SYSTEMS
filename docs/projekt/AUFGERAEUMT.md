# Aufgeräumt (v0.37.0, 24.12.2026)

Auftrag von Tom: „Die App ist zu überladen mit Funktionen … erstelle ein ganzes Team an Assistenten für die Überarbeitung … mit anschließender Veröffentlichung“ und „3 Assistenten für das Design, so dass es schön aussieht“.

## Regel für alles Neue
1. **Groß oder klein, nie weg.** (Ausnahme seit v0.44.0: vier Seiten, die Tom am 26.12.2026 aus dem Menü genommen hat, siehe KERNSTAMM.md.) Jeder Bereich unter „Mehr“ zeigt 3 große Kacheln, also eine volle Reihe (Ausnahme: Bereiche, in die jemand schon etwas eingetragen hat). Alles andere steht klein im selben Bereich bei „Auch hier“. Gelöscht wird nichts.
2. **Feste Plätze bleiben** (KERNSTAMM.md): Reihenfolge und Bereich stehen in `MEHR_BEREICHE`. Nichts wird nach Nutzung sortiert. Welche Kacheln ab Werk klein sind, steht in `MK_KLEIN` (app.js).
3. **Eine Funktion, ein Ort.** Neue Knöpfe nur dort, wo die Funktion wohnt. Andere Seiten verlinken höchstens.
4. **Eine Hauptaktion oben.** „+ Neu“ steht neben dem Titel, nicht unter einer langen Liste.
5. **Was nichts braucht, ist zugeklappt.** Fertige Dienste, Auswertungen und Hilfetexte stehen in einem Aufklapper.

## Was in v0.37.0 umgesetzt ist
- Mehr: 24 → 12 große Kacheln (Geld: Fixkosten, Einnahmen, Sparziele · Alltag: Kochen, Fokus, Unterwegs · Wissen & Hilfe: Pilot, Assistent, Rückmeldung · Konto & Einstellungen: Verbindungen, Daten, Einstellungen). Klein: Schulden, Statistik, Ausblick, Import, Kategorien, Regeln, Gewohnheiten, Baukasten, Profil, Konto, Tarif, Sync & Bank. Mit eingetragenen Schulden oder Gewohnheiten bleibt deren Kachel groß. Einmaliger Hinweis „Aufgeräumt ✓“ mit „Alles wie vorher“. Anpassen: 👁️ groß/klein, „Aufgeräumter Standard“ (setzt genau die feste Liste `MK_KLEIN`, auch Schulden/Gewohnheiten klein), „Alle groß“. Speicher nur auf dem Gerät: `<KEY>.mehr` mit `v5`, `hidden`, `vorher`, `hinweis`.
- KI: 4 Startideen statt 8; ist die KI gesperrt, steht der Grund oben.
- Umsätze: „Wohin ging das Geld?“ zugeklappt, Import-Link unter der Liste.
- Verbindungen: „Teilen, Wege, Musik“ zugeklappt, „Demnächst“ entfernt. Ein Name: „Verbindungen“.
- Heute: Einrichtungs-Angebot einzeilig. Einstellungen: Knopf „Einrichtung“.
- Design-Schicht „Aufgeräumt & ruhig“ am Ende von app.css: Überschriften ohne Balken, ein „gewählt“-Zustand, Schalter-Farben, Knopfgruppen, KI ohne Violett, neues Zahnrad, Akzentschrift 5,3:1.

## Grundlage
- Messung aller 35 Seiten (Höhe, Bedienelemente, Hauptwahlen im ersten Bildschirm), Bestandsaufnahme (rund 120 sichtbare Funktionen), zwei Design-Prüfungen.
- W3C COGA Design Guide 4.6.3 „Avoid Too Much Content“ (höchstens etwa 5 Hauptwahlen, Rest hinter „mehr“) und 4.9.3 „Support Simplification“: https://www.w3.org/TR/coga-usable/
- Nielsen Norman Group, Progressive Disclosure (häufige Aufgaben vorn, seltene eine Ebene tiefer, höchstens zwei Ebenen): https://www.nngroup.com/articles/progressive-disclosure/
- Nielsen Norman Group, The Power of Defaults (die meisten sehen nur den Standard): https://www.nngroup.com/articles/the-power-of-defaults/

## Noch offen (nächste Schritte, nicht umgesetzt)
- ~~Heute ist noch etwa 2 Bildschirme hoch (Ziel 1,5).~~ Erledigt in v0.38.0: Geldkarte kompakter, „Mein Tag“ höchstens 3 Zeilen (Rest unter „Alle … anzeigen“), Satz unter der Geldkarte nur bei Handlungsbedarf, Einstiegskarten kürzer. Gemessen auf iPhone 13 (Safari-Höhe 664 px): Beispieldaten 1,94 → 1,56 Bildschirme, mit 3 Terminen und 2 Aufgaben 2,47 → 1,96.
- Profil: 11 Zustimmungen untereinander (6 Bildschirme). Besser: Zustimmung dort fragen, wo ein Dienst eingeschaltet wird.
- Regeln und Kategorien zusammenlegen; Woche und Ausblick zusammenführen; Planen zeigt Gruß und Datum doppelt.
- Emojis und Linien-Symbole gemischt: einheitliche Symbole (eigene Zeichnungen) wären der nächste große Schritt fürs Aussehen.
- Mit 3–5 Menschen mit ADHS testen.
