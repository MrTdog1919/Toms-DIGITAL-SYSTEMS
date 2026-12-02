// Wartungsseite (Playwright): node tests/wartung-test.js http://localhost:8000/dev/ [localStorage-Key]
// 1) Schalter wartung.json {"aktiv":true} zeigt die Wartungs-Meldung. 2) Seite nicht erreichbar → Service Worker zeigt wartung.html.
// 3) Bank-/Sync-Server down → verständlicher Hinweis statt „Serverfehler“.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  // 1) Schalter
  let ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/wartung.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ aktiv: true, text: 'Testwartung bis 9 Uhr.' }) }));
  let p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(800);
  let t = await p.innerText('body');
  ok(t.includes('Wir haben derzeit Wartungsarbeiten') && t.includes('Testwartung bis 9 Uhr.'), 'Schalter an: Wartungs-Meldung mit eigenem Text');
  await ctx.close();

  // 2) Service Worker: Seite fällt aus, Startseite nie gespeichert → wartung.html
  // Eigener kleiner Server (Port 8010) mit den Dateien aus diesem Repo, der dann wirklich abgeschaltet wird.
  const { spawn } = require('child_process'); const path = require('path');
  const srv = spawn('python3', ['-m', 'http.server', '8010', '--directory', path.join(__dirname, '..')], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const local = 'http://localhost:8010' + (new URL(url).pathname.endsWith('/dev/') ? '/dev/' : '/');
  ctx = await b.newContext({ ...devices['iPhone 13'] });
  p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(local); await p.evaluate(() => navigator.serviceWorker.register('sw.js')); await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => { });
  await p.reload(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.match('wartung.html'))))).then(a => a.some(Boolean))), 'Wartungsseite liegt im Offline-Speicher');
  await p.evaluate(() => caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys().then(rs => Promise.all(rs.filter(x => !x.url.includes('wartung')).map(x => c.delete(x)))))))));
  srv.kill(); await new Promise(r => setTimeout(r, 500)); // Seite ist jetzt wirklich nicht erreichbar
  await p.goto(local + '?neu=1').catch(() => { }); await p.waitForTimeout(800);
  t = await p.innerText('body').catch(() => '');
  ok(t.includes('Wir haben derzeit Wartungsarbeiten') && t.includes('bald wieder online'), 'Seite down: Wartungsseite statt Fehlerseite');
  await ctx.close();

  // 3) Sync-Server down
  ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.fulfill({ status: 503, body: 'Service Unavailable', headers: { 'access-control-allow-origin': '*' } }));
  p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.settings.viewChosen = true; s.sync = { token: 'x' }; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#mehr/bank'); await p.reload(); await p.waitForTimeout(1500);
  const btn = await p.$('[data-act=syncNow]');
  if (btn) { await btn.click(); await p.waitForTimeout(800); }
  t = (await p.innerText('#toast').catch(() => '')) + ' ' + (await p.innerText('#view'));
  ok(t.includes('Wartungsarbeiten am Server'), 'Server down: Hinweis „Wartungsarbeiten am Server“');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Wartung ok');
  process.exit(fails ? 1 : 0);
})();
