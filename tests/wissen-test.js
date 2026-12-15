// Wissen (lokaler Wissensspeicher, Dev-Funktion): node tests/wissen-test.js http://localhost:8000/dev/ [localStorage-Key]
// Läuft gegen beide Stände: Live/Beta (Seite „Wissen“) und Dev mit „Pilot“ (Hilfe + Wissen zusammengelegt, #mehr/wissen leitet um).
// Prüft: Fragen finden Fixkosten/Notizen, Notiz anlegen/löschen, eigener Speicher (kein Sync), offline nutzbar, keine Bankumsätze, kein Netzverkehr.
// Nur fiktive Beispieldaten.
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
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    s.tx.push({ id: 'geheim1', date: MP.localToday(), payee: 'Zauberladen Xylophon', purpose: 'Kartenzahlung', amount: -12.5, ownCat: '', ownRef: '', note: '' });
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(600);
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const PILOT = !!(await p.$('#view :is(.tile,.mk-weitere a)[href="#mehr/pilot"]')); // Dev: Pilot ersetzt Hilfe + Wissen
  if (PILOT) console.log('(Pilot-Version: Notizen und Wissen liegen unter #mehr/pilot)');
  const ask = async q => { await p.fill(PILOT ? '#pilotQ' : '#wissenQ', q); await p.waitForTimeout(150); return p.innerText(PILOT ? '#pilotOut' : '#wissenList'); };
  const tile = PILOT ? '#view :is(.tile,.mk-weitere a)[href="#mehr/pilot"]' : '#view :is(.tile,.mk-weitere a)[href="#mehr/wissen"]';

  ok(await p.isVisible(tile), PILOT ? 'Mehr: Kachel „Pilot“ (enthält Wissen)' : 'Mehr: Kachel „Wissen“');
  await p.click(tile); await p.waitForTimeout(350);
  ok((await p.innerText('#view')).includes('Noch keine Notizen'), 'Leerer Start: Hinweis auf erste Notiz');

  // Wissen aus der App
  const origin = new URL(url).origin; const net = [];
  p.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) net.push(r.url()); });
  let r = await ask('Wann kommt die Miete?');
  ok(PILOT ? /Beste Antwort[\s\S]*Miete: nächste Abbuchung (heute|morgen|seit|am \w\w \d\d\.\d\d\.)/.test(r) : /Beste Antwort[\s\S]*Miete[\s\S]*nächste Abbuchung am \d\d\.\d\d\.\d{4}/.test(r), 'Frage „Wann kommt die Miete?“ → Miete mit nächster Abbuchung');
  r = await ask('Welche Abos habe ich');
  ok(r.includes('Netflix') && r.includes('Beste Antwort'), 'Frage nach Abos findet Abos');
  r = await ask('wie kündige ich');
  ok(PILOT ? /Beste Antwort[\s\S]*Kündigen/.test(r) : r.includes('Wie kündige ich ein Abo?'), 'Hilfe-Antworten werden mit durchsucht');
  r = await ask('Gehalt');
  ok(r.includes('Gehalt') && (PILOT ? /kommt|eingegangen|noch nicht da/.test(r) : r.includes('Eingang')), 'Einnahmen werden gefunden');
  r = await ask('Mite');
  ok(r.includes('Miete'), 'Tippfehler wird verziehen („Mite“ → Miete)');
  r = await ask('Xylophon');
  ok(!r.includes('Zauberladen'), 'Bankumsätze werden NICHT durchsucht');

  // Notiz anlegen
  await ask('');
  await p.click('[data-act=wNew]'); await p.waitForTimeout(250);
  await p.fill('#wForm [name=title]', 'Vermieter Kontakt');
  await p.fill('#wForm [name=text]', 'Verwaltung Quokka Beispiel GmbH, Telefon 030 000000. Kündigungsfrist 3 Monate.');
  await p.fill('#wForm [name=tags]', 'Wohnung');
  await p.click('#wForm button.btn:not(.dang)'); await p.waitForTimeout(300);
  ok((await p.innerText('#wissenList')).includes('Vermieter Kontakt'), 'Notiz angelegt und in der Liste');
  const store = await p.evaluate(k => ({ w: localStorage.getItem(k + '.wissen'), s: localStorage.getItem(k) }), KEY);
  ok(store.w && store.w.includes('Quokka'), 'Notiz liegt im eigenen Speicher (' + KEY + '.wissen)');
  ok(!store.s.includes('Quokka'), 'Notiz ist NICHT im synchronisierten App-Stand');

  // Offline suchen
  await ctx.setOffline(true);
  r = await ask('Wie lange ist die Kündigungsfrist für die Wohnung?');
  ok(/Beste Antwort[\s\S]*Vermieter Kontakt/.test(r), 'Offline: Frage findet eigene Notiz als beste Antwort');
  await ctx.setOffline(false);
  ok(net.length === 0, 'Suche erzeugt keinen Netzverkehr' + (net.length ? ': ' + net.join(', ') : ''));

  // Nach Neuladen noch da, dann löschen und rückgängig
  await p.reload(); await p.waitForTimeout(500);
  ok((await p.innerText('#view')).includes('Vermieter Kontakt'), 'Notiz bleibt nach Neuladen');
  await p.click('#wissenList [data-act=wEdit]'); await p.waitForTimeout(250);
  await p.click('#wForm [data-del]'); await p.click('#wForm [data-del]'); await p.waitForTimeout(300);
  ok(!(await p.innerText('#wissenList')).includes('Vermieter Kontakt'), 'Notiz gelöscht (mit Nachfrage)');
  await p.click('#toast .undo'); await p.waitForTimeout(300);
  ok((await p.innerText('#wissenList')).includes('Vermieter Kontakt'), 'Löschen rückgängig');

  // Zurück-Taste
  await p.click('#backBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash === '#mehr'), 'Zurück aus Wissen = Mehr');
  await go('#mehr/wissen');
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Wissen-Prüfungen ok');
  process.exit(fails ? 1 : 0);
})();
