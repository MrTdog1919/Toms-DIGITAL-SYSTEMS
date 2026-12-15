// Business Health Check: erfindet keine Zahlen. Aufruf: node tests/health-check-test.js
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const { sammeln, bericht } = await import('../tools/health-check.mjs');
  const h = sammeln({ noGithub: true, datum: new Date('2026-12-15T10:00:00Z') });
  ok(h.datum === '2026-12-15', 'Datum');
  ok(['umsatzEur', 'zahlende', 'aktiveFremdnutzer', 'feedbacksProWoche'].every(k => h[k] === 'keine Daten'), 'Betriebsdaten ohne Quelle sind „keine Daten“, nie eine Zahl');
  ok(/^\d+\.\d+\.\d+$/.test(h.version), 'Version aus app.js gelesen: ' + h.version);
  ok(h.testDateien >= 20 && h.devPatches >= 1, 'Testdateien und Dev-Patches gezählt');
  ok(h.kontoAus === true && h.feedbackAus === true, 'Konto + Feedback-Senden stehen auf „aus“ (Standard)');
  ok(h.offenePRs === 'nicht geprüft', 'Ohne GitHub-Abfrage: „nicht geprüft“, nichts erfunden');
  const t = bericht(h);
  ok(/Umsatz \| keine Daten/.test(t) && /Nächster Schritt \(genau einer\)/.test(t), 'Bericht: Umsatz ehrlich leer, genau ein nächster Schritt');
  ok((t.match(/## Nächster Schritt/g) || []).length === 1 && !/€\s*\d|\d\s*€/.test(t.replace(/ Euro/g, '')), 'Keine erfundenen Euro-Beträge');
  console.log(fails ? '\n' + fails + ' FEHLER' : '\nAlle Prüfungen bestanden.');
  process.exit(fails ? 1 : 0);
})();
