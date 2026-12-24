// Dev-Patch 99h „Aufräumen“: Ziele weg, Heute kürzer (Wetter in „Mein Tag“), Mehr mit „Weitere“.
// node tests/aufraeumen-test.js http://localhost:8000/dev/ centpilot.dev.v1  (nur Beispieldaten, Supabase blockiert)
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
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(700);
  // Heute
  const top = await p.$$eval('#homeGrid [data-hb]', a => a.map(n => n.dataset.hb));
  ok(top.length <= 5, `Heute oben nur das Wichtigste (${top.join(', ')})`);
  ok(!top.includes('wetter') && !top.includes('soon'), 'Keine eigene Wetter-Kachel, kein „Nächste 7 Tage“ doppelt zum Ausblick');
  ok(await p.isVisible('[data-hb=tag] .tg-wetter'), 'Wetter steht als eine Zeile in „Mein Tag“');
  ok(await p.getAttribute('[data-hb=tag] .tg-wetter', 'href') === '#mehr/verbindungen', 'Ohne Ort: Zeile führt zu Verbindungen');
  ok(await p.isVisible('#view a.hero-aus[href="#ausblick"]'), 'Ausblick direkt vom Tagesbudget erreichbar');
  ok(await p.isVisible('#todayMore'), 'Rest bleibt unter „Mehr anzeigen“');
  // Mehr
  await p.goto(url + '#mehr'); await p.waitForTimeout(500);
  const n = (await p.$$('#view .mk .mkt')).length, w = await p.$$eval('.mk-weitere a', a => a.map(x => x.getAttribute('href')));
  if (await p.evaluate(() => document.documentElement.dataset.kernstamm === '1')) { // Dev-Patch 99zh: feste Plätze, alles sichtbar
    ok(n + w.length >= 18 && n <= 16, `Mehr zeigt ${n} große Kacheln und ${w.length} kleine bei „Auch hier“ (v0.37.0), alle an festen Plätzen`);
    const hrefs = await p.$$eval('#view a.mkt, #view .mk-auch a', a => a.map(x => x.getAttribute('href')));
    ok(['#mehr/bank', '#import', '#mehr/categories', '#mehr/rules'].every(h => hrefs.includes(h)), 'Selten genutzte Bereiche haben einen festen Platz');
    await p.click('#view [href="#import"]'); await p.waitForTimeout(300);
    ok(p.url().endsWith('#import'), 'Kachel bzw. „Auch hier“-Link öffnet den Bereich');
  } else {
  ok(n <= 12, `Mehr zeigt ${n} Kacheln statt 17`);
  ok(['#mehr/bank', '#import', '#mehr/categories', '#mehr/rules'].every(h => w.includes(h)), 'Selten genutzte Bereiche unter „Weitere“: ' + w.join(' '));
  await p.click('.mk-weitere a[href="#import"]'); await p.waitForTimeout(300);
  ok(p.url().endsWith('#import'), '„Weitere“-Link öffnet den Bereich');
  }
  // Planen ohne Ziele
  await p.goto(url + '#planen'); await p.waitForTimeout(1500);
  const fr = p.frameLocator('iframe');
  const tabs = await fr.locator('nav.tabs a').allInnerTexts();
  ok(tabs.length === 3 && !tabs.some(t => /Ziel/.test(t)), 'Planen: Tabs ohne „Ziele“ (' + tabs.join(' | ') + ')');
  ok(await fr.locator('text=/🏆|Ziele/').count() === 0, 'Planen: nirgends „Ziele“');
  ok(await p.getAttribute('#addBtn', 'aria-label') === 'Neu in Planen: Aufgabe oder Termin', '„+“: Aufgabe oder Termin');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Aufräumen ok');
})();
