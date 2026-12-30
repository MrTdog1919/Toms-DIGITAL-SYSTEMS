// v0.10-Funktionen (Playwright): node tests/feature-test.js http://localhost:8000/ [localStorage-Key]
// Ausblick, Mehr-Kacheln, Kündigen-Assistent, Hilfe. Supabase wird blockiert, mailto wird nicht ausgelöst.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const view = () => p.innerText('#view');
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };

  // Ausblick
  const kiTab = await p.isVisible('.tabs a[data-v=ki]'); // Dev-Patch 98: KI in der Mitte, Ausblick über Heute/Mehr
  ok(kiTab || await p.isVisible('.tabs a[data-v=ausblick]'), kiTab ? 'Tab „KI“ in der Leiste (Dev)' : 'Tab „Ausblick“ in der Leiste');
  ok(await p.isVisible('#view a[href="#ausblick"]'), 'Heute verlinkt den Ausblick');
  if (kiTab) await p.click('#view a[href="#ausblick"] >> nth=0'); else await p.click('.tabs a[data-v=ausblick]'); await p.waitForTimeout(350);
  ok(await p.isVisible('svg.ochart path.ln'), 'Ausblick: Kontostand-Kurve');
  const v = await view();
  ok(v.includes('Tiefster Stand') && v.includes('Miete') && v.includes('Gehalt'), 'Ausblick: Abbuchungen und Einnahmen der nächsten 30 Tage');
  ok(/Diese Woche|Nächste Woche|Später/.test(v), 'Ausblick nach Wochen gegliedert');
  await p.click('#backBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => (location.hash || '#heute') === '#heute'), 'Zurück aus Ausblick = Heute');

  // Design v0.11: Heute mit 3 Kacheln, Rest eingeklappt, Ausblick mit Datum am Tiefpunkt
  await go('#heute');
  if (await p.$('[data-hb=tag]')) ok((await p.$$('#homeGrid > .hb.s .tile')).length <= 3, 'Heute (Dev 99h): oben höchstens 3 kleine Kacheln'); else ok((await p.$$('#view .tiles.three .tile, #view .hb.s .tile')).length === 3, 'Heute: 3 Kacheln');
  ok(!(await p.isVisible('#todayMore h2')), 'Heute: Töpfe & Co. eingeklappt');
  await p.click('#todayMore > summary'); await p.waitForTimeout(200);
  ok(await p.isVisible('#todayMore h2'), '„Mehr anzeigen“ klappt auf');
  await go('#ausblick');
  ok(await p.isVisible('svg.ochart text.lowt'), 'Ausblick: Datum am tiefsten Punkt');
  ok(!(await p.isVisible('details.how p')), 'Ausblick: Erklärung eingeklappt');
  ok(await p.evaluate(() => [...document.querySelectorAll('.pill')].every(b => !b.offsetParent || b.getBoundingClientRect().height >= 43.5)), 'Tippflächen ≥ 44 px');
  await go('#heute');

  // Mehr als Kacheln
  await p.click('.tabs a[data-v=mehr]'); await p.waitForTimeout(300);
  const nTiles = 8 + (await p.$$('.tiles .tile[href="#mehr/wissen"]')).length + (await p.$$('.tiles .tile[href="#mehr/statistik"], .mk-weitere a[href="#mehr/statistik"]')).length + (await p.$$('.tiles .tile[href="#mehr/planen"]')).length + (await p.$$('.tiles .tile[href="#mehr/ki"]')).length // Dev: KI-Chat-Kachel (Test), Planen-Kachel (Life OS), Statistik-Kachel // Dev-Funktion „Wissen“ bringt eine Kachel mehr
    - ((await p.$$('#searchBtn')).length && !(await p.$$('.tiles .tile[href="#ausblick"], .mk-weitere a[href="#ausblick"]')).length ? 1 : 0); // v0.37.0: Ausblick kann klein bei „Auch hier“ stehen // Dev: doppelte Ausblick-Kachel entfernt (Tab unten)
  if (await p.$('.tiles.mk')) { // Dev: Mehr: kompakte Favoriten und geordnete Sammlung (inkl. Einstellungen & Daten)
    const zus = ((await p.$('.tiles.mk a[href="#baukasten"], .mk-weitere a[href="#baukasten"]')) ? 8 : 7) // Dev-Patch 99e: Kachel „Baukasten“
      - ((await p.$('.tiles.mk a[href="#mehr/erfolge"], .mk-weitere a[href="#mehr/erfolge"]')) ? 0 : 1) // Dev-Patch 99za: Erfolge entfernt
      + ((await p.$('.tiles.mk a[href="#mehr/kochen"], .mk-weitere a[href="#mehr/kochen"]')) ? 1 : 0) // Dev-Patch 99p: Kachel „Kochen“
      + ((await p.$('.tiles.mk a[href="#mehr/fokus"], .mk-weitere a[href="#mehr/fokus"]')) ? 1 : 0) // Dev-Patch 99q: Kachel „Fokus“
      + ((await p.$('.tiles.mk a[href="#mehr/gewohnheiten"], .mk-weitere a[href="#mehr/gewohnheiten"]')) ? 1 : 0)
      + ((await p.$('.tiles.mk a[href="#mehr/konto"], .mk-weitere a[href="#mehr/konto"]')) ? 1 : 0) // Business Engine: Kachel „Konto“ (aus)
      + ((await p.$('.tiles.mk a[href="#mehr/rueckmeldung"], .mk-weitere a[href="#mehr/rueckmeldung"]')) ? 1 : 0)
      + ((await p.$('.tiles.mk a[href="#mehr/profil"], .mk-weitere a[href="#mehr/profil"]')) ? 1 : 0) // Dev-Patch 99zi: Kachel „Profil“
      + ((await p.$('.tiles.mk a[href="#mehr/assistent"], .mk-weitere a[href="#mehr/assistent"]')) ? 1 : 0) // v0.32.0: Kachel „Assistent“
      + ((await p.$('.tiles.mk a[href="#mehr/unterwegs"], .mk-weitere a[href="#mehr/unterwegs"]')) ? 1 : 0) // v0.35.0: Kachel „Unterwegs“
      + (KEY !== 'centpilot.freund.v1' ? 2 : 0); // Smart Home und eigenständige Einkaufsliste in Haupt-App und Dev, nicht in Freunde-Beta
    ok(!!(await p.$('.tiles.mk a[href="#mehr/smarthome"], .mk-weitere a[href="#mehr/smarthome"]')) === (KEY !== 'centpilot.freund.v1'), 'Smart-Home-Kachel in Haupt-App/Dev, nicht in Freunde-Beta');
    ok((await p.$$('.tiles.mk a[href="#mehr/einkauf"], .mk-weitere a[href="#mehr/einkauf"]')).length === (KEY !== 'centpilot.freund.v1' ? 1 : 0), 'Einkaufsliste genau einmal direkt erreichbar, nicht in Freunde-Beta');
    ok((await p.$$('.tiles.mk .tile')).length + (await p.$$('.mk-weitere a')).length === nTiles + zus - 1 && !(await p.$('#view .list a.li')), `Mehr: ${nTiles + zus - 1} erreichbare Funktionen, keine doppelte Unterliste`);
    ok(!(await p.$('#view a[href="#mehr/goals"], #view a[href="#mehr/rueckmeldung"]')), 'Sparziele und Rückmeldung sind nicht mehr im Menü');
    const favorites = await p.locator('.tiles.mk .tile').evaluateAll(els => els.map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,scroll:e.scrollWidth,client:e.clientWidth,label:e.textContent.trim(),image:!!e.querySelector('svg,img,.mk-art')};}));
    ok(favorites.length>0&&favorites.length<=4&&favorites.every(x=>x.h>=44&&x.w>=44&&x.w>x.h&&x.scroll<=x.client+1&&x.label&&x.image), 'Mehr: kompakte beschriftete Favoriten, Bild und mindestens 44 px Touchfläche');
    ok(await p.isVisible('#mkQuery') && await p.isVisible('.mk-collection'), 'Mehr: Suche und thematische Sammlung sichtbar');
  } else ok((await p.$$('.tiles .tile')).length === nTiles, `Mehr: ${nTiles} Kacheln`);
  ok(await p.isVisible(':is(.tile,.mk-weitere a)[href="#import"]'), 'Import über Mehr erreichbar');
  await p.click(':is(.tile,.mk-weitere a)[href="#import"]'); await p.waitForTimeout(300);
  ok((await p.innerText('#backBtn')).includes('Mehr'), 'Import: Zurück führt zu Mehr');
  ok(await p.evaluate(() => document.querySelector('.tabs a.on')?.dataset.v === 'mehr'), 'Import markiert Tab „Mehr“');

  // Kündigen
  await go('#mehr/recurring');
  ok((await view()).includes('Abos pro Jahr'), 'Fixkosten & Abos: Summen sichtbar');
  const idx = await p.evaluate(() => [...document.querySelectorAll('[data-act=entEdit]')].findIndex(b => b.textContent.includes('Netflix')));
  await p.click(`[data-act=entEdit] >> nth=${idx}`); await p.waitForTimeout(300);
  await p.click('[data-kuend]'); await p.waitForTimeout(300);
  ok((await p.innerText('#sheetBody')).includes('Netflix nimmt Kündigungen'), 'Kündigen: Netflix-Hinweis mit Link');
  await p.fill('#kForm input[name=me]', 'Max Muster'); await p.fill('#kForm input[name=acc]', 'max@example.org');
  const txt = await p.inputValue('#kForm textarea');
  ok(txt.includes('„Netflix“') && txt.includes('max@example.org') && txt.includes('Max Muster') && txt.includes('nächstmöglichen'), 'Kündigungstext wird erzeugt');
  await p.click('[data-k=mail]'); await p.waitForTimeout(200);
  ok((await p.innerText('#toast')).includes('E-Mail-Adresse'), 'Ohne Anbieter-Adresse kein mailto, sondern Hinweis');
  await p.click('[data-k=sent]'); await p.waitForTimeout(300);
  ok((await view()).includes('Kündigung verschickt'), 'Status „Kündigung verschickt“ in der Liste');
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); const r = s.recurring.find(x => x.name === 'Netflix'); r.cancelAsked = '2026-01-01'; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(500);
  if (await p.$('details.todo-more')) await p.click('details.todo-more > summary');
  ok((await view()).includes('Netflix: Kündigung bestätigt?'), 'Nach 7 Tagen: Nachfrage unter „Zu erledigen“');
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).settings.myName === 'Max Muster', KEY), 'Name wird für nächstes Mal gemerkt');

  // Hilfe
  await go('#mehr/hilfe');
  ok((await p.$$('details.faq')).length >= 10, 'Hilfe: Fragen & Antworten');
  if (await p.$('#pilotQ')) { // Dev: Hilfe ist Teil von „Pilot“ (eine Antwort statt Liste)
    await p.fill('#pilotQ', 'kündigen'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => location.hash) === '#mehr/pilot' && (await p.$$('.pcard')).length === 1 && (await p.innerText('.pcard')).includes('Kündigen'), 'Hilfe (Pilot): Frage liefert eine Antwort');
  } else {
    await p.fill('#helpQ', 'kündigen'); await p.waitForTimeout(300);
    const n = (await p.$$('details.faq')).length;
    ok(n >= 1 && n < 5, 'Hilfe-Suche filtert');
  }
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Funktionen v0.10 ok');
  process.exit(fails ? 1 : 0);
})();
