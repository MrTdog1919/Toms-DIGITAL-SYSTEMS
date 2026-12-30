// Dev-Patch 99r (Playwright): node tests/gewohnheiten-test.js http://localhost:8000/dev/ [localStorage-Key]
// Gewohnheiten & Check-in (nur Gerät, keine Serien) und „Mehr“ mit responsivem Schnellzugriff (umstellbar auf 2).
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  await ctx.route('**/api.open-meteo.com/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.gewohnheiten'); localStorage.removeItem(k + '.geraet'); }, KEY);
  const klick = sel => p.$eval(sel, e => e.click());
  const gw = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.gewohnheiten') || '{}'), KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(600);

  // Mehr: Aurora: zwei ausgewogene Spalten auf iPhones; auf breiten Geräten optional drei.
  const cols = () => p.$eval('.tiles.mk', e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  ok(await cols() === 2, 'Mehr: zwei Spalten auf kleinen iPhones');
  const originalViewport = p.viewportSize();
  await p.setViewportSize({width:393,height:852});
  ok(await cols() === 2, 'Mehr: zwei ausgewogene Spalten auch auf größeren iPhones');
  await p.setViewportSize({width:800,height:900});
  await p.evaluate(k => { const g = JSON.parse(localStorage.getItem(k + '.geraet') || '{}'); g.mehrSpalten = '3'; localStorage.setItem(k + '.geraet', JSON.stringify(g)); }, KEY);
  await p.reload(); await p.waitForSelector('#mkFavorite');
  ok(await cols() === 3, 'Mehr: gewählte drei Spalten auf breiten Geräten');
  await p.setViewportSize(originalViewport);
  ok(await p.locator('#mkFavorite .mkt, .mk-collection a').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44&&e.scrollWidth<=e.clientWidth+1)), 'Mehr: kompakte Karten und Sammlung mit mindestens 44 px Touchfläche');
  // The retired DEV variant shows a one-time migration notice. Verify it and
  // dismiss it through the real UI before measuring the recurring navigation.
  if(await p.isVisible('#umzugHinweis')){
    ok(await p.locator('#umzugHinweis .acts > *').evaluateAll(nodes=>nodes.length===2&&nodes.every(e=>e.getBoundingClientRect().height>=44)), 'DEV: Umzugshinweis bleibt vollständig bedienbar');
    await p.locator('#umzugHinweis [data-act=umzugSpaeter]').click();
    await p.waitForSelector('#umzugHinweis',{state:'hidden'});
  }
  const hoehe3 = await p.evaluate(() => document.documentElement.scrollHeight);
  ok(hoehe3 < 1500, 'Mehr bleibt übersichtlich (' + hoehe3 + ' px, vier feste Bereiche)');
  ok(!(await p.$('#view a[href="#mehr/gewohnheiten"]')), 'Mehr: „Gewohnheiten“ steht nicht mehr im Menü (v0.44.0)');
  await p.evaluate(k => { const g = JSON.parse(localStorage.getItem(k + '.geraet') || '{}'); g.mehrSpalten = '2'; localStorage.setItem(k + '.geraet', JSON.stringify(g)); }, KEY);
  await p.reload(); await p.waitForTimeout(600);
  ok(await cols() === 2, 'Einstellung „2 pro Reihe“ wirkt');
  await p.evaluate(k => localStorage.removeItem(k + '.geraet'), KEY);

  // Gewohnheiten
  await p.goto(url + '#mehr/gewohnheiten'); await p.reload(); await p.waitForTimeout(500);
  ok(await p.isVisible('#view h1 >> text=Gewohnheiten'), 'Seite Gewohnheiten & Check-in');
  await klick('[data-act=gwCi][data-arg="e4"]'); await p.waitForTimeout(200);
  await klick('[data-act=gwCi][data-arg="s3"]'); await p.waitForTimeout(200);
  let g = await gw(); const heute = Object.keys(g.ci)[0];
  ok(g.ci[heute].e === 4 && g.ci[heute].s === 3, 'Check-in gespeichert: Energie 4, Stimmung 3');
  ok(await p.getAttribute('[data-act=gwCi][data-arg="e4"]', 'aria-checked') === 'true', 'Auswahl sichtbar markiert');
  await klick('[data-act=gwCi][data-arg="e4"]'); await p.waitForTimeout(200);
  g = await gw(); ok(g.ci[heute].e === 0 && g.ci[heute].s === 3, 'Nochmal tippen nimmt die Auswahl zurück');
  await p.fill('#gwNeu', 'Wasser trinken'); await p.click('#gwForm .btn'); await p.waitForTimeout(250);
  await p.fill('#gwNeu', 'wasser trinken'); await p.click('#gwForm .btn'); await p.waitForTimeout(250);
  g = await gw(); ok(g.liste.length === 1, 'Routine angelegt, Doppelte werden abgelehnt');
  const id = g.liste[0].id;
  await klick(`[data-act=gwTog][data-arg^="${id}|"].gw-tog`); await p.waitForTimeout(200);
  g = await gw(); ok(g.liste[0].tage.length === 1, 'Heute abgehakt');
  ok((await p.innerText('.gw-t small')).includes('1 von 7 Tagen'), 'Anzeige „1 von 7 Tagen“ (keine Serie)');
  await klick('.gw-d:nth-child(5)'); await p.waitForTimeout(200);
  g = await gw(); ok(g.liste[0].tage.length === 2, 'Vergangenen Tag nachtragen');
  await klick('.gw-d:nth-child(5)'); await p.waitForTimeout(200);
  ok((await gw()).liste[0].tage.length === 1, 'Nachtragen lässt sich zurücknehmen');
  ok(await p.evaluate(k => !('gewohnheiten' in JSON.parse(localStorage.getItem(k))), KEY), 'Nicht im synchronisierten Zustand');
  await klick('[data-act=gwWeg]'); await p.waitForTimeout(250);
  ok((await gw()).liste.length === 0 && await p.isVisible('#toast .undo'), 'Entfernen mit Rückgängig');
  await p.click('#toast .undo'); await p.waitForTimeout(250);
  ok((await gw()).liste.length === 1, 'Rückgängig holt die Routine zurück');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Gewohnheiten ok');
  process.exit(fails ? 1 : 0);
})();
