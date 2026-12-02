// Entwickler-Version (Playwright): node tests/dev-test.js http://localhost:8000/dev/
// Prüft: eigener Speicher, liest Daten per Sync (simuliert), schreibt NIE zurück, Bank verbinden/trennen gesperrt.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const calls = [];
  let remote = null, rver = 7;
  await ctx.route('**/*supabase.co/**', async r => {
    const route = r.request().url().split('/').pop(); calls.push(route);
    const body = route === 'state-get' ? { version: rver, data: remote }
      : route === 'tx' ? { tx: [], since: null }
      : route === 'status' ? { banks: [{ bank: 'Revolut', last_sync: new Date().toISOString() }] }
      : route === 'banks' ? { banks: [{ name: 'Testbank', maxDays: 180 }] }
      : { ok: true, version: 8, url: 'about:blank' };
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(400);
  remote = await p.evaluate(() => { const s = MP.demoState(); s.tx = s.tx.slice(0, 20); return MP.sharedPart(s); });
  // Speicher der Haupt-App (gleiche Adresse) darf nicht angefasst werden
  await p.evaluate(() => {
    localStorage.setItem('moneypilot.v1', '{"marker":"haupt-app"}');
    const s = MP.emptyState(); s.welcome = false; s.betaOk = true; s.settings.viewChosen = true; s.settings.startBalance = 100; s.settings.startDate = MP.localToday();
    s.sync = { token: 'test-token' }; s.cloudVer = 0; localStorage.setItem('centpilot.dev.v1', JSON.stringify(s));
  });
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(1200);
  ok(await p.isVisible('.tag.dev'), 'DEV-Zeichen in der Kopfzeile');
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('centpilot.dev.v1')));
  ok(st && st.tx && st.tx.length >= 20, 'Echte Daten werden gelesen (eigene Kopie in centpilot.dev.v1)');
  // Änderung in der Dev-Version → darf NICHT zurückgeschrieben werden
  await p.click('#addBtn'); await p.waitForTimeout(300);
  await p.fill('input[name=amount]', '3'); await p.fill('input[name=payee]', 'Devtest');
  await p.click('#txForm .acts button.btn:not(.dang)'); await p.waitForTimeout(2500);
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);
  ok(calls.includes('state-get'), 'Liest per Sync-Passwort');
  ok(!calls.includes('state-put'), 'Kein Zurückschreiben (state-put) an deine echten Daten');
  // Bank-Seite: Verbinden/Trennen ausgeblendet, und selbst ein erzwungener Klick wird gesperrt
  await p.evaluate(() => { location.hash = '#mehr/bank'; }); await p.waitForTimeout(500);
  ok(!(await p.isVisible('#bankBox')) && (await p.innerText('#view')).includes('In der Entwickler-Version gesperrt'), 'Bank verbinden ausgeblendet mit Hinweis');
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.act = 'bankGo'; x.dataset.arg = 'Testbank'; x.id = 'fakeGo'; document.querySelector('#view').appendChild(x); });
  await p.click('#fakeGo', { force: true }); await p.waitForTimeout(400);
  ok(!calls.includes('start') && (await p.innerText('#toast')).includes('gesperrt'), 'Bank verbinden technisch gesperrt');
  ok(await p.evaluate(() => localStorage.getItem('moneypilot.v1') === '{"marker":"haupt-app"}'), 'Haupt-App-Speicher unberührt');
  await p.evaluate(() => { location.hash = '#mehr'; }); await p.waitForTimeout(400);
  ok((await p.innerText('#view')).includes('Entwickler-Version'), 'Versionszeile zeigt Entwickler-Version');
  ok(await p.evaluate(() => MP.parseAmount('1.200') === 1200 && MP.parseAmount('1.200,50') === 1200.5 && MP.parseAmount('12.50') === 12.5), 'Betrag „1.200“ = 1.200 € (nicht 1,20 €)');
  // Verschlüsselter Stand (cp1) wird mit dem Sync-Passwort gelesen
  remote = await p.evaluate(() => { const s = MP.sharedPart(MP.demoState()); s.tx = s.tx.slice(0, 7); s.tx[0].payee = 'Verschluesselt-OK'; return MP.seal(s, 'test-token'); }); rver = 20;
  await p.evaluate(() => { location.hash = '#heute'; window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(2500);
  ok(remote.enc === 'cp1' && !JSON.stringify(remote).includes('Verschluesselt-OK'), 'Server sieht nur verschlüsselte Daten');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('centpilot.dev.v1')).tx.some(t => t.payee === 'Verschluesselt-OK')), 'Verschlüsselter Stand wird gelesen und entschlüsselt');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Entwickler-Version ok');
  process.exit(fails ? 1 : 0);
})();
