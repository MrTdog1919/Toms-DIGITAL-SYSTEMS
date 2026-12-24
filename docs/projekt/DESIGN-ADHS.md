# Design für ADHS (ab v0.36.0, 24.12.2026)

Auftrag von Tom: „Überarbeite das komplette Design nochmals und mache es optisch und strategisch perfekt für ADHS.“
Grundlage sind öffentliche Leitlinien, keine eigene Studie. Mit echten Menschen mit ADHS getestet ist es noch nicht.

## Quellen
- W3C COGA, „Making Content Usable for People with Cognitive and Learning Disabilities“, Design Guide: https://www.w3.org/TR/coga-usable/design_guide.html (Hinweis, kein Standard)
- WCAG 2.2: 2.2.2 Pausieren, Stoppen, Ausblenden; 2.4.7 Fokus sichtbar; 2.5.8 Zielgröße (https://www.w3.org/TR/WCAG22/)
- Praxisartikel (keine Studien): University of St Andrews, „Designing for users with ADHD“ (https://digitalcommunications.wp.st-andrews.ac.uk/2025/02/12/designing-for-users-with-adhd/)

## Fünf Regeln für alles Neue
| Regel | Leitlinie | Umsetzung in CentPilot |
|---|---|---|
| 1. Das Wichtigste zuerst | COGA 4.3.1, 4.3.4 | „Heute“: Geldzahl direkt unter dem Datum, dann „Mein Tag“, Einstiegs- und Hinweiskarten erst danach |
| 2. Eine Sache zur Zeit | COGA 4.6.2, 4.6.3 | „Zu erledigen“ zeigt nur die wichtigste Aufgabe, der Rest hinter „Alle … anzeigen“. Ruhig-Modus bleibt |
| 3. Nichts bewegt sich von allein | COGA 4.6.1, 4.9.1, WCAG 2.2.2 | Kacheln unter „Mehr“ schweben nicht mehr, Einblenden kurz. Bewegung nur, wenn man selbst etwas auslöst (Zuhören, Antworten) |
| 4. Nichts Wichtiges abschneiden | COGA 4.7.5 (nichts merken müssen) | Zweitzeilen in Listen bis zu zwei Zeilen statt „…“. Hinweise stehen je nach Länge 3–6 s, mit Rückgängig 10 s |
| 5. Gleiche Muster, klarer Fokus | COGA 4.2.3, 4.2.5, WCAG 2.4.7 | Fokus-Rahmen 3 px in Akzentfarbe, ein Hauptknopf (48 px) pro Bereich, alles andere grau, Gruß und Ruhig-Knopf in einer Zeile, Datum in einer Zeile |

Was schon vorher passte und bleibt: Ampel mit Wort („Alles gut“), beruhigender Satz unter der Geldzahl, Rückgängig überall, feste Plätze (Kernstamm), Ruhig-Modus, „Wieder da“ ohne Nachholen, Bewegung reduzieren und große Schrift in den Einstellungen.

## Offen
- Mit 3 bis 5 Menschen mit ADHS ausprobieren (Leitlinien empfehlen das ausdrücklich).
- Erledigt in v0.37.0 (Tom: „App ist zu überladen … kümmere dich ausführlich“): „Mehr“ zeigt je Bereich höchstens 4 große Kacheln, der Rest steht klein bei „Auch hier“, feste Plätze bleiben. Siehe AUFGERAEUMT.md.
