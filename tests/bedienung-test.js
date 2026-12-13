// Dev-Patch 99l (Playwright): node tests/bedienung-test.js http://localhost:8000/dev/ [localStorage-Key]
// Echte Zurück-Navigation (eine Seite zurück), Wischen zwischen Bereichen, Fenster nach unten wischen,
// neue Einstellungen (Akzentfarbe, Abstände, Ecken, Leiste, Zurück-Taste, Zahnrad, Gesten). Supabase wird blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  await ctx.route('**/api.open-meteo.com/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.geraet'); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(700);
  const hash = () => p.evaluate(() => location.hash || '#heute');
  const tab = async v => { await p.click(`.tabs a[data-v=${v}]`); await p.waitForTimeout(250); };
  const vis = () => p.isVisible('#backBtn');
  const backTxt = () => p.innerText('#backBtn');
  const backBtn = async () => { await p.click('#backBtn'); await p.waitForTimeout(300); };
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (x0, x1, y = 420, steps = 8) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y + i }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(450);
  };

  // --- Zurück: genau eine Seite
  ok(!(await vis()), 'Startseite ohne Verlauf: keine Zurück-Taste');
  await tab('umsaetze'); await tab('mehr');
  ok(await vis() && (await backTxt()).includes('Umsätze'), 'Heute → Umsätze → Mehr: Zurück-Taste sagt „Umsätze“');
  await backBtn(); ok(await hash() === '#umsaetze', 'Zurück-Taste: eine Seite zurück (Mehr → Umsätze)');
  await p.goBack(); await p.waitForTimeout(300); ok(await hash() === '#heute', 'Browser-/Android-Zurück: Umsätze → Heute');
  ok(!(await vis()), 'wieder am Anfang: keine Zurück-Taste');
  await tab('mehr'); await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  ok((await backTxt()).includes('Mehr'), 'Einstellungen: Zurück-Taste sagt „Mehr“');
  await backBtn(); ok(await hash() === '#mehr', 'Zurück-Taste: Einstellungen → Mehr');
  await backBtn(); ok(await hash() === '#heute', 'Zurück-Taste: Mehr → Heute');
  await p.goto(url + '#umsaetze'); await p.waitForTimeout(500);
  await backBtn(); ok(await hash() === '#heute', 'Direkt geöffnet (ohne Verlauf): Zurück = übergeordnete Seite');

  // --- Wischen zwischen Bereichen
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  await swipe(300, 80); ok(await hash() === '#planen', 'Heute: nach links wischen → Planen');
  await swipe(80, 300, 380); ok(await hash() === '#heute', 'Planen (Rahmen): nach rechts wischen → Heute');
  await tab('umsaetze'); await p.evaluate(() => window.scrollTo(0, 0));
  await swipe(300, 80, 560); ok(await hash() === '#mehr', 'Umsätze: nach links → Mehr');
  await swipe(300, 80, 560); ok(await hash() === '#mehr', 'Mehr ist der letzte Bereich: kein Wechsel');
  await swipe(300, 250, 560); ok(await hash() === '#mehr', 'Kurzes langsames Wischen: kein Wechsel');
  await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  await swipe(300, 80); ok(await hash() === '#mehr/einstellungen', 'Unterseite: nach links passiert nichts');
  await swipe(80, 330); ok(await hash() === '#mehr', 'Unterseite: nach rechts wischen = eine Seite zurück');

  // --- Fenster nach unten wischen
  await tab('heute'); await p.click('#addBtn'); await p.waitForTimeout(400);
  ok(!(await p.isHidden('#sheet')), '+ öffnet Fenster');
  const top = await p.$eval('#sheet .sheet-card', c => c.getBoundingClientRect().top + 8);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: top }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: top + i * 25 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(300);
  ok(await p.isHidden('#sheet'), 'Fenster nach unten ziehen schließt es');

  // --- Kopf: Zahnrad und Seitenname
  ok(await p.isVisible('#setBtn'), 'Zahnrad oben sichtbar');
  await p.click('#setBtn'); await p.waitForTimeout(300); ok(await hash() === '#mehr/einstellungen', 'Zahnrad öffnet Einstellungen');
  await p.evaluate(() => document.querySelectorAll('details.setgrp').forEach(d => { d.open = true; }));
  await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(400);
  ok((await p.innerText('.top-in > b')).includes('Einstellungen'), 'Beim Scrollen steht der Seitenname oben');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
  ok((await p.innerText('.top-in > b')) === 'CentPilot', 'Oben wieder „CentPilot“');

  // --- Neue Einstellungen
  const ger = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.geraet') || '{}'), KEY);
  const sw = async n => { await p.evaluate(n => document.querySelector(`[data-set=${n}]`).click(), n); await p.waitForTimeout(200); };
  const pick = async (n, v) => { await p.evaluate(([n, v]) => document.querySelector(`[data-set=${n}][value="${v}"]`).click(), [n, v]); await p.waitForTimeout(200); };
  const openGrp = async g => { await p.evaluate(g => { const d = document.querySelector(`details[data-grp="${g}"]`); if (d && !d.open) d.querySelector('summary').click(); }, g); await p.waitForTimeout(100); };
  await openGrp('anzeige');
  await pick('akzent', 'violett');
  ok(await p.evaluate(() => document.documentElement.dataset.akzent === 'violett' && getComputedStyle(document.documentElement).getPropertyValue('--acc').trim().toLowerCase() === '#8b7cf6'), 'Akzentfarbe Violett wirkt');
  await openGrp('anzeige'); await pick('dichte', 'kompakt'); ok(await p.evaluate(() => document.documentElement.classList.contains('dichte-kompakt')), 'Abstände: kompakt');
  await openGrp('anzeige'); await pick('ecken', 'eckig'); ok(await p.evaluate(() => document.documentElement.classList.contains('ecken-eckig')), 'Ecken: eckig');
  await openGrp('bedienung'); await pick('anim', 'dezent'); ok(await p.evaluate(() => document.documentElement.classList.contains('anim-dezent')) && (await ger()).anim === 'dezent', 'Animationen: dezent');
  await openGrp('bedienung'); await sw('tabText'); ok(await p.evaluate(() => document.documentElement.classList.contains('tab-ohne-text') && parseFloat(getComputedStyle(document.querySelector('.tabs a[data-v=heute]')).fontSize) === 0), 'Leiste ohne Beschriftung');
  ok(await p.getAttribute('.tabs a[data-v=heute]', 'aria-label') === 'Heute', 'Leiste bleibt für Vorlesen beschriftet');
  await openGrp('bedienung'); await sw('zurueckTaste'); ok(!(await vis()), 'Zurück-Taste aus');
  await openGrp('bedienung'); await sw('einstellKnopf'); ok(await p.isHidden('#setBtn'), 'Zahnrad aus');
  await openGrp('bedienung'); await sw('wischen');
  await tab('heute'); await swipe(300, 80); ok(await hash() === '#heute', 'Wischen zwischen Bereichen aus: kein Wechsel');
  const g = await ger();
  ok(g.akzent === 'violett' && g.dichte === 'kompakt' && g.ecken === 'eckig' && g.tabText === false && g.zurueckTaste === false && g.einstellKnopf === false && g.wischen === false, 'Alles im Gerätespeicher (.geraet), nicht im Sync');
  ok(await p.evaluate(k => !('akzent' in (JSON.parse(localStorage.getItem(k)).settings || {})), KEY), 'Nichts davon im synchronisierten Zustand');
  await p.reload(); await p.waitForTimeout(600);
  ok(await p.evaluate(() => document.documentElement.dataset.akzent === 'violett' && document.documentElement.classList.contains('dichte-kompakt')), 'Nach Neuladen bleibt es so');
  // „Bewegung reduzieren“ (alt) = Animation aus
  await p.evaluate(k => localStorage.setItem(k + '.geraet', JSON.stringify({ bewegung: true })), KEY); await p.reload(); await p.waitForTimeout(500);
  ok((await ger()).bewegung === true && await p.evaluate(() => document.documentElement.classList.contains('wenig-bewegung')), 'Alter Schalter „Bewegung reduzieren“ wirkt weiter');
  // Zurücksetzen
  await p.goto(url + '#mehr/einstellungen'); await p.waitForTimeout(400);
  await openGrp('anzeige'); await p.click('[data-act=gerReset]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !document.documentElement.dataset.akzent && !document.documentElement.classList.contains('tab-ohne-text') && !document.documentElement.classList.contains('wenig-bewegung')), 'Auf Standard zurücksetzen: alles wieder normal');
  await openGrp('bedienung'); await p.click('[data-act=setMehr]'); await p.waitForTimeout(300);
  ok(await hash() === '#mehr' && await p.isVisible('.mk-btn >> text=Fertig'), 'Link „Mehr-Kacheln anpassen“ öffnet Mehr im Anpassen-Modus');
  await p.click('.mk-btn'); await p.waitForTimeout(200);
  // --- Dev-Patch 99m: Schnellmenü (+ lange drücken), Bereiche merken Scroll-Position
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const bb = await p.$eval('#addBtn', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(bb[0], bb[1]); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(300);
  ok(await p.isVisible('#sheetBody .schnell') && (await p.$$('#sheetBody [data-schnell]')).length === 5, '+ lange drücken: Schnellmenü mit 5 Möglichkeiten');
  ok(!(await p.isVisible('#txForm')), '… und nicht zusätzlich das Ausgabe-Fenster');
  await p.click('[data-schnell=ein]'); await p.waitForTimeout(300);
  ok(await p.isVisible('#txForm') && await p.getAttribute('#sheetBody [data-sign="1"]', 'aria-pressed') === 'true', 'Schnellmenü „Einnahme“: Fenster mit Einnahme vorausgewählt');
  await p.evaluate(() => closeSheet());
  await p.click('#addBtn'); await p.waitForTimeout(300); ok(await p.isVisible('#txForm'), '+ kurz tippen: weiter direkt Ausgabe');
  await p.evaluate(() => closeSheet());
  await p.evaluate(k => localStorage.setItem(k + '.geraet', JSON.stringify({ plusArt: 'menue' })), KEY); await p.reload(); await p.waitForTimeout(500);
  await p.click('#addBtn'); await p.waitForTimeout(300); ok(await p.isVisible('#sheetBody .schnell'), 'Einstellung „+ öffnet Auswahl“ wirkt');
  await p.click('[data-schnell=ki]'); await p.waitForTimeout(300); ok(await hash() === '#ki', 'Schnellmenü „KI fragen“ öffnet KI');
  await tab('heute'); await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(150);
  const y0 = await p.evaluate(() => window.scrollY);
  await tab('umsaetze'); await tab('mehr'); await tab('heute');
  ok(y0 > 100 && Math.abs((await p.evaluate(() => window.scrollY)) - y0) < 5, 'Heute merkt sich die Stelle beim Zurückkommen (' + y0 + ' px)');
  await tab('heute'); await p.waitForTimeout(500); ok((await p.evaluate(() => window.scrollY)) === 0, 'Aktiven Tab nochmal tippen: nach oben');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Bedienung ok');
  process.exit(fails ? 1 : 0);
})();
