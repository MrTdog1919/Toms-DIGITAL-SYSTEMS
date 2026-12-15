// Navigations-Test (Playwright): node tests/nav-test.js http://localhost:8000/
// Prüft Zurück-Taste, Browser-Zurück (= Wischen in Safari/Chrome, Android-Zurück), Zurückwischen als iPhone-App
// und dass die Umsätze-Filter auf kleinen Handys nicht abgeschnitten sind. Supabase wird blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  for (const dev of ['iPhone SE', 'iPhone 13', 'Pixel 5']) {
    console.log('--- ' + dev);
    const ctx = await b.newContext({ ...devices[dev], serviceWorkers: 'block' });
    await ctx.route('**/*supabase.co/**', r => r.abort());
    await ctx.addInitScript(() => { if (sessionStorage.getItem('sa')) Object.defineProperty(navigator, 'standalone', { get: () => true }); });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
    const hash = () => p.evaluate(() => location.hash || '#heute');
    const back = async () => { await p.goBack(); await p.waitForTimeout(250); };
    const tab = async v => { await p.click(`.tabs a[data-v=${v}]`); await p.waitForTimeout(250); };
    const backBtn = async () => { await p.click('#backBtn'); await p.waitForTimeout(250); };
    const vis = () => p.isVisible('#backBtn');
    await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);

    ok(!(await vis()), 'Startseite: keine Zurück-Taste');
    await tab('umsaetze'); ok(await vis(), 'Umsätze: Zurück-Taste sichtbar');
    ok((await p.innerText('#backBtn')).includes('Heute'), 'Zurück-Taste sagt „Heute“');
    await back(); ok(await hash() === '#heute', 'Heute → Umsätze → Zurück(Geste) = Heute');
    await tab('umsaetze'); await tab('mehr'); await back(); ok(await hash() === '#umsaetze', 'Heute → Umsätze → Mehr → Zurück = Umsätze (echter Verlauf, eine Seite zurück)');
    await tab('mehr'); await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(250);
    ok((await p.innerText('#backBtn')).includes('Mehr'), 'Unterseite: Zurück-Taste sagt „Mehr“');
    await tab('umsaetze'); ok(await hash() === '#umsaetze', 'Tab aus Unterseite öffnet Umsätze');
    await back(); ok(await hash() === '#mehr/einstellungen', '… und Zurück führt genau eine Seite zurück (Einstellungen)');
    await tab('mehr'); await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(250);
    await backBtn(); ok(await hash() === '#mehr', 'Zurück-Taste: Einstellungen → Mehr');
    await backBtn(); ok(['#heute', '#umsaetze'].includes(await hash()), 'Zurück-Taste: Mehr → vorherige Seite (' + (await hash()) + ')');
    await tab('mehr'); await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(250);
    await backBtn(); ok(await hash() === '#mehr', 'Zurück-Taste führt zu Mehr (kleiner „‹ Mehr“-Link entfällt seit v0.16)');
    await back(); ok(await hash() !== '#mehr', '… danach Zurück = eine Seite weiter zurück');

    // Direkt geöffnet (z. B. Lesezeichen) ohne Verlauf
    await p.goto(url + '#umsaetze'); await p.waitForTimeout(400);
    await backBtn(); ok(await hash() === '#heute', 'Direkt auf Umsätze geöffnet: Zurück-Taste = Heute');

    // Als iPhone-App (Homescreen): Zurückwischen vom linken Rand
    await p.evaluate(() => sessionStorage.setItem('sa', '1')); await p.reload(); await p.waitForTimeout(500);
    ok(await p.evaluate(() => navigator.standalone === true), 'App-Modus simuliert');
    await tab('umsaetze');
    const cdp = await ctx.newCDPSession(p);
    const swipe = async (x0, x1, y = 300) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y + i }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(350);
    };
    await swipe(120, 260); ok(await hash() === '#ki', 'Wischen in der Mitte nach rechts = voriger Bereich (Umsätze → KI, Dev-Patch 99l)');
    await swipe(8, 60); ok(await hash() === '#ki', 'Kurzes Wischen vom Rand = kein Zurück');
    await swipe(8, 200); ok(await hash() === '#umsaetze', 'Wischen vom linken Rand: eine Seite zurück (KI → Umsätze)');
    await p.goto(url + '#heute'); await p.waitForTimeout(300);
    await swipe(8, 200); ok(await hash() === '#heute', 'Auf der Startseite passiert beim Wischen nichts');
    await p.click('#addBtn'); await p.waitForTimeout(300); ok(!(await p.isHidden('#sheet')), '+ öffnet Fenster');
    await swipe(8, 200); ok(await p.isHidden('#sheet'), 'Wischen schließt das Fenster');
    await p.evaluate(() => sessionStorage.removeItem('sa'));

    // Layout Umsätze: Filter vollständig lesbar, keine Querverschiebung
    await p.goto(url + '#umsaetze'); await p.waitForTimeout(400);
    const clip = await p.$$eval('.filters button', bs => bs.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent));
    ok(clip.length === 0, 'Filter-Kästchen nicht abgeschnitten' + (clip.length ? ': ' + clip.join(', ') : ''));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung der Seite');
    const rowsOk = await p.$$eval('.li.tx', ls => ls.every(l => l.querySelector('.amt').getBoundingClientRect().right <= l.getBoundingClientRect().right + 1));
    ok(rowsOk, 'Beträge in Umsatzzeilen vollständig sichtbar');
    ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Navigation ok');
  process.exit(fails ? 1 : 0);
})();
