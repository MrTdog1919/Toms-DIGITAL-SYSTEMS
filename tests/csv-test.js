// CSV-Export der Umsätze (Dev-Patch 60): node tests/csv-test.js http://localhost:8000/dev/ centpilot.dev.v1
const { chromium, devices } = require('playwright');
const fs = require('fs');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
    s.tx = [
      { id: 'csv-a', date: '2026-12-03', amount: 2000, payee: 'Gehalt', purpose: 'Lohn', bankId: null },
      { id: 'csv-b', date: '2026-12-01', amount: -12.99, payee: 'Netflix; Test', purpose: 'Abo "Dezember"', bankId: null }
    ];
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await p.reload(); await p.waitForTimeout(400);
  await p.evaluate(() => { location.hash = '#mehr/daten'; }); await p.waitForTimeout(400);
  ok((await p.$$('[data-act=csvExport]')).length === 1, 'CSV-Knopf vorhanden');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('[data-act=csvExport]')]);
  ok(!!dl && /\.csv$/.test(dl.suggestedFilename()), 'Download startet (.csv)');
  if (dl) {
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    ok(txt.charCodeAt(0) === 0xFEFF, 'BOM für Excel-Umlaute');
    ok(txt.includes('Datum;Betrag;Empfänger;Verwendungszweck;Kategorie'), 'Kopfzeile');
    ok(txt.includes('01.12.2026;-12,99;"Netflix; Test"'), 'Betrag mit Komma, Semikolon im Namen geschützt');
    ok(txt.includes('"Abo ""Dezember"""'), 'Anführungszeichen verdoppelt');
  }
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nCSV-Export ok');
  process.exit(fails ? 1 : 0);
})();
