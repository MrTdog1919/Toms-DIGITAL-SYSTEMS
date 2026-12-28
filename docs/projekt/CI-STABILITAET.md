# CI-Stabilitaet: lokale Vorpruefung

Die Haupt-App bleibt die einzige veroeffentlichte App. Dev/Freund sind interne Test-Fixtures, keine separaten Versionen fuer Nutzer. Alle bestehenden GitHub-Pflichtpruefungen und Freigaben bleiben erhalten.

Vor jedem UI-/KI-Pull-Request: auf dem exakten neuen Commit lokal mit Beispieldaten pruefen. Playwright in derselben Version wie in `.github/workflows/checks.yml` verwenden. Wenn die Abhaengigkeit bereits installiert ist, wiederverwenden.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# In einem zweiten Terminal:
node tools/ci-preflight.mjs http://localhost:8000/
```

Der Preflight prueft Syntax, Whitespace, Finanz-Rechenkern, mobile Schrift/Tasten und KI-Animation/Chat. Er zeigt alle fehlgeschlagenen Gruppen und ersetzt weder den nativen Build noch die vollstaendige CI. Fuer Aenderungen anderer Module zusaetzlich die betroffenen Tests aus `checks.yml` lokal ausfuehren. Auf dem Live-/Nutzerkonto niemals Testdaten erzeugen.

Bei Fehlern den ersten tatsaechlich fehlgeschlagenen Job lesen: die Sammeljobs test/test-dev melden denselben Fehler nochmals. Asynchrone UI-Tests warten auf den fachlichen Zustand und pruefen das aktuelle DOM, statt veraltete Elemente oder feste Pausen zu benutzen. Tests fuer reduzierte Bewegung muessen auch belegen, dass die Animation im Normalmodus wirklich funktioniert. Infrastruktur-Abbrueche nur gezielt einmal wiederholen, reproduzierbare Fehler beheben. Keine Tests entfernen oder Fehlermeldungen unterdruecken.

Erst nach Gruen auf dem exakten PR-Head und vorgesehener Freigabe mergen. Nach Merge auch den Hauptbranch-Run und die echte Live-Version kontrollieren.
