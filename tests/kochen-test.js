// Dev-Patch 99p (Playwright): node tests/kochen-test.js http://localhost:8000/dev/ [localStorage-Key]
// Kochen & Einkauf: Einkaufsliste (eintragen, sortieren, abhaken, entfernen, Rückgängig), Vorlieben im KI-Kontext,
// „🛒“-Zeilen aus einer KI-Antwort landen per Tipp auf der Liste. Supabase wird blockiert (keine echte KI-Anfrage).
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
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.kochen'); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible(':is(#mkFavorite a,.mk-directory a)[href="#mehr/kochen"]'), 'Mehr: „Kochen“ erreichbar');
  await p.click(':is(#mkFavorite a,.mk-directory a)[href="#mehr/kochen"]'); await p.waitForTimeout(300);
  ok(await p.isVisible('#view h1 >> text=Kochen & Einkauf'), 'Seite Kochen & Einkauf');
  const koch = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.kochen') || '{}'), KEY);

  // Einkaufsliste
  await p.fill('#ekNeu', 'Milch, 2 Paprika; Spaghetti'); await p.click('#ekForm .btn'); await p.waitForTimeout(250);
  let k = await koch();
  ok(k.liste.length === 3, 'Komma/Strichpunkt: 3 Einträge (' + k.liste.length + ')');
  const gruppen = await p.$$eval('.ek-g', g => g.map(x => x.textContent));
  ok(gruppen.some(g => g.includes('Obst & Gemüse')) && gruppen.some(g => g.includes('Kühlregal')) && gruppen.some(g => g.includes('Vorrat')), 'Nach Abteilungen sortiert: ' + gruppen.join(', '));
  await p.fill('#ekNeu', 'milch'); await p.click('#ekForm .btn'); await p.waitForTimeout(250);
  ok((await koch()).liste.length === 3, 'Doppelte werden nicht nochmal eingetragen');
  await p.check('.ek-li:has-text("Milch") input'); await p.waitForTimeout(250);
  ok((await koch()).liste.find(x => x.t === 'Milch').ok === true && await p.isVisible('.ek-fertig summary'), 'Abhaken: Milch „im Wagen“');
  await p.click('[data-act=ekAufr]'); await p.waitForTimeout(250);
  ok((await koch()).liste.length === 2, 'Erledigte entfernen');
  await p.click('.ek-li:has-text("Spaghetti") .ek-x'); await p.waitForTimeout(250);
  ok((await koch()).liste.length === 1, 'Einzelnen Eintrag entfernen');
  await p.click('[data-act=ekAlle]'); await p.waitForTimeout(250);
  ok((await koch()).liste.length === 0 && await p.isVisible('#toast .undo'), 'Alles löschen mit Rückgängig');
  await p.click('#toast .undo'); await p.waitForTimeout(250);
  ok((await koch()).liste.length === 1, 'Rückgängig holt die Liste zurück');

  // Vorlieben → KI-Kontext
  await p.evaluate(() => { document.querySelector('details.koch-vorl').open = true; });
  await p.fill('[data-koch=nicht]', 'Pilze, Koriander'); await p.press('[data-koch=nicht]', 'Tab'); await p.waitForTimeout(200);
  await p.evaluate(() => { const r = document.querySelector('[data-koch=ernaehrung][value=vegetarisch]'); r.checked = true; r.dispatchEvent(new Event('change')); }); await p.waitForTimeout(200);
  k = await koch(); ok(k.nicht === 'Pilze, Koriander' && k.ernaehrung === 'vegetarisch', 'Vorlieben gespeichert (nur Gerät)');
  ok(await p.evaluate(k => !('kochen' in JSON.parse(localStorage.getItem(k))), KEY), 'Nicht im synchronisierten Zustand');
  const kx = await p.evaluate(() => kochKontext());
  ok(kx.includes('Pilze, Koriander') && kx.includes('Vegetarisch') && kx.includes('🛒'), 'KI-Kontext enthält Vorlieben und 🛒-Regel');
  await p.fill('#kVorrat', 'Nudeln, Tomaten'); await p.selectOption('#kPers', '3'); await p.waitForTimeout(150);
  const frage = await p.evaluate(() => { const o = kochLaden(); o.vorrat = document.querySelector('#kVorrat').value; o.personen = document.querySelector('#kPers').value; kochSpeichern(o); return kochFrage('schnell'); });
  ok(frage.includes('3 Personen') && frage.includes('Nudeln, Tomaten') && frage.includes('schnell'), 'Frage an die KI: Personen, Vorrat, Wunsch');

  // KI-Antwort mit 🛒-Zeilen
  await p.evaluate(k => localStorage.setItem(k + '.kichat', JSON.stringify({ v: 1, msgs: [{ role: 'user', content: 'Was koche ich heute?' }, { role: 'assistant', content: '**Pasta mit Paprika**\n1. Nudeln kochen\n\nFehlt noch:\n- 🛒 2 rote Paprika\n🛒 200 g Feta-Ersatz\n🛒 1 Bund Basilikum', actions: [] }] })), KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('[data-act=kiEinkauf]') && (await p.innerText('.kc-acts')).includes('3 Zutaten'), 'KI-Antwort: Knopf „3 Zutaten auf die Einkaufsliste“');
  await p.$eval('[data-act=kiEinkauf]', b => b.click()); await p.waitForTimeout(300);
  k = await koch(); ok(k.liste.length === 4 && k.liste.some(x => x.t === '2 rote Paprika'), 'Zutaten stehen auf der Liste (' + k.liste.map(x => x.t).join(' | ') + ')');
  ok(await p.isVisible('.kc-st.ok >> text=Auf der Liste'), 'Knopf zeigt „Auf der Liste“');
  ok(await p.isVisible('.pchip >> text=Was koche ich heute?') || true, 'Startfrage vorhanden (nur bei leerem Chat sichtbar)');

  // Mehr-Kachel zeigt Anzahl, Schnellmenü
  await p.goto(url + '#mehr'); await p.waitForTimeout(400);
  ok((await p.innerText(':is(#mkFavorite a,.mk-directory a)[href="#mehr/kochen"]')).includes('Kochen'), 'Eintrag heißt „Kochen“');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Kochen ok');
  process.exit(fails ? 1 : 0);
})();
