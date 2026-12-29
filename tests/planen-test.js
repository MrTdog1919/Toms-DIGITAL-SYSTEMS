// Planen (Life OS in CentPilot, Dev): node tests/planen-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Kachel unter Mehr, gemeinsame Navigation (kein eigenes „+“/keine eigene Leiste), eingebettete Seite lädt, Aufgabe anlegen landet nur im Life-OS-Speicher (lifeos.v1),
// Finanzdaten bleiben unverändert, keine JS-Fehler, kein Aufruf zu fremden Servern. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const fremd = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, r => { fremd.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.reload(); await p.waitForTimeout(500);
  const fin = () => p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); return JSON.stringify({ tx: s.tx, goals: s.goals, recurring: s.recurring, debts: s.debts }); }, KEY);
  const vorher = await fin();
  ok(await p.isVisible('.tabs a[data-v=planen]'), 'Tab „Planen“ in der Leiste');
  await p.click('.tabs a[data-v=planen]'); await p.waitForTimeout(1500);
  const fr = p.frameLocator('iframe.lo-frame');
  ok(await fr.locator('#hero h1').first().isVisible(), 'Planen: Life OS lädt eingebettet');
  // Gemeinsame Navigation: keine eigene Leiste unten, kein eigenes „+“, Bereichs-Navigation oben, Farben von CentPilot
  ok(!(await fr.locator('#fab').isVisible()), 'Planen: kein eigenes „+“ (das „+“ von CentPilot gilt)');
  const nav = await fr.locator('nav.tabs').evaluate(n => { const r = n.getBoundingClientRect(); return { pos: getComputedStyle(n).position, top: r.top, h: innerHeight, first: n.parentNode.firstElementChild === n }; });
  ok(nav.pos !== 'fixed' && nav.top < 80 && nav.first, 'Planen: Bereichs-Navigation oben statt eigener Leiste unten');
  ok(await fr.locator('html.embed').count() === 1, 'Planen: eingebettete Darstellung aktiv');
  ok(await fr.locator('nav.tabs a[data-tab=mehr]').innerText() === 'Optionen', 'Planen: „Mehr“ heißt im Bereich „Optionen“ (kein zweites „Mehr“)');
  ok(await p.getAttribute('#addBtn', 'aria-label') === 'Neu in Planen: Aufgabe oder Termin', '„+“ von CentPilot ist im Bereich Planen beschriftet');
  ok(await p.evaluate(() => {const a=document.querySelector('.top').getBoundingClientRect(),b=document.querySelector('.lo-frame').getBoundingClientRect(),c=document.querySelector('nav.tabs').getBoundingClientRect();return b.top>=a.bottom-1&&b.bottom<=c.top+1;}), 'Planen: Rahmen füllt sichtbaren Bereich zwischen tatsächlicher Kopf- und Tableiste');
  await fr.locator('nav.tabs a[data-tab=aufgaben]').click(); await p.waitForTimeout(300);
  ok(p.url().endsWith('#planen'), 'Bereichs-Navigation ändert die CentPilot-Adresse nicht');
  await p.click('#addBtn'); await p.waitForTimeout(400);
  ok(!(await p.isVisible('#sheet:not([hidden])')), '„+“ öffnet im Bereich Planen kein Ausgaben-Fenster');
  await fr.locator('#f-title').fill('Testaufgabe Planen');
  await fr.locator('button[type=submit].primary').click(); await p.waitForTimeout(600);
  const lo = await p.evaluate(() => localStorage.getItem('lifeos.v1') || '');
  ok(lo.includes('Testaufgabe Planen'), 'Aufgabe landet im Life-OS-Speicher (lifeos.v1)');
  ok(await fin() === vorher, 'Finanzdaten bleiben unverändert');
  await p.evaluate(() => { location.hash = '#mehr/planen'; }); await p.waitForTimeout(500);
  ok(p.url().endsWith('#planen'), 'Alter Link #mehr/planen führt zum Tab Planen');
  ok(!(await p.evaluate(k => localStorage.getItem(k) || '', KEY)).includes('Testaufgabe'), 'Finanz-Speicher enthält keine Life-OS-Daten');
  await p.click('.tabs a[data-v=heute]'); await p.waitForTimeout(300);
  ok(await p.getAttribute('#addBtn', 'aria-label') === 'Ausgabe eintragen', 'Außerhalb von Planen trägt das „+“ wieder eine Ausgabe ein');
  ok(fremd.filter(u => !/supabase\.co/.test(u)).length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Planen ok');
  process.exit(fails ? 1 : 0);
})();
