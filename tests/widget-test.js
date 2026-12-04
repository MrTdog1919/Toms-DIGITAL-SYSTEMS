// App-Widget-Brücke (native/www): node tests/widget-test.js http://localhost:8000/native/www/
// Simuliert die native App (window.Capacitor) und prüft, was ans Widget geht.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/native/www/';
const KEY = 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  await ctx.route('**/wartung.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"aktiv":false}' }));
  await ctx.addInitScript(() => {
    window.__w = [];
    window.Capacitor = { isPluginAvailable: n => n === 'CentPilotWidget', registerPlugin: () => ({ update: o => { window.__w.push(JSON.parse(o.data)); return Promise.resolve(); } }) };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(400);
  ok((await p.evaluate(() => window.__w.length)) === 0, 'Vor der Einrichtung geht nichts ans Widget');
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(600);
  let w = await p.evaluate(() => window.__w);
  const last = w[w.length - 1];
  ok(w.length === 1 && /€/.test(last.value) && ['green', 'yellow', 'red'].includes(last.light) && last.at > 0, 'Widget bekommt Tagesbudget und Ampel: ' + JSON.stringify(last));
  ok(Object.keys(last).sort().join() === 'at,light,status,sub,title,value', 'Nur Anzeige-Texte, keine Umsätze oder Schlüssel');
  await p.evaluate(() => { location.hash = '#umsaetze'; }); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__w.length)) === 1, 'Ohne Änderung kein erneutes Senden');
  await p.evaluate(() => { location.hash = '#mehr/einstellungen'; }); await p.waitForTimeout(400);
  await p.evaluate(() => { const d = document.querySelector('details[data-grp=daten]'); if (d) d.open = true; }); // neue Einstellungsseite: Gruppe aufklappen
  ok(await p.isVisible('input[name=widgetHide]'), 'Einstellung „Widget: Beträge verbergen“ vorhanden');
  await p.check('input[name=widgetHide]');
  if (!(await p.$('[data-set=widgetHide]'))) await p.click('#view form button.btn:not(.sec), #view form [type=submit]').catch(() => { }); // altes Formular: Speichern
  await p.waitForTimeout(400);
  w = await p.evaluate(() => window.__w);
  const hid = w[w.length - 1];
  ok(hid.value === '•••' && !/\d/.test(hid.sub), 'Verborgen: keine Beträge im Widget');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Widget-Brücke ok');
})();
