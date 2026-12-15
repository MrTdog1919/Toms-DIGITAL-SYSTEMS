// Dev: Mehr als quadratische, animierte, anpassbare Bild-Kacheln (Playwright)
// node tests/mehr-kacheln-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Nur Beispieldaten, Supabase blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(700);
  const ids = () => p.$$eval('#view .mk .mkt', a => a.map(n => n.dataset.id || n.getAttribute('href')));
  const n0 = (await ids()).length;
  ok(n0 >= 8 && n0 <= 12, `Mehr zeigt ${n0} Kacheln`);
  ok(!(await p.$('#view h2')) && !(await p.$('#view .list')), 'Keine Unterkategorie, keine Liste');
  const bx = await (await p.$('#view .mkt')).boundingBox();
  ok(Math.abs(bx.width - bx.height) < 2, 'Kacheln sind quadratisch');
  ok(await p.$eval('#view .mkt', n => getComputedStyle(n).animationName.includes('mkIn')), 'Kacheln sind animiert');
  ok((await p.$$('#view .mkt .mk-bild svg')).length === n0, 'Jede Kachel hat ein Bild');
  ok(bx.width < 130, `Kacheln sind klein (${Math.round(bx.width)} px, 3 pro Reihe)`);
  for (const h of ['#mehr/einstellungen', '#mehr/daten', '#mehr/verbindungen']) ok(!!(await p.$(`#view a.mkt[href="${h}"]`)), `Kachel ${h}`);
  for (const h of ['#mehr/bank', '#mehr/categories', '#mehr/rules', '#import']) ok(!!(await p.$(`#view .mk-weitere a[href="${h}"]`)), `Selten genutzt unter „Weitere“: ${h}`);
  // Anpassen
  await p.click('[data-act=mkEdit]'); await p.waitForTimeout(200);
  const e0 = await ids();
  const v0 = await p.$$eval('#view .mk .mkt:not(.aus)', a => a.map(n => n.dataset.id)); // sichtbare (99h: selten genutzte sind ab Werk aus)
  ok(e0.length >= n0 && await p.isVisible('[data-act=mkReset]'), 'Anpassen-Modus mit Steuerung');
  await p.click(`[data-act=mkMove][data-arg="${e0[1]}:-1"]`); await p.waitForTimeout(150);
  const e1 = await ids(); ok(e1[0] === e0[1] && e1[1] === e0[0], 'Verschieben ◀ tauscht die Reihenfolge');
  await p.click(`[data-act=mkHide][data-arg="${v0[3]}"]`); await p.waitForTimeout(150);
  ok(await p.$eval(`.mkt[data-id="${v0[3]}"]`, n => n.classList.contains('aus')), 'Ausblenden markiert die Kachel');
  await p.click('[data-act=mkEdit]'); await p.waitForTimeout(150);
  ok((await ids()).length === n0 - 1, 'Nach „Fertig“: ausgeblendete Kachel fehlt');
  await p.reload(); await p.waitForTimeout(600);
  const r = await ids(); ok(r.length === n0 - 1 && r[0].includes(e0[1]), 'Einstellung bleibt nach Neuladen (nur dieses Gerät)');
  ok(await p.evaluate(k => !(JSON.parse(localStorage.getItem(k) || '{}').mehr), KEY), 'Nicht im synchronisierten Datenbestand');
  await p.click('[data-act=mkEdit]'); await p.click('[data-act=mkReset]'); await p.click('[data-act=mkEdit]'); await p.waitForTimeout(150);
  ok((await ids()).length === n0, 'Standard wiederherstellen');
  await p.click('#view a.mkt[href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  ok((await p.innerText('#view h1')).includes('Einstellungen'), 'Kachel öffnet die Seite');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? `${fails} Fehler` : 'Mehr-Kacheln ok'); process.exit(fails ? 1 : 0);
})();
