// Dev-Patch 99j: „Zu erledigen“ nach rechts wegwischen → Gelesen oder auf anderen Tag verschieben.
// node tests/wegwischen-test.js http://localhost:8000/dev/ centpilot.dev.v1  (nur Beispieldaten, alles Externe blockiert)
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*', r => /^https?:\/\/(localhost|127\.0\.0\.1|mrtdog1919\.github\.io)/.test(r.request().url()) ? r.continue() : r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; s.wishlist = [{ id: 'w1', what: 'Kopfhörer Test', price: 79, ts: Date.now() - 2 * 864e5 }, { id: 'w2', what: 'Lampe Test', price: 25, ts: Date.now() - 2 * 864e5 }, { id: 'w3', what: 'Buch Test', price: 12, ts: Date.now() }]; localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(700);
  const rows = () => p.$$eval('[data-hb=todo] .swr .t', a => a.map(n => n.textContent));
  const r0 = await rows();
  ok(r0.length >= 2, `Zu erledigen hat ${r0.length} Einträge (Beispieldaten)`);
  // Wischen per Zeiger (wie Finger): nach rechts
  const wisch = async (i, weit) => {
    const el = (await p.$$('[data-hb=todo] .swr'))[i]; await el.scrollIntoViewIfNeeded();
    const bx = await el.boundingBox(), y = bx.y + bx.height / 2;
    await p.mouse.move(bx.x + 60, y); await p.mouse.down();
    for (let k = 1; k <= 8; k++) await p.mouse.move(bx.x + 60 + weit * k / 8, y + k);
    await p.mouse.up(); await p.waitForTimeout(300);
  };
  const vorher = await p.evaluate(() => location.hash || '#heute');
  await wisch(0, 40);
  ok(await p.$eval('#sheet', n => n.hidden) && (await p.evaluate(() => location.hash || '#heute')) === vorher, 'Kurzes Wischen: nichts passiert, Link wird nicht geöffnet');
  await wisch(0, 150);
  ok(!(await p.$eval('#sheet', n => n.hidden)), 'Weit nach rechts: Auswahl öffnet sich');
  ok((await p.evaluate(() => location.hash || '#heute')) === vorher, 'Wischen öffnet nicht den Link dahinter');
  const txt = await p.innerText('#sheet');
  ok(/Gelesen/.test(txt) && /Morgen/.test(txt) && /In einer Woche/.test(txt) && await p.isVisible('#todoDatum'), 'Auswahl: Gelesen, Morgen, Übermorgen, In einer Woche, eigenes Datum');
  await p.click('#sheet [data-t=gelesen]'); await p.waitForTimeout(300);
  const r1 = await rows();
  ok(!r1.includes(r0[0]) && r1.length === r0.length - 1, '„Gelesen“ blendet den Eintrag aus');
  ok(/1 ausgeblendet/.test(await p.innerText('[data-hb=todo]')), 'Hinweis „1 ausgeblendet · alle zurückholen“');
  ok(await p.isVisible('#toast .undo'), 'Rückgängig möglich');
  await p.click('#toast .undo'); await p.waitForTimeout(300);
  ok((await rows()).includes(r0[0]), 'Rückgängig holt ihn zurück');
  // Verschieben auf morgen
  await wisch(0, 150);
  await p.click('#sheet [data-t]:not([data-t=gelesen]):not([data-t=datum])'); await p.waitForTimeout(300);
  ok(!(await rows()).includes(r0[0]), 'Verschieben auf morgen: heute weg');
  const st = await p.evaluate(k => JSON.parse(localStorage.getItem(k + '.todoAus')), KEY);
  const morgen = await p.evaluate(k => MP.addDays(MP.compute(JSON.parse(localStorage.getItem(k))).now, 1), KEY);
  ok(Object.values(st).some(v => v.bis === morgen), 'Gemerkt bis morgen (nur auf diesem Gerät)');
  ok(!(await p.evaluate(k => localStorage.getItem(k), KEY)).includes('todoAus'), 'Nicht in den synchronisierten Finanzdaten');
  // Morgen ist er wieder da
  // Ein Tag vergeht: gemerktes Datum auf heute setzen (die App setzt ein Testdatum beim Start zurück)
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k + '.todoAus')); const heute = MP.compute(JSON.parse(localStorage.getItem(k))).now; for (const x of Object.values(o)) x.bis = heute; localStorage.setItem(k + '.todoAus', JSON.stringify(o)); }, KEY);
  await p.reload(); await p.waitForTimeout(700);
  ok(!/ausgeblendet oder verschoben/.test(await p.innerText('[data-hb=todo]')), 'Am verschobenen Tag ist der Eintrag wieder da (nichts mehr ausgeblendet)');
  // Eigenes Datum + alle zurückholen (ab v0.36.0 steht nur die wichtigste Aufgabe offen da, der Rest unter „Alle … anzeigen“)
  await p.evaluate(() => { const d = document.querySelector('[data-hb=todo] details.todo-more'); if (d) d.open = true; });
  await wisch(1, 150);
  await p.fill('#todoDatum', await p.evaluate(k => MP.addDays(MP.compute(JSON.parse(localStorage.getItem(k))).now, 5), KEY)); await p.click('#sheet [data-t=datum]'); await p.waitForTimeout(300);
  ok(/ausgeblendet oder verschoben/.test(await p.innerText('[data-hb=todo]')), 'Eigenes Datum gewählt');
  await p.click('[data-act=todoZurueck]'); await p.waitForTimeout(300);
  ok((await rows()).length === r0.length, '„Alle zurückholen“ zeigt wieder alles');
  // Antippen öffnet weiterhin den Link
  const a0 = await p.$('[data-hb=todo] .swr .li[href^="#"]:not([href="#heute"])');
  if (a0) { const h = await a0.getAttribute('href'); await a0.click(); await p.waitForTimeout(300); ok(p.url().includes(h.split('/')[0]), 'Normales Antippen öffnet den Eintrag wie bisher'); }
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Wegwischen ok');
})();
