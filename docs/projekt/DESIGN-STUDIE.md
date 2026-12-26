# Design-Studie: Welches Design passt zu CentPilot? (26.12.2026, v0.39.0)

Auftrag (Tom, 25.12.2026): „mache das Design modern und führe eine Studie durch zu passenden Designs“.

## Ergebnis
**Empfehlung: „Klarer Kurs“.** Oben eine dunkle Fläche „Wo stehe ich?“ mit Kontostand und Tagesbudget, darunter hell „Was kann ich tun?“. Zahlen in der Cockpit-Schrift B612, der Papierflieger aus dem Logo zeigt, wo der Monat steht. Umgesetzt in v0.39.0.

„Bento“ und „Glas“ sehen moderner aus als das bisherige Design, machen Texte aber schlechter lesbar und bringen mehr Farbe auf den Bildschirm. Genau das lenkt Erwachsene mit ADHS laut Forschung stärker ab.

## Vier Richtungen im Vergleich
Gemessen an der echten App mit Beispieldaten: 5 Seiten (Heute, Umsätze, Mehr, Fixkosten, Einstellungen), hell und dunkel, erster Bildschirm auf dem iPhone 13.

| Richtung | Texte mit zu wenig Kontrast | Bunte Fläche | Farbtöne je Bildschirm | Kanten (Unruhe) |
|---|---|---|---|---|
| A Ruhige Karten (bis v0.38) | 0 von 216 | 2,5 % | 1,6 | 9,8 % |
| **B Klarer Kurs** | **0 von 208** | **1,8 %** | **1,0** | **9,6 %** |
| B in Salbei | 0 von 208 | 1,3 % | 1,0 | 9,9 % |
| C Bento, bunte Kacheln | 24 von 216 | 8,6 % | 1,6 | 10,3 % |
| D Glas, durchsichtig | 95 von 219 | 55,5 % | 5,5 | 12,1 % |

- Zu wenig Kontrast heißt: unter 4,5:1, bei großer Schrift unter 3:1 (WCAG 2.2, Stufe AA).
- **B ist nicht viel ruhiger als A.** A war seit v0.37 schon aufgeräumt. Der Gewinn von B liegt in der klaren Reihenfolge, der einheitlichen Schrift und den einheitlichen Symbolen.
- C und D sind schnelle Skizzen. Mit mehr Arbeit ließe sich ihr Kontrast verbessern, die viele Farbe bleibt.

## Was die Forschung sagt
1. **Bunte Nebensachen lenken bei ADHS stärker ab.** Erwachsene mit ADHS ließen sich in einem Versuch von unwichtigen, farbigen Bildern stärker stören als andere ([Forster & Lavie](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3906797/)). Daraus folgt: wenig Farbe, Farbe nur für Wichtiges.
2. **Volle Anzeigen fallen bei ADHS schwerer.** Auf leeren Anzeigen sahen Erwachsene mit ADHS gleich gut wie andere, auf vollen schlechter ([Stevens u. a. 2012](https://doi.org/10.1017/S1355617712000033), gefunden über PubMed). Daraus folgt: eine Hauptzahl, Abstand statt Rahmen.
3. **Vertrauter Aufbau, wenige Hauptwege, viel Weißraum.** Das empfiehlt das W3C für Menschen mit kognitiven Einschränkungen ([COGA](https://www.w3.org/TR/coga-usable/)). Daraus folgt: alle Plätze bleiben, wo sie sind.
4. **Zu flach ist auch schlecht.** Bei schwach erkennbaren Knöpfen brauchten Testpersonen 22 % mehr Zeit ([Nielsen Norman Group, 71 Personen](https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/)). Daraus folgt: Knöpfe bleiben gefüllt.
5. **Glas-Optik:** Fachleute kritisieren an Apples „Liquid Glass“, dass Texte auf durchsichtigen Flächen schlecht lesbar sind ([Nielsen Norman Group](https://www.nngroup.com/articles/liquid-glass/), Einschätzung, keine Messung).
6. **Hell oder dunkel:** Hell ist für die meisten besser lesbar, die Wahl soll aber möglich sein ([Nielsen Norman Group](https://www.nngroup.com/articles/dark-mode/)). Daraus folgt: beide Fassungen bleiben.

## Was sich ändert
- **Heute und Konten:** dunkle Fläche oben, der Rest hell. Balken = ausgegeben, Flieger = heute im Monat. Liegt der Flieger vor dem Balken, bist du im Plan.
- **Schrift:** Titel und große Zahlen in B612. Airbus hat sie für Cockpit-Anzeigen entwickeln lassen, die Lizenz (SIL OFL 1.1) erlaubt den Verkauf der App. Unabhängige Tests zur Lesbarkeit habe ich nicht gefunden.
- **Symbole:** Emojis in Knöpfen und Überschriften sind jetzt einheitliche Linien-Symbole. Deine eigenen Texte und die der KI bleiben unverändert.
- **Flächen:** keine Rahmen, keine Schatten, feste Eckengrößen (28 Fläche, 20 Karte, 14 Knopf).
- **Farbwahl Salbei** aus der Studie vom 25.12. (`DESIGN_STUDIE_SALBEI.md`) gibt es in der ganzen App, auch in Planen.
- **Gleich geblieben:** Plätze, Funktionen, Bild-Kacheln unter Mehr, Titelbild, Ruhig-Modus, Kontrast, Schriftgrößen.

## Farbe: Blau oder Salbei
Beide Farben bestehen die Kontrastprüfung. Für Blau spricht: Es passt zum Logo, und Grün bedeutet in der App schon „Alles gut“. Dafür, dass eine der beiden Farben bei ADHS besser wirkt, habe ich keinen Beleg gefunden.

## Grenzen
- Kein Test mit echten Menschen. Die Zahlen messen Bilder, nicht Verhalten.
- Eine Studie, die aufgeräumte Apps direkt mit ADHS-Erwachsenen vergleicht, habe ich nicht gefunden. Punkt 1 und 2 stammen aus Laborversuchen.
- „Kanten“ ist ein einfaches Maß für Unruhe, angelehnt an [Rosenholtz, Li & Nakano 2007](https://doi.org/10.1167/7.2.17).
