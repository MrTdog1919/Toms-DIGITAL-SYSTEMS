// Dev-Patch 99r (Playwright): node tests/gewohnheiten-test.js http://localhost:8000/dev/ [localStorage-Key]
// Gewohnheiten & Check-in (nur Gerät, keine Serien) und „Mehr“ mit 3 Kacheln pro Reihe (umstellbar auf 2).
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

  // Mehr: 3 pro Reihe
  const cols = () => p.$eval('.tiles.mk', e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  ok(await cols() === 3, 'Mehr: standardmäßig 3 Kacheln pro Reihe');
  const hoehe3 = await p.evaluate(() => document.documentElement.scrollHeight);
  ok(hoehe3 < 1500, 'Mehr bleibt übersichtlich (' + hoehe3 + ' px, vier feste Bereiche)');
  ok(await p.isVisible(':is(a.mkt, .mk-auch a)[href="#mehr/gewohnheiten"]'), 'Mehr: „Gewohnheiten“ (Kachel oder klein bei „Auch hier“, v0.37.0)');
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
