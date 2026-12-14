// Konten-Übersicht (Dev-Patch 99w): node tests/konten-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Server-Antwort wird nachgestellt (fiktive Konten), es gibt keinen Zugriff auf eine echte Bank.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => {
    const u = r.request().url();
    if (u.includes('/mp-balances')) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, accounts: [{ bank: 'Musterbank', name: 'Girokonto', amount: 1234.5, currency: 'EUR', type: 'CLBD', asOf: new Date().toISOString(), cached: false }, { bank: 'Musterbank', name: 'Tagesgeld', amount: 800, currency: 'EUR', type: 'CLBD', asOf: new Date().toISOString(), cached: true }], errors: [] }) });
    return r.abort();
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  const seed = sync => p.evaluate(([k, sync]) => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); if (sync) s.sync = { token: 'test-passwort' }; localStorage.removeItem(k + '.salden'); localStorage.setItem(k, JSON.stringify(s)); }, [KEY, sync]);
  await seed(false);
  await p.goto(url + '#konten'); await p.reload(); await p.waitForTimeout(600);
  ok(/Noch keine Bank verbunden/.test(await p.innerText('#view')) && await p.isVisible('#view a[href="#mehr/bank"]'), 'Ohne Sync: Leerzustand mit Knopf „Bank verbinden“');
  await seed(true);
  await p.goto(url + '#konten'); await p.reload(); await p.waitForTimeout(1200);
  const t = await p.innerText('#view');
  ok(/Girokonto/.test(t) && /Tagesgeld/.test(t) && /Musterbank/.test(t), 'Konten mit Namen und Bank sichtbar');
  ok(/2\.03[45]/.test(t), 'Gesamtsumme (rund 2.035 €) gerechnet');
  ok(/Stand/.test(t) && await p.isVisible('[data-act=saldenHolen]'), 'Stand und Knopf „Aktualisieren“');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung');
  ok(await p.evaluate(k => !!localStorage.getItem(k + '.salden'), KEY), 'Salden liegen nur auf diesem Gerät');
  await p.goto(url + '#heute'); await p.waitForTimeout(500);
  ok(await p.isVisible('a.hero-konto[href="#konten"]') || !(await p.$('a.hero-konto')), 'Heute: Kontostand verlinkt auf Konten (sofern Umsätze da sind)');
  ok(errs.length === 0, 'keine Skriptfehler ' + errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
