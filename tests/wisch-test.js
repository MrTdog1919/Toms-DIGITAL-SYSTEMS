// Dev v0.18 (Playwright): node tests/wisch-test.js http://localhost:8000/dev/ [localStorage-Key]
// Wisch-Karten im Ruhig-Modus, Tabs wischen, Nach-unten-ziehen, Händler-Bericht, „neu von der Bank“. Supabase wird blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const swipe = (p, x1, y1, x2, y2) => p.evaluate(([x1, y1, x2, y2]) => {
  const el = document.elementFromPoint(x1, y1) || document.body;
  const mk = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
  el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(x1, y1)], changedTouches: [mk(x1, y1)] }));
  for (let i = 1; i <= 5; i++) { const x = x1 + (x2 - x1) * i / 5, y = y1 + (y2 - y1) * i / 5; el.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [mk(x, y)], changedTouches: [mk(x, y)] })); }
  el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(x2, y2)] }));
}, [x1, y1, x2, y2]);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.viewChosen = true; s.settings.calm = true;
    s.tx.push({ id: 'b_alt1', bankId: 'alt1', date: s.tx[0].date, amount: -9.99, payee: 'Bäckerei Alt', purpose: '', ownCat: '', ownRef: '', note: '' });
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.gesehen', 'null');
  }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);

  // Ruhig-Modus als Karten
  ok((await p.$$('#calmDeck > section.calm')).length === 4, 'Ruhig-Modus: 4 Karten zum Wischen');
  ok((await p.$$('.dots i')).length === 4 && (await p.$$('.dots i.on')).length === 1, 'Punkte zeigen die aktuelle Karte');
  const t = await p.innerText('#calmDeck');
  ok(/bis Monatsende|fehlen/.test(t) && /Diese Woche/.test(t) && /Neu von der Bank/.test(t) && /Meiste Ausgaben|Noch keine Ausgaben/.test(t), 'Karten: Rest, Woche, Neu, Händler');
  ok(/Nichts Neues/.test(t), 'Erster Start: Bisheriges gilt als gesehen');
  await p.evaluate(() => { const d = document.getElementById('calmDeck'); d.scrollLeft = d.clientWidth; }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => [...document.querySelectorAll('.dots i')].findIndex(d => d.classList.contains('on')) === 1), 'Wischen zur 2. Karte bewegt die Punkte');
  ok(await p.evaluate(() => [...document.querySelectorAll('#calmDeck section')].every(s => s.getBoundingClientRect().width > 300)), 'Jede Karte füllt die Breite');

  // Neu von der Bank
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.tx.push({ id: 'b_neu1', bankId: 'neu1', date: s.tx[0].date, amount: -4.5, payee: 'Kiosk Neu', purpose: '', ownCat: '', ownRef: '', note: '' }); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(600);
  ok(/1\s*neuer Umsatz/.test(await p.innerText('#calmDeck')), 'Karte zeigt 1 neuen Umsatz');
  await p.evaluate(() => { location.hash = '#umsaetze/neu'; }); await p.waitForTimeout(400);
  ok(await p.isVisible('.newbar'), 'Umsätze: Leiste „neu von der Bank“');
  ok((await p.$$('#txRows .li.tx')).length === 1 && (await p.innerText('#txRows')).includes('Kiosk Neu'), 'Filter „neu“ zeigt nur den neuen Umsatz');
  ok((await p.$$('#txRows .chip.new')).length === 1, 'Neuer Umsatz trägt „neu“');
  await p.click('[data-act=seenAll]'); await p.waitForTimeout(300);
  ok(!(await p.isVisible('.newbar')), '„Alle gesehen“ entfernt die Markierung');

  // Händler-Bericht
  await p.evaluate(() => { location.hash = '#umsaetze'; }); await p.waitForTimeout(300);
  for (let i = 0; i < 3 && !(await p.$('#payBox')); i++) { await p.click('[data-act=mPrev]'); await p.waitForTimeout(250); } // Beispieldaten liegen evtl. im Vormonat
  ok(await p.isVisible('#payBox'), 'Händler-Bericht vorhanden');
  await p.click('#payBox > summary'); await p.waitForTimeout(200);
  const rows = await p.$$('#payBox [data-act=payPick]');
  ok(rows.length >= 2, 'Händler-Bericht listet Händler (' + rows.length + ')');
  ok(/Vormonat|neu diesen Monat/.test(await p.innerText('#payBox')), 'Vergleich mit dem Vormonat');
  await rows[0].click(); await p.waitForTimeout(300);
  const shown = await p.$$eval('#txRows .li.tx .t', a => a.map(x => x.textContent));
  ok(shown.length >= 1 && (await p.innerText('#view')).includes('Filter aufheben'), 'Antippen filtert auf einen Händler (' + shown.length + ' Umsätze)');
  await p.click('[data-act=payPick][data-arg=""]'); await p.waitForTimeout(200);

  // Tabs wischen
  await p.evaluate(() => { location.hash = '#heute'; window.scrollTo(0, 0); }); await p.waitForTimeout(300);
  await swipe(p, 330, 500, 120, 505); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash === '#heute'), 'Nach links wischen: kein Tab-Wechsel (Mitte-Wischen bleibt ohne Wirkung, siehe nav-test)');
  await p.evaluate(() => window.scrollTo(0, 0));
  await swipe(p, 120, 300, 340, 305); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash === '#heute'), 'Nach rechts wischen: Umsätze → Heute');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
  const deckBox = await p.$eval('#calmDeck', d => { const r = d.getBoundingClientRect(); return [r.left + r.width * 0.8, r.top + r.height / 2]; });
  await swipe(p, deckBox[0], deckBox[1], deckBox[0] - 220, deckBox[1] + 2); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash === '#heute' || location.hash === ''), 'Wischen auf den Karten wechselt nicht den Tab');

  // Nach unten ziehen
  await p.evaluate(() => window.scrollTo(0, 0));
  await swipe(p, 200, 200, 202, 360); await p.waitForTimeout(300);
  ok(/Sync-Passwort|Aktualisiere/.test(await p.innerText('#toast').catch(() => '')), 'Nach unten ziehen startet Aktualisieren');

  ok(!errs.length, 'keine Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  process.exit(fails ? 1 : 0);
})();
