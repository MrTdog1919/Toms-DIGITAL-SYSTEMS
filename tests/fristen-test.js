// Fristen-Zeitleiste (Dev-Patch 99zb): node tests/fristen-test.js http://localhost:8000/dev/ centpilot.dev.v1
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
    const now = new Date().toISOString().slice(0, 10), mk = (n, id, end, notice, sparte) => ({ id, name: n, type: 'Fixkosten', cat: 'Versicherung', sparte, amount: 30, interval: 1, first: '2026-01-01', endDate: end, notice, active: true });
    s.recurring = [mk('Frist Bald', 'f1', MP.addDays(now, 40), 1, 'Haftpflicht'), mk('Frist Spaeter', 'f2', MP.addDays(now, 300), 1, 'Hausrat'), mk('Frist Verpasst', 'f3', MP.addDays(now, 10), 2, 'Kfz'), mk('Zu Weit', 'f4', MP.addDays(now, 900), 1, 'Reise')];
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.einricht', JSON.stringify({ fertig: true }));
  }, KEY);
  await p.goto(url + '#vertraege'); await p.reload(); await p.waitForTimeout(700);
  const t = await p.innerText('#view');
  ok(/Fristen im Blick/.test(t), 'Abschnitt „Fristen im Blick“ steht auf der Seite');
  ok(await p.$$eval('.zl .zl-i .t', e => e.map(x => x.textContent)).then(l => l.length === 3), 'genau 3 Fristen: bald, später, verpasst');
  ok(!/Zu Weit/.test((await p.$$eval('.zl .zl-i', e => e.map(x => x.innerText).join('|')))), 'Frist in über 12 Monaten fehlt');
  const order = await p.$$eval('.zl .zl-i .t', e => e.map(x => x.textContent));
  ok(order.join() === 'Frist Verpasst,Frist Bald,Frist Spaeter', 'nach Fristdatum sortiert ' + order.join(','));
  ok((await p.$$('.zl h3')).length >= 2, 'Monatsüberschriften');
  ok(await p.$$eval('.zl-i', e => e.every(x => x.getBoundingClientRect().height >= 44)), 'Tippflächen ≥ 44 px');
  await p.click('.zl-i'); await p.waitForTimeout(400);
  ok(await p.isVisible('#entForm'), 'Antippen öffnet den Vertrag zum Bearbeiten');
  ok(errs.length === 0, 'keine Skriptfehler ' + errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
