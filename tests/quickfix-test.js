// Schnell-Fixes aus dem Prüfbericht (Playwright): node tests/quickfix-test.js http://localhost:8000/dev/ [localStorage-Key]
// Hinweis und Kaufcheck ohne Fixkosten, Entwurf bleibt erhalten, Rückgängig nach dem Löschen, Betrag „1.200“.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  // Neu eingerichtet: nur Kontostand, keine Fixkosten
  await p.evaluate(k => { const s = MP.emptyState(); s.welcome = false; s.betaOk = true; s.settings.viewChosen = true; s.settings.startBalance = 900; s.settings.startDate = MP.localToday(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  // Leerer Start: genau eine Frage statt einer Zahl, die nicht stimmen kann
  let v = await p.innerText('#view');
  ok(v.includes('Was geht jeden Monat fest ab?') && !/Kontoauszug importieren/.test(v) && !/Alles\s+gut/.test(v), 'Leerer Start: nur die Frage nach den Fixkosten');
  await p.click('[data-act=startWeg]'); await p.waitForTimeout(300); v = await p.innerText('#view');
  ok(v.includes('Noch ohne Fixkosten') && !/Alles\s+gut/.test(v) && await p.isVisible('.say a[href="#mehr/recurring"]'), 'Ohne Fixkosten: Hinweis statt „Alles gut“');

  // Kaufcheck ohne Fixkosten (v0.38.4): kein „Ja“, sondern „Noch unklar“ mit Weg zu den Fixkosten; danach die echte Antwort zum selben Preis
  await p.fill('#price', '50'); v = await p.innerText('#verdict');
  ok(/^Noch unklar/.test(v) && !/pro Tag/.test(v) && !(await p.$('#verdict .ja')), 'Kaufcheck ohne Fixkosten: „Noch unklar“ statt „Ja“, ohne Betrag pro Tag');
  ok(await p.isVisible('#verdict [data-act=bought]'), 'Kaufcheck ohne Fixkosten: Kauf lässt sich trotzdem eintragen');
  await p.fill('#price', '5000'); ok(/^Nein/.test(await p.innerText('#verdict')), 'Kaufcheck ohne Fixkosten: „Nein“ bleibt „Nein“');
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.wishlist = [{ id: 'w1', what: 'Kopfhörer', price: 50, ts: Date.now() }]; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(600); await p.$eval('[data-act=wishOpen]', n => n.click()); await p.waitForTimeout(300);
  ok((await p.innerText('#sheet')).includes('Noch unklar, Fixkosten fehlen'), 'Merkliste ohne Fixkosten: gleiche Antwort');
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.wishlist = []; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await p.reload(); await p.waitForTimeout(600);
  await p.fill('#price', '50'); await p.click('#verdict [data-act=entNew]'); await p.waitForTimeout(300);
  await p.fill('#entForm [name=name]', 'Miete'); await p.fill('#entForm [name=amount]', '300'); await p.click('#entForm .acts button.btn:not(.dang)'); await p.waitForTimeout(400);
  await p.goto(url + '#heute'); await p.waitForTimeout(400);
  ok(await p.inputValue('#price') === '50' && /^(Ja|Knapp)/.test(await p.innerText('#verdict')), 'Nach dem Eintragen: klare Antwort zum selben Preis');
  await p.fill('#price', '');

  // „+“ macht beim Runterscrollen Platz und kommt beim Hochscrollen zurück
  const weg = () => p.evaluate(() => document.querySelector('#addBtn').classList.contains('weg'));
  await p.evaluate(() => { document.querySelector('#view').style.minHeight = '3000px'; window.scrollTo(0, 0); }); await p.waitForTimeout(100);
  await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(250); ok(!(await weg()), 'Springt die App selbst nach unten, bleibt „+“ da');
  const rad = y => p.evaluate(n => { dispatchEvent(new WheelEvent('wheel')); window.scrollTo(0, n); }, y);
  await rad(900); await p.waitForTimeout(250); const unten = await weg();
  await rad(600); await p.waitForTimeout(250); ok(unten && !(await weg()), '„+“ verschwindet beim Runterscrollen, kommt beim Hochscrollen zurück');
  await p.evaluate(() => { document.querySelector('#view').style.minHeight = ''; window.scrollTo(0, 0); }); await p.waitForTimeout(100);

  // Kaufcheck 1.200
  ok(await p.evaluate(() => MP.parseAmount('1.200') === 1200), 'Betrag „1.200“ = 1.200 €');

  // Entwurf behalten
  await p.click('#addBtn'); await p.waitForTimeout(300);
  await p.fill('input[name=amount]', '23,50'); await p.fill('input[name=payee]', 'Drogerie');
  await p.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(300);
  await p.click('#addBtn'); await p.waitForTimeout(300);
  ok(await p.inputValue('input[name=amount]') === '23,50' && await p.inputValue('input[name=payee]') === 'Drogerie', 'Entwurf ist nach versehentlichem Schließen wieder da');
  await p.click('#txForm .acts button.btn:not(.dang)'); await p.waitForTimeout(400);
  await p.click('#addBtn'); await p.waitForTimeout(300);
  ok(await p.inputValue('input[name=amount]') === '', 'Nach dem Speichern startet ein leeres Formular');
  await p.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(300);

  // Löschen mit Rückgängig
  const n0 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length, KEY);
  await p.evaluate(() => { location.hash = '#umsaetze'; }); await p.waitForTimeout(400);
  await p.click('#view [data-act=tx] >> nth=0').catch(() => p.click('#view .li >> nth=0')); await p.waitForTimeout(300);
  await p.click('#sheet [data-del]'); await p.click('#sheet [data-del]'); await p.waitForTimeout(400);
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length, KEY) === n0 - 1, 'Löschen entfernt den Eintrag');
  ok(await p.isVisible('#toast .undo'), 'Toast bietet „Rückgängig“');
  await p.click('#toast .undo'); await p.waitForTimeout(400);
  const st = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
  ok(st.tx.length === n0 && !Object.keys(st.deleted || {}).length, 'Rückgängig stellt den Eintrag wieder her (auch für den Sync)');
  // Hinweis nach dem Löschen geht nach 2 Sekunden von selbst weg (v0.40.0), der Eintrag bleibt gelöscht
  await p.waitForTimeout(300); await p.click('#view [data-act=tx] >> nth=0').catch(() => p.click('#view .li >> nth=0')); await p.waitForTimeout(300);
  await p.click('#sheet [data-del]'); await p.click('#sheet [data-del]'); await p.waitForSelector('#toast .undo'); const t0 = Date.now();
  await p.waitForTimeout(1200); ok(await p.isVisible('#toast .undo'), 'Nach dem Löschen: „Rückgängig“ ist nach gut 1 Sekunde noch da');
  await p.waitForSelector('#toast .undo', { state: 'hidden', timeout: 4000 }).catch(() => {}); const weg2 = Date.now() - t0;
  ok(weg2 > 1700 && weg2 < 3500, `Nach dem Löschen: Hinweis ist nach etwa 2 Sekunden weg (${(weg2 / 1000).toFixed(1)} s)`);
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length, KEY) === n0 - 1, 'Danach bleibt der Eintrag gelöscht');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Schnell-Fixes ok');
  process.exit(fails ? 1 : 0);
})();
