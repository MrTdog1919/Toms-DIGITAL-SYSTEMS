// Einstellungen (Dev-Funktion): node tests/einstellungen-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Seite lädt ohne Fehler, Grundansicht kurz (iPhone SE), Gruppen eingeklappt, Tippflächen/Schrift groß genug,
// Schriftgröße/Bewegung/Kontrast/Farbschema/Rot vermeiden wirken, alles überlebt Neuladen, Startseite, Löschen ohne Nachfrage,
// Rückgängig 20 s, Zurücksetzen, Suche in den Einstellungen und über die App-Suche, alter Speicherstand startet.
// Nur fiktive Beispieldaten, kein Netz (Supabase gesperrt, Logos aus).
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = (k, old) => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.tx.push({ id: 'set1', date: MP.localToday(), payee: 'Testladen', purpose: 'Kartenzahlung', amount: -9.5, ownCat: '', ownRef: '', note: '' });
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id); // kein Abzeichen-Toast, der den Rückgängig-Toast verdeckt
  if (old) s.settings = { startBalance: 700, startDate: '2026-10-01', buffer: 150, testDate: '' }; // Stand vor den neuen Einstellungen
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#mehr/einstellungen'); await p.reload(); await p.waitForTimeout(600);
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const toastTxt = () => p.evaluate(() => { const t = document.querySelector('#toast'); return t.hidden ? '' : t.textContent; });
  const html = () => p.evaluate(() => ({ cls: document.documentElement.className, theme: document.documentElement.dataset.theme || '' }));
  const ger = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.geraet') || '{}'), KEY);
  const st = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)).settings, KEY);
  const pick = (n, v) => p.click(`[data-set=${n}][value="${v}"]`);
  const openGrp = async g => {
    await go('#mehr/einstellungen');
    if (!await p.locator('.set-nav-link[data-grp="'+g+'"]').isVisible()) await p.click('.set-advanced > summary');
    await p.click('.set-nav-link[data-grp="'+g+'"]');
    await p.waitForSelector('#view[data-settings-page="'+g+'"]');
    // Wait for the navigation translation to settle before measuring CSS
    // geometry: DOMRect can return 43.999938px for a 44px layout box mid-motion.
    await p.evaluate(async () => {
      await Promise.all(document.querySelector('#view').getAnimations().map(a => a.finished.catch(() => {})));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  };

  // Grundansicht
  ok(await p.isVisible('#view h1 >> text=Einstellungen'), 'Einstellungen laden');
  ok(await p.isVisible('#setQ'), 'Suchfeld „Einstellung suchen“ oben');
  const grp = await p.$$eval('.set-nav-link:not([data-grp=konto])', d => d.map(x => ({ open: false, sum: x.querySelector('.gt small').textContent.trim() })));
  ok(await p.locator('.set-nav-link:visible').count()===5, 'Fünf wesentliche Bereiche, weitere Einstellungen eingeklappt');
  ok(await p.locator('details.setgrp:visible').count()===0, 'Alle Detailseiten bleiben auf der Uebersicht verborgen');
  ok(grp.every(g => g.sum.length > 3), 'Jede Gruppe zeigt eine Zusammenfassung');
  ok(await p.locator('.set-nav-link[data-grp=konto]').isVisible() && !await p.locator('details.set-main').isVisible(), 'Kontostand ist eine Unterseite');
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  ok(h <= 1000, `Grundansicht iPhone SE ≤ 1000 px (${h} px)`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Kein seitliches Scrollen');
  ok(await p.evaluate(() => [...document.querySelectorAll('.set-nav-link,#view > .guideLink,#setQ,#view .ew-knopf')].filter(e => e.offsetParent).every(e => { const r=e.getBoundingClientRect();return r.height>=44 && r.width>=44; })), 'Übersicht: alle Aktionen mindestens 44 px');
  // Jede eigene Unterseite: alle sichtbaren Tippflaechen und Texte weiterhin pruefen.
  const small=[], tiny=[];
  for(const g of ['anzeige','verbindungen','daten','konto','bedienung','fokus','geld','hinweise']){
    await openGrp(g);
    small.push(...await p.evaluate(() => [...document.querySelectorAll('#view .setrow:not(fieldset), #view .setseg span, #view .setgrp > summary, #view .btn, #view .set-service')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().height).filter(x => x < 44)));
    tiny.push(...await p.evaluate(() => [...document.querySelectorAll('#view *')].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14).map(e => e.textContent.trim().slice(0,30))));
  }
  ok(!small.length,'Tippflaechen mindestens 44 px'+(small.length?': '+small.join(', '):''));
  ok(!tiny.length,'Text mindestens 14 px'+(tiny.length?': '+tiny.join(' | '):''));
  await go('#mehr/einstellungen');
  await p.reload(); await p.waitForTimeout(500);

  // Schriftgröße (oben, sofort gespeichert)
  await openGrp('anzeige');
  await pick('fs', 'sehrgross'); await p.waitForTimeout(200);
  ok((await html()).cls.includes('fs-sehrgross'), 'Schriftgröße: Klasse fs-sehrgross auf <html>');
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs').trim() === '1.25' && parseFloat(getComputedStyle(document.body).zoom) === 1.25), 'Schriftgröße: CSS-Variable --fs = 1.25 wirkt');
  ok((await toastTxt()).includes('Gespeichert'), 'Sofort gespeichert mit Toast');
  ok((await ger()).fs === 'sehrgross', 'Schriftgröße liegt im Gerätespeicher (.geraet)');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.set-nav-link')].filter(e=>e.getClientRects().length).every(e => e.getBoundingClientRect().height >= 44 && parseFloat(getComputedStyle(e.querySelector('.gt small')).fontSize) >= 14)), 'Sehr groß: Einstellungsübersicht lesbar, alle Gruppen erreichbar');
  await go('#heute');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Sehr groß: Heute ohne seitliches Scrollen');
  await p.click('#addBtn'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => { const r = document.querySelector('.sheet-card').getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; }), 'Sehr groß: Eingabe-Fenster passt in den Bildschirm');
  await p.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(300);
  await go('#mehr/einstellungen');
  await openGrp('anzeige');
  await pick('fs', 'gross'); await p.waitForTimeout(150);
  ok((await html()).cls.includes('fs-gross') && !(await html()).cls.includes('fs-sehrgross'), 'Schriftgröße: Groß');

  // Anzeige: Farbschema + Kontrast
  await openGrp('anzeige');
  await pick('theme', 'dunkel'); await p.waitForTimeout(150);
  ok((await html()).theme === 'dark', 'Farbschema Dunkel: data-theme=dark');
  ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor === (document.documentElement.dataset.akzent === 'salbei' ? 'rgb(20, 35, 31)' : 'rgb(17, 19, 25)')), 'Dunkel: Hintergrund passend zur Farbwahl');
  ok(await p.evaluate(() => document.querySelector('details[data-grp=anzeige]').open), 'Gruppe bleibt nach dem Speichern offen');
  await p.click('details[data-grp=anzeige] .setrow:has([data-set=kontrast])'); await p.waitForTimeout(150);
  ok((await html()).cls.includes('kontrast'), 'Hoher Kontrast: Klasse kontrast');
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--mut').trim().toLowerCase() === (document.documentElement.dataset.akzent === 'salbei' ? '#e8f4ec' : '#d5dde6')), 'Hoher Kontrast (dunkel): hellere Nebenschrift');

  // Fokus & Ruhe
  await openGrp('fokus');
  await p.click('details[data-grp=fokus] .setrow:has([data-set=bewegung])'); await p.waitForTimeout(150);
  ok((await html()).cls.includes('wenig-bewegung'), 'Bewegung reduzieren: Klasse wenig-bewegung');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('input.sw')).transitionDuration === '0s'), 'Bewegung reduzieren: Übergänge aus');
  await p.click('details[data-grp=fokus] .setrow:has([data-set=keinRot])'); await p.waitForTimeout(150);
  ok((await html()).cls.includes('kein-rot'), 'Rot vermeiden: Klasse kein-rot');
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--red').trim().toUpperCase() === '#F2A541'), 'Rot vermeiden: Warnfarbe Orange');
  await pick('startTab', 'umsaetze'); await p.waitForTimeout(150);
  ok((await st()).startTab === 'umsaetze', 'Startseite: Umsätze gespeichert (S.settings)');

  // Hinweise & Rückgängig
  await openGrp('hinweise');
  ok(!await p.locator('[data-set=undoSec]').count(), 'Normale Dauer nicht mehr wählbar');
  await pick('loeschSec', '20'); await p.waitForTimeout(150);
  await p.click('details[data-grp=hinweise] .setrow:has([data-set=confirmDel])'); await p.waitForTimeout(150);
  let s = await st();
  ok(s.loeschSec === 20 && s.confirmDel === false, 'Rückgängig 2 s, nach Löschen 20 s und „ohne Nachfrage“ gespeichert');
  await go('#mehr/einstellungen');
  await p.locator('.set-advanced > summary').click();
  ok((await p.innerText('.set-nav-link[data-grp=hinweise]')).includes('20 s'), 'Zusammenfassung zeigt neuen Stand');

  // Neuladen: alles bleibt
  await p.reload(); await p.waitForTimeout(500);
  const hh = await html();
  ok(['fs-gross', 'kontrast', 'wenig-bewegung', 'kein-rot'].every(c => hh.cls.includes(c)) && hh.theme === 'dark', 'Nach Neuladen: Anzeige-Einstellungen wirken weiter');
  ok(await p.evaluate(() => !document.querySelector('[data-set=undoSec]') && !document.querySelector('[data-set=confirmDel]').checked && document.querySelector('[data-set=startTab][value=umsaetze]').checked), 'Nach Neuladen: Schalter zeigen gespeicherten Stand');

  // Startseite beim frischen Öffnen
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(url + '#heute'); await p2.waitForTimeout(600);
  ok(await p2.evaluate(() => location.hash) === '#umsaetze' && await p2.isVisible('#txQ'), 'Beim Öffnen startet die App mit „Umsätze“');
  // Löschen ohne Nachfrage, Rückgängig 20 s
  await p2.click('#txRows .li.tx'); await p2.waitForTimeout(400);
  await p2.click('#sheet [data-del]'); await p2.waitForTimeout(300);
  ok(await p2.isHidden('#sheet') && (await p2.innerText('#toast')).includes('Gelöscht'), 'Ohne Nachfrage: ein Tipp löscht (mit Rückgängig)');
  await p2.waitForTimeout(12000);
  ok(await p2.isVisible('#toast .undo'), 'Rückgängig nach 12 s noch da (nach Löschen 20 s eingestellt)');
  await p2.click('#toast .undo'); await p2.waitForTimeout(300);
  await p2.close();

  // Zurücksetzen der Anzeige
  await openGrp('anzeige');
  await p.click('[data-act=gerReset]'); await p.waitForTimeout(200);
  const hr = await html();
  ok(!/fs-|kontrast|wenig-bewegung|kein-rot/.test(hr.cls) && !hr.theme, 'Anzeige auf Standard: alle Klassen weg');
  const gr = await ger();
  ok(gr.fs === 'normal' && gr.theme === 'auto' && !gr.kontrast && !gr.bewegung && !gr.keinRot, 'Anzeige auf Standard: Gerätespeicher zurückgesetzt');
  ok((await st()).startTab === 'umsaetze', 'Zurücksetzen lässt Rechen-/Verhaltens-Einstellungen in Ruhe');
  ok(await p.evaluate(k => localStorage.getItem(k + '.logos') === 'aus', KEY), 'Zurücksetzen schaltet Logos nicht ungefragt ein');

  // Suche in den Einstellungen
  await go('#mehr/einstellungen');
  await p.fill('#setQ', 'kontrast'); await p.waitForTimeout(150);
  const vis = await p.evaluate(() => ({ grp: [...document.querySelectorAll('.setgrp, .setcard')].filter(e => !e.hidden).map(e => e.dataset.grp || 'karte'), open: document.querySelector('details[data-grp=anzeige]').open, row: !!document.querySelector('[data-set=kontrast]').offsetParent, theme: !!document.querySelector('[data-set=theme]').offsetParent }));
  ok(vis.grp.join() === 'anzeige' && vis.open && vis.row && !vis.theme, 'Suche „kontrast“: nur passende Einstellung, Gruppe aufgeklappt');
  await p.fill('#setQ', 'qqqzzz'); await p.waitForTimeout(150);
  ok(await p.isVisible('#setNone'), 'Suche ohne Treffer: klare Meldung');
  await p.fill('#setQ', ''); await p.waitForTimeout(150);
  ok(await p.locator('.set-nav-link:visible').count()===5 && await p.locator('details.setgrp:visible').count()===0, 'Suche leeren: Uebersicht mit allen Unterseiten wieder da');

  // App-Suche findet Einstellungen
  await go('#heute'); await p.click('#searchBtn'); await p.waitForTimeout(250);
  await p.fill('#gQ', 'Schriftgröße'); await p.waitForTimeout(200);
  ok(await p.isVisible('#gList a[href="#mehr/einstellungen/schrift"]'), 'App-Suche findet „Schriftgröße“');
  await p.click('#gList a[href="#mehr/einstellungen/schrift"]'); await p.waitForTimeout(400);
  ok((await p.inputValue('#setQ')) === 'schrift' && await p.isVisible('[data-set=fs] + span'), 'Sprung aus der App-Suche filtert die Einstellungen');
  await p.click('#searchBtn'); await p.waitForTimeout(200); await p.fill('#gQ', 'dunkelmodus'); await p.waitForTimeout(200);
  ok(await p.isVisible('#gList a[href="#mehr/einstellungen/anzeige"]'), 'App-Suche findet „Dunkelmodus“');
  await p.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(200);

  // Ruhig-Modus oben
  await go('#mehr/einstellungen');
  await openGrp('fokus');
  await p.click('.setrow:has([data-set=calm])'); await p.waitForTimeout(150);
  ok((await st()).calm === true, 'Ruhig-Modus in Fokus schaltbar');
  await go('#heute');
  ok(await p.isVisible('#view .calm'), 'Ruhig-Modus wirkt auf „Heute“');

  // Alter Speicherstand ohne neue Felder (und kaputter Gerätespeicher)
  await p.evaluate(seed, KEY);
  await p.evaluate(k => localStorage.setItem(k + '.geraet', '{"fs":"riesig","theme":42}'), KEY);
  await p.goto(url + '#mehr/einstellungen'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('#view h1 >> text=Einstellungen'), 'Alter Stand: Einstellungen öffnen');
  await p.locator('.set-advanced > summary').click();
  ok((await p.innerText('.set-nav-link[data-grp=hinweise]')).includes('Rückgängig 2 s · nach Löschen 2 s · mit Nachfrage'), 'Alter Stand: Standardwerte (2 s, nach Löschen 2 s, mit Nachfrage)');
  ok(await p.evaluate(() => document.querySelector('[data-set=fs][value=normal]').checked && document.querySelector('[data-set=startTab][value=heute]').checked), 'Alter Stand / kaputter Gerätespeicher: Normal und Heute');
  await go('#heute');
  ok(await p.isVisible('#view .hero'), 'Alter Stand: Heute lädt');

  // Systemeinstellung „Bewegung reduzieren“ wird beachtet
  const ctx2 = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx2.route('**/*supabase.co/**', r => r.abort());
  const p3 = await ctx2.newPage(); p3.on('pageerror', e => errs.push(e.message));
  await p3.goto(url); await p3.evaluate(seed, KEY); await p3.goto(url + '#mehr/einstellungen'); await p3.reload(); await p3.waitForTimeout(500);
  ok(await p3.evaluate(() => parseFloat(getComputedStyle(document.querySelector('input.sw')).transitionDuration) < 0.01), 'System „Bewegung reduzieren“: Übergänge praktisch aus');

  ok(!errs.length, 'Keine Konsolen-/JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} FEHLER` : '\nAlle Einstellungs-Prüfungen ok');
  process.exit(fails ? 1 : 0);
})();
