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
  const standardAkzent = await p.evaluate(() => document.documentElement.dataset.akzent || '');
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
  ok(!(await vis()), 'Hauptbereich Mehr: keine Zurück-Taste (P2, 24.12.2026)');
  await p.goBack(); await p.waitForTimeout(250); ok(await hash() === '#umsaetze', 'Zurück (Geste): eine Seite zurück (Mehr → Umsätze)');
  await p.goBack(); await p.waitForTimeout(300); ok(await hash() === '#heute', 'Browser-/Android-Zurück: Umsätze → Heute');
  ok(!(await vis()), 'wieder am Anfang: keine Zurück-Taste');
  await tab('mehr'); await p.click('a[href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  ok((await backTxt()).includes('Mehr'), 'Einstellungen: Zurück-Taste sagt „Mehr“');
  await backBtn(); ok(await hash() === '#mehr', 'Zurück-Taste: Einstellungen → Mehr');
  ok(!(await vis()), 'Mehr (Hauptbereich): keine Zurück-Taste');
  await p.goto(url + '#umsaetze'); await p.waitForTimeout(500);
  ok(!(await vis()), 'Direkt auf Umsätze geöffnet: keine Zurück-Taste (Hauptbereich)');

  // --- Wischen zwischen Bereichen
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  await swipe(300, 80); ok(await hash() === '#planen', 'Heute: nach links wischen → Planen');
  // The calendar moves vertically with the date and layout; target its actual gesture surface.
  const cal=p.frameLocator('iframe.lo-frame').locator('section.kal[data-noswipe]'); await cal.scrollIntoViewIfNeeded();
  const cr=await cal.boundingBox(); if(!cr)throw Error('Kalender nicht sichtbar');
  const cy=Math.min(cr.y+cr.height-15,Math.max(cr.y+15,cr.y+cr.height/2));
  if(!await cal.evaluate(e=>{const r=e.getBoundingClientRect();return !!e.ownerDocument.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('section.kal[data-noswipe]')}))throw Error('Wischstart liegt nicht auf Kalender');
  await swipe(80, 300, cy); ok(await hash() === '#planen', 'Planen: Wischen auf dem Kalender wechselt nicht den Bereich');
  await cal.evaluate(e=>e.ownerDocument.defaultView.scrollTo(0,0)); await p.evaluate(()=>window.scrollTo(0,0)); await p.waitForTimeout(150); await swipe(80, 300, 200); ok(await hash() === '#heute', 'Planen (Rahmen): nach rechts wischen → Heute');
  await tab('umsaetze'); await p.evaluate(() => window.scrollTo(0, 0));
  // Swipe on the new transaction summary, not the intentionally excluded filter controls.
  const net = p.locator('.cp-tx-net');
  await net.scrollIntoViewIfNeeded();
  const nr = await net.boundingBox(); if (!nr) throw Error('Monatsbilanz nicht sichtbar');
  const ny = nr.y + nr.height / 2;
  const allowed = await p.evaluate(y => {
    const e = document.elementFromPoint(300, y);
    return !!e?.closest('.cp-tx-net');
  }, ny);
  ok(allowed, 'Wischstart liegt auf Monatsbilanz');
  await swipe(300, 80, ny); ok(await hash() === '#mehr', 'Umsätze: nach links → Mehr');
  // The filters remain protected: a horizontal gesture must not change the page.
  await tab('umsaetze');
  const filter = p.locator('.cp-transactions .filters');
  await filter.scrollIntoViewIfNeeded();
  const fr = await filter.boundingBox(); if (!fr) throw Error('Filter nicht sichtbar');
  const fy = fr.y + fr.height / 2;
  ok(await p.evaluate(y => !!document.elementFromPoint(300, y)?.closest('.filters'), fy), 'Wischstart liegt auf Filter');
  await swipe(300, 80, fy); ok(await hash() === '#umsaetze', 'Filter-Geste wechselt nicht den Bereich');
  await tab('mehr'); await p.evaluate(() => window.scrollTo(0, 0));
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
  await p.focus('#addBtn'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(await p.isVisible('#sheetBody .cp-sheet-close') || await p.isVisible('#sheetBody [data-close]'), 'Sichtbare Dialog-Schließaktion');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.evaluate(()=>document.activeElement?.id==='addBtn'), 'Fokus kehrt zum Auslöser zurück');


  // --- Kopf: Zahnrad und Seitenname
  ok(await p.isVisible('#setBtn'), 'Zahnrad oben sichtbar');
  await p.click('#setBtn'); await p.waitForTimeout(300); ok(await hash() === '#mehr/einstellungen', 'Zahnrad öffnet Einstellungen');
  await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(400);
  ok((await p.innerText('.top-in > b')).includes('Einstellungen'), 'Beim Scrollen steht der Seitenname oben');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
  if (await p.evaluate(() => document.documentElement.dataset.kernstamm === '1')) ok((await p.innerText('.top-in > b')) === 'Einstellungen', 'Kopf (fest): Seitenname steht immer oben (Dev-Patch 99zh)');
  else ok((await p.innerText('.top-in > b')) === 'CentPilot', 'Oben wieder „CentPilot“');

  // --- Neue Einstellungen
  const ger = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.geraet') || '{}'), KEY);
  const sw = async n => { await p.evaluate(n => document.querySelector(`[data-set=${n}]`).click(), n); await p.waitForTimeout(200); };
  const pick = async (n, v) => { await p.evaluate(([n, v]) => document.querySelector(`[data-set=${n}][value="${v}"]`).click(), [n, v]); await p.waitForTimeout(200); };
  const openGrp = async g => { await p.goto(url+'#mehr/einstellungen'); if(!await p.locator('.set-nav-link[data-grp="'+g+'"]').isVisible())await p.locator('.set-advanced > summary').click(); await p.locator('.set-nav-link[data-grp="'+g+'"]').click(); await p.waitForSelector('#view[data-settings-page="'+g+'"]'); };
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
  ok(await p.evaluate(standard => (document.documentElement.dataset.akzent || '') === standard && !document.documentElement.classList.contains('tab-ohne-text') && !document.documentElement.classList.contains('wenig-bewegung'), standardAkzent), 'Auf Standard zurücksetzen: alles wieder normal');
  await openGrp('bedienung'); await p.click('[data-act=setMehr]'); await p.waitForTimeout(300);
  ok(await hash() === '#mehr' && await p.isVisible('.mk-btn >> text=Fertig'), 'Link „Mehr-Kacheln anpassen“ öffnet Mehr im Anpassen-Modus');
  await p.click('.mk-btn'); await p.waitForTimeout(200);
  // --- Dev-Patch 99m: Schnellmenü (+ lange drücken), Bereiche merken Scroll-Position
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const bb = await p.$eval('#addBtn', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(bb[0], bb[1]); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(300);
  ok(await p.isVisible('#sheetBody .schnell') && (await p.$$('#sheetBody [data-schnell]')).length === 7, '+ lange drücken: Schnellmenü mit 7 Möglichkeiten');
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
  // --- Dev-Patch 99o: Beträge verbergen, Leiste, Uhrzeit-Farbschema, Tastatur
  await p.evaluate(k => localStorage.setItem(k + '.geraet', JSON.stringify({ verbergen: true })), KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(700);
  const blur = await p.evaluate(() => { const e = document.querySelector('#view .eur'); return e ? getComputedStyle(e).filter : ''; });
  ok(/blur/.test(blur) && (await p.$$('#view .eur')).length >= 3, 'Beträge verbergen: Beträge unscharf (' + (await p.$$('#view .eur')).length + ')');
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length > 0, KEY), '… Daten unverändert');
  const h0 = await hash(); await p.click('#view .eur >> nth=0'); await p.waitForTimeout(250);
  ok(await hash() === h0 && await p.evaluate(() => document.querySelector('#view .eur.zeigen') && getComputedStyle(document.querySelector('#view .eur.zeigen')).filter === 'none'), 'Antippen zeigt den Betrag, ohne die Seite zu wechseln');
  await p.keyboard.press('v'); await p.waitForTimeout(300);
  ok(!(await ger()).verbergen && !(await p.$('#view .eur')), 'Taste V: Beträge wieder sichtbar');
  await p.evaluate(k => localStorage.setItem(k + '.geraet', JSON.stringify({ tabPlanen: false, tabKi: false })), KEY); await p.reload(); await p.waitForTimeout(500);
  if (await p.evaluate(() => document.documentElement.dataset.kernstamm === '1')) { // Dev-Patch 99zh: Leiste ist fest
    ok(await p.isVisible('.tabs a[data-v=planen]') && await p.isVisible('.tabs a[data-v=ki]') && await p.isVisible('.tabs a[data-v=umsaetze]'), 'Leiste ist fest: alte Einstellung „Planen/KI ausblenden“ wird ignoriert');
    await swipe(300, 80); ok(await hash() === '#planen', 'Wischen: Heute → Planen, nichts wird übersprungen');
    await p.keyboard.press('5'); await p.waitForTimeout(300); ok(await hash() === '#mehr', 'Taste 5 = fünfter Bereich (Mehr)');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok(await hash() === '#planen', 'Esc = zurück');
  } else {
  ok(await p.isHidden('.tabs a[data-v=planen]') && await p.isHidden('.tabs a[data-v=ki]') && await p.isVisible('.tabs a[data-v=umsaetze]'), 'Leiste: Planen und KI ausgeblendet');
  await swipe(300, 80); ok(await hash() === '#umsaetze', 'Wischen überspringt ausgeblendete Bereiche (Heute → Umsätze)');
  await p.keyboard.press('3'); await p.waitForTimeout(300); ok(await hash() === '#mehr', 'Taste 3 = dritter sichtbarer Bereich (Mehr)');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok(await hash() === '#umsaetze', 'Esc = zurück');
  }
  await p.keyboard.press(','); await p.waitForTimeout(300); ok(await hash() === '#mehr/einstellungen', 'Taste , = Einstellungen');
  await p.keyboard.press('/'); await p.waitForTimeout(300); ok(!(await p.isHidden('#sheet')), 'Taste / = Suche');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.isHidden('#sheet'), 'Esc schließt das Fenster');
  const std = await p.evaluate(() => new Date().getHours());
  await p.evaluate(([k, h]) => localStorage.setItem(k + '.geraet', JSON.stringify({ theme: 'zeit', dunkelVon: h, dunkelBis: (h + 1) % 24 })), [KEY, std]); await p.reload(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'Uhrzeit: jetzt im Dunkel-Fenster = dunkel');
  await p.evaluate(([k, h]) => localStorage.setItem(k + '.geraet', JSON.stringify({ theme: 'zeit', dunkelVon: (h + 1) % 24, dunkelBis: (h + 2) % 24 })), [KEY, std]); await p.reload(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.documentElement.dataset.theme === 'light'), 'Uhrzeit: außerhalb = hell');
  await openGrp('anzeige');
  ok(await p.isVisible('[data-set=dunkelVon]'), 'Einstellung zeigt Dunkel von bis');
  await p.evaluate(k => localStorage.removeItem(k + '.geraet'), KEY);
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Bedienung ok');
  process.exit(fails ? 1 : 0);
})();
