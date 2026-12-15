// Rechnungs-Zeitleiste in Ausblick (Dev-Patch 99zc): node tests/zeitleiste-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Nur fiktive Beispieldaten, Bank/Sync abgeklemmt.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/', KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.einricht', JSON.stringify({ fertig: true }));
  }, KEY);
  await p.goto(url + '#ausblick'); await p.reload(); await p.waitForTimeout(700);
  const t = await p.innerText('#view');
  ok(/Zeitleiste der nächsten 30 Tage/.test(t), 'Überschrift der Zeitleiste');
  const n = await p.$$eval('.zl .zl-i', e => e.length);
  const namen = await p.evaluate(() => MP.compute(JSON.parse(localStorage.getItem('centpilot.dev.v1'))).forecast.list.map(x => x.name));
  ok(n > 0 && namen.every(x => t.includes(x)), `jede geplante Zahlung steht in der Zeitleiste (${n} Zeilen, ${namen.length} Namen geprüft)`);
  ok(await p.$$eval('.zl-d b', e => e.every(x => /^\d{1,2}$/.test(x.textContent))), 'Tagesziffer je Zeile');
  ok(/Stand danach ca\./.test(t), 'Kontostand danach steht dabei');
  ok(await p.$$eval('button.zl-i', e => e.length > 0 && e.every(x => x.getBoundingClientRect().height >= 44)), 'antippbare Zeilen ≥ 44 px');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung');
  await p.click('button.zl-i'); await p.waitForTimeout(400);
  ok(await p.isVisible('#entForm'), 'Antippen öffnet den Eintrag zum Bearbeiten');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // Fall: überfällige Zahlung + Kontostand unter Puffer
  await p.evaluate(k => {
    const s = JSON.parse(localStorage.getItem(k)), now = new Date().toISOString().slice(0, 10);
    s.recurring.push({ id: 'zl1', name: 'Zeitleisten Test Rechnung', type: 'Fixkosten', cat: 'Sonstiges', amount: 99999, interval: 1, first: MP.addDays(now, 3), active: true });
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await p.reload(); await p.waitForTimeout(700);
  const t2 = await p.innerText('#view');
  ok(/Zeitleisten Test Rechnung/.test(t2), 'neue Zahlung erscheint');
  ok(await p.$$eval('.zl-i.zl-bad, .zl-i.zl-warn', e => e.length > 0), 'Zeilen nach dem Einbruch sind farblich markiert');
  ok(/\(Minus\)|unter Puffer/.test(t2), 'Hinweis „Minus“ oder „unter Puffer“');
  ok(errs.length === 0, 'keine Skriptfehler ' + errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
