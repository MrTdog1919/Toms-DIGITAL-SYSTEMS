# Kernstamm: feste Plätze in CentPilot (Dev-Patch 99zh, v0.27.0)

Ziel (Tom, 15.12.2026): Jede Funktion hat einen festen Platz. Nichts wird verschoben, wenn neue Funktionen dazukommen. Gleiche Abläufe überall, wie bei WhatsApp oder Facebook.

## Der Kern (ändert sich nie)
| Ort | Aufbau |
|---|---|
| Leiste unten | Immer 5 Plätze: **Heute · Planen · KI (Mitte, hervorgehoben) · Umsätze · Mehr**. Nicht ausblendbar, nicht verschiebbar. (Nur die Freunde-Beta hat noch keinen KI-Platz.) |
| Kopf oben | Links **Zurück** (auf Unterseiten) oder Logo, Mitte **Name der Seite** (auf Heute „CentPilot“), rechts **Suche** und **Einstellungen**. |
| „+“ | Fest unten rechts über der Leiste (Heute, Planen, Umsätze, Ausblick, Konten). Auf KI und Mehr aus. |
| Zurück | Immer genau eine Seite zurück (Taste, Wischen, Browser-Zurück). |

## Mehr: vier feste Bereiche
Die Reihenfolge steht nur in `MEHR_BEREICHE` (app.js). **Neue Funktion = eine Zeile im passenden Bereich.** Nichts wird nach Nutzung sortiert, es gibt keinen Verschieben-Modus. Unbekannte neue Kacheln landen unter „Weiteres“ ganz unten, ebenfalls fest.

1. **Geld:** Fixkosten, Einnahmen, Sparziele, Schulden, Statistik, Ausblick, Import, Kategorien, Regeln
2. **Alltag:** Kochen
3. **Wissen & Hilfe:** Pilot, Assistent, Feedback / Rückmeldung
4. **Konto & Einstellungen:** Profil, Konto, Tarif, Sync & Bank, Verbindungen, Daten, Einstellungen

**Nicht mehr im Menü (seit v0.44.0, Tom 26.12.2026):** Baukasten, Fokus, Gewohnheiten und Unterwegs. Sie stehen in `AUS_MENUE` (app.js). Seiten und Einträge bleiben, erreichbar über Mehr → Daten → „Nicht mehr im Menü“. Zurück ins Menü: Eintrag aus `AUS_MENUE` nehmen, wieder in `MEHR_BEREICHE`, die Kachelliste in `viewMore` und `KACHEL_IDS` eintragen.

**Groß oder klein (seit v0.37.0, siehe AUFGERAEUMT.md):** Jede Kachel steht entweder groß oder klein bei „Auch hier“ – immer im eigenen Bereich, in derselben festen Reihenfolge. Ab Werk klein ist die feste Liste `MK_KLEIN` (app.js), damit jeder Bereich nur eine volle Reihe großer Kacheln zeigt. Mit „Anpassen“ (👁️) macht jede Person eine Kachel groß oder klein; die Plätze der anderen ändern sich dadurch nicht.

## Heute: feste Reihenfolge
Die Reihenfolge steht nur in `HOME_ORDER` (app.js): Tagesbudget, Mein Tag, Wetter, Abfahrten, Nächste 7 Tage, Zu erledigen, Kaufcheck, Trennlinie „Mehr anzeigen“, Wochenblick, Einnahme, Tiefster Stand, Fixkosten, Töpfe, Sparziele. Anpassen = Größe ändern oder ausblenden, **nicht verschieben**. Eine neu eingeblendete Kachel kommt an ihren festen Platz zurück.

## Regeln für neue Funktionen
1. Neue Seite unter Mehr: eine Zeile in `MEHR_BEREICHE`, Namen wie die Kachel benennen (Kachelname = Seitenname = Kopf).
2. Neue Heute-Kachel: eine Zeile in `HB` und in `HOME_ORDER`.
3. Keine neuen Plätze in der Leiste unten. Der Kern bleibt bei fünf.
4. Kachelname = Seitenname (Kochen, Einstellungen usw. heißen überall gleich).
5. Nichts nach Nutzung sortieren oder automatisch ein- und ausblenden. Einzige Ausnahme: der einmalige Umstieg auf v0.37.0. Dabei bleiben Schulden und Gewohnheiten groß, wenn schon Einträge da sind, und ein Hinweis bietet „Alles wie vorher“ an. Danach ändert sich nichts mehr von allein.
