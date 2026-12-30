// Dev-Patch 99z (Playwright): node tests/einrichtung-test.js http://localhost:8000/dev/ [localStorage-Key]
// Einrichtungsassistent: Profil, Ziele, Überspringen, Übernehmen, Rückgängig, Wiederholen.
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
  await ctx.route('**/icons.duckduckgo.com/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  const frisch = () => p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); ['.einricht', '.geraet', '.home', '.mehr', '.logos'].forEach(x => localStorage.removeItem(k + x)); }, KEY);
  const ls = x => p.evaluate(([k, x]) => JSON.parse(localStorage.getItem(k + x) || '{}'), [KEY, x]);
  const kl = sel => p.$eval(sel, e => e.click());
  const titel = () => p.innerText('#sheetBody h2');
  await frisch(); await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);

  // Angebot auf Heute
  ok(await p.isVisible('.ew-angebot'), 'Heute: Angebot „Einrichtungsassistent“ sichtbar');
  await kl('[data-act=einrichtNein]'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('.ew-angebot')) && (await ls('.einricht')).nein === true, '„Nein danke“ blendet es aus und merkt sich das');

  // Assistent aus den Einstellungen
  await p.goto(url + '#mehr/einstellungen'); await p.reload(); await p.waitForTimeout(500);
  await p.locator('.set-advanced > summary').click();
  ok(await p.isVisible('.ew-knopf'), 'Einstellungen: Knopf „Einrichtungsassistent“');
  const mehrVorher = JSON.stringify((await ls('.mehr')).hidden); // v0.37.0: Mehr legt beim Start den aufgeräumten Stand an
  if(!await p.locator('.ew-knopf').isVisible())await p.locator('.set-advanced > summary').click(); await kl('.ew-knopf'); await p.waitForTimeout(250);
  ok((await titel()).includes('Wie soll CentPilot sein'), 'Schritt 1: Profil');
  ok(await p.isVisible('text=Schritt 1 von 7'), 'Fortschritt „Schritt 1 von 7“');
  await p.check('#ewForm input[name=profil][value=ruhig]'); await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  ok((await titel()).includes('wichtig'), 'Schritt 2: Ziele');
  await p.check('#ewForm input[name=ziele][value=sparen]'); await p.check('#ewForm input[name=ziele][value=kochen]'); await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Startseite'), 'Schritt 3: Startseite');
  ok(await p.isChecked('#ewForm input[name=calm]'), 'Profil „Ruhig“: Ruhig-Modus vorausgewählt');
  const tiles = await p.$$eval('#ewForm input[name=tiles]:checked', e => e.map(x => x.value));
  ok(['tag', 'budget', 'todo', 'goals', 'income'].every(t => tiles.includes(t)) && !tiles.includes('pots'), 'Kacheln: Profil + Ziel Sparen (' + tiles.join(',') + ')');
  await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Bereiche'), 'Schritt 4: Bereiche');
  const mods = await p.$$eval('#ewForm input[name=mods]:checked', e => e.map(x => x.value));
  ok(!mods.includes('fokus') && mods.includes('goals') && mods.includes('kochen') && !mods.includes('debts'), 'Bereiche: ' + mods.join(','));
  ok(!(await p.$('#ewForm input[name=tabKi]')) && !(await p.$('#ewForm input[name=tabPlanen]')), 'Leiste unten ist fest: keine Schalter dafür'); await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Aussehen'), 'Schritt 5: Aussehen');
  ok(await p.isChecked('#ewForm input[name=bewegung]') && await p.isChecked('#ewForm input[name=keinRot]'), 'Ruhig-Profil: Bewegung reduziert, Rot vermeiden');
  await p.click('#ewForm label:has(input[name=theme][value=dunkel])'); await p.click('#ewForm label:has(input[name=akzent][value=tuerkis])'); await p.uncheck('#ewForm input[name=logos]');
  await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Bank'), 'Schritt 6: Bank & Geräte (optional)');
  await kl('[data-ew=skip]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Zusammenfassung'), 'Schritt 7: Zusammenfassung');
  const sum = await p.innerText('.ew-sum');
  ok(/Ruhig-Modus an/.test(sum) && /Türkis/.test(sum) && /Logos aus/.test(sum), 'Zusammenfassung zeigt die Wahl');
  const vorher = (await ls('.geraet')).theme;
  ok(vorher === undefined, 'Vor „Fertig“ ist noch nichts geändert');
  await kl('[data-ew=weiter]'); await p.waitForTimeout(400);
  const g = await ls('.geraet'), h = await ls('.home'), m = await ls('.mehr');
  ok(g.theme === 'dunkel' && g.akzent === 'tuerkis' && g.bewegung === true && g.keinRot === true && g.dichte === 'luftig', 'Gerät: Design, Bewegung, Rot, Leiste, Abstände gespeichert');
  ok((await p.evaluate(k => JSON.parse(localStorage.getItem(k)).settings, KEY)).calm === true, 'Ruhig-Modus an');
  ok(h.hidden && h.hidden.includes('pots') && !h.hidden.includes('goals') && !h.items.some(i => i[0] === 'pots'), 'Startseite: Töpfe ausgeblendet, Sparziele sichtbar');
  ok(m.hidden && m.hidden.includes('debts') && !m.hidden.includes('kochen') && !m.hidden.includes('goals'), 'Mehr: Schulden aus, Kochen + Sparziele an');
  ok(await p.evaluate(k => localStorage.getItem(k + '.logos'), KEY) === 'aus', 'Firmenlogos aus');
  ok((await ls('.einricht')).fertig === true && (await ls('.einricht')).profil === 'ruhig', 'Einrichtung als erledigt gemerkt');
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'Dunkles Design sofort aktiv');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.tabs a[data-v=ki]')).display) !== 'none', 'KI-Taste unten bleibt (feste Leiste)');
  ok(await p.isVisible('#toast .undo'), '„Rückgängig“ wird angeboten');

  // Rückgängig
  await kl('#toast .undo'); await p.waitForTimeout(300);
  ok((await ls('.geraet')).theme === undefined && JSON.stringify((await ls('.mehr')).hidden) === mehrVorher && !(await ls('.einricht')).fertig, 'Rückgängig stellt alles wieder her');
  ok((await p.evaluate(k => JSON.parse(localStorage.getItem(k)).settings, KEY)).calm === false, 'Ruhig-Modus wieder aus');

  // Überspringen: alles übersprungen ändert nichts; Zurück funktioniert
  await p.evaluate(() => { location.hash = '#mehr/einstellungen'; }); await p.waitForTimeout(300);
  if(!await p.locator('.ew-knopf').isVisible())await p.locator('.set-advanced > summary').click(); await kl('.ew-knopf'); await p.waitForTimeout(200);
  for (let i = 0; i < 6; i++) { await kl('[data-ew=skip]'); await p.waitForTimeout(100); }
  ok((await titel()).includes('Zusammenfassung') && await p.isVisible('text=Es ändert sich nichts'), 'Alles überspringen: „Es ändert sich nichts“');
  await kl('[data-ew=zurueck]'); await p.waitForTimeout(150);
  ok((await titel()).includes('Bank'), 'Zurück geht einen Schritt');
  await kl('[data-ew=abbruch]'); await p.waitForTimeout(200);
  ok(await p.isHidden('#sheet'), '„Später einrichten“ schließt das Fenster');
  ok((await ls('.geraet')).theme === undefined, 'Abbruch ändert nichts');

  // Bank danach öffnen
  if(!await p.locator('.ew-knopf').isVisible())await p.locator('.set-advanced > summary').click(); await kl('.ew-knopf'); await p.waitForTimeout(200);
  await kl('[data-ew=skip]'); await kl('[data-ew=skip]'); await kl('[data-ew=skip]'); await kl('[data-ew=skip]'); await kl('[data-ew=skip]');
  ok((await titel()).includes('Bank'), 'Bank-Schritt erreicht'); await p.check('#ewForm input[name=bank]'); await kl('[data-ew=weiter]'); await p.waitForTimeout(150);
  await kl('[data-ew=weiter]'); await p.waitForTimeout(400);
  ok(/#mehr\/bank/.test(await p.evaluate(() => location.hash)), 'Danach öffnet „Sync & Bank“');

  // Erstes Einrichten nach dem Startkonto
  await p.evaluate(k => { localStorage.clear(); }, KEY); await p.goto(url); await p.reload(); await p.waitForTimeout(500);
  await kl('[data-w=setup]'); await p.waitForTimeout(200);
  await p.fill('input[name=bal]', '1200'); await p.click('#setupForm button'); await p.waitForTimeout(700);
  ok(await p.isVisible('#prForm'), 'Nach der Einrichtung: erst das Profil-Fenster'); await kl('[data-pr=spaeter]'); await p.waitForTimeout(900);
  ok(await p.isVisible('#ewForm') && (await titel()).includes('Wie soll CentPilot sein'), 'Neue Nutzer: Assistent startet nach dem Startkontostand');
  await kl('[data-ew=abbruch]'); await p.waitForTimeout(200);
  ok((await ls('.einricht')).nein === true, 'Neue Nutzer: „Später“ merkt sich das (kein Dauer-Angebot)');

  ok(errs.length === 0, 'Keine Konsolenfehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
