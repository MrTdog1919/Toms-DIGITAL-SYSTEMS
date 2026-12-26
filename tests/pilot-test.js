// Pilot – lokaler Assistent (Dev-Funktion). Nur fiktive Beispieldaten.
//   node tests/pilot-test.js                                   → Rechenkern (ohne Browser): Fragen → Absicht/Zahl
//   node tests/pilot-test.js http://localhost:8000/dev/ [Key]  → zusätzlich im Browser (Playwright): Seite, Chips, Weiterleitungen, Notizen, offline
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };

// ---------- (a) Rechenkern in Node ----------
// Solange Pilot ein Dev-Patch ist, steckt er nur in dev/core.js; nach der Freigabe im Hauptordner.
require(path.join(root, 'wissen-db.js'));
const coreFile = ['core.js', 'dev/core.js'].map(f => path.join(root, f)).find(f => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('MP.pilot = '));
if (!coreFile) { console.log('FEHLER Pilot nicht gefunden (weder core.js noch dev/core.js)'); process.exit(1); }
const MP = require(coreFile);
console.log('Rechenkern: ' + path.relative(root, coreFile));
function sample() {
  const s = MP.emptyState();
  s.settings = { startBalance: 1500, startDate: '2026-10-01', buffer: 150, testDate: '2026-12-10' }; // Do 10.12.2026
  s.recurring = [['Miete', 'Fixkosten', 'Wohnen', 750, 1, '2026-01-01'], ['Strom', 'Fixkosten', 'Energie', 85, 1, '2026-01-28'], ['Netflix', 'Abo', 'Streaming & Abos', 13.99, 1, '2026-02-05'],
    ['Spotify', 'Abo', 'Streaming & Abos', 10.99, 1, '2026-01-12'], ['Amazon Prime', 'Abo', 'Streaming & Abos', 89.9, 12, '2026-07-10'], ['Handyvertrag', 'Fixkosten', 'Kommunikation', 20, 1, '2026-03-15']]
    .map(([name, type, cat, amount, interval, first], i) => ({ id: 'r' + i, name, type, cat, amount, interval, first, cancelled: '' }));
  s.incomes = [{ id: 'i1', name: 'Gehalt', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-01-15', end: '' }];
  s.debts = [{ id: 'd1', name: 'Autokredit', creditor: 'Musterbank (fiktiv)', principal: 3000, firstRate: '2026-10-01', rate: 150 }];
  s.goals = [{ id: 'g1', name: 'Urlaub', target: 1200, saved: 300, due: '2027-06-30' }];
  let n = 0; const tx = (date, payee, purpose, amount) => s.tx.push({ id: 't' + (n++), date, payee, purpose, amount, ownCat: '', ownRef: '', note: '' });
  for (const m of ['10', '11', '12']) { tx(`2026-${m}-01`, 'Hausverwaltung Beispiel', 'MIETE', -750); tx(`2026-${m}-01`, 'Musterbank AG', 'DARLEHEN 4711 RATE', -150); tx(`2026-${m}-05`, 'NETFLIX.COM', 'Netflix Abo', -13.99); }
  for (const m of ['10', '11']) { tx(`2026-${m}-15`, 'Arbeitgeber Muster GmbH', 'GEHALT', 2400); tx(`2026-${m}-28`, 'Stadtwerke Beispiel', 'STROM ABSCHLAG', -85); tx(`2026-${m}-12`, 'Spotify AB', 'SPOTIFY', -10.99); tx(`2026-${m}-15`, 'FunkNetz Mobil', 'MOBILFUNK', -20); }
  tx('2026-11-03', 'REWE Markt', 'Kartenzahlung', -60); tx('2026-11-08', 'ALDI SUED', 'Kartenzahlung', -45); tx('2026-11-20', 'KAUFLAND', 'Kartenzahlung', -80);
  tx('2026-11-12', 'AMAZON EU S.A.R.L.', 'Bestellung', -45.99); tx('2026-11-20', 'AMAZON EU S.A.R.L.', 'Bestellung', -19.99); tx('2026-12-03', 'AMAZON EU S.A.R.L.', 'Bestellung', -30);
  tx('2026-12-02', 'REWE Markt', 'Kartenzahlung', -54.3); tx('2026-12-06', 'LIDL', 'Kartenzahlung', -38.2); tx('2026-12-09', 'EDEKA Center', 'Kartenzahlung', -22);
  tx('2026-12-08', 'Pizzeria Bella', 'Kartenzahlung', -18.5); tx('2026-10-10', 'REWE Markt', 'Kartenzahlung', -70);
  return s;
}
const S = sample(), C = MP.compute(S);
const notes = [{ id: 'n1', title: 'Vermieter Kontakt', text: 'Hausverwaltung Quokka (fiktiv), Kündigungsfrist 3 Monate.', tags: 'Wohnung', mt: 1 }, { id: 'n2', title: 'Netflix Login', text: 'Konto läuft über meine Mail.', tags: 'abo', mt: 2 }];
const before = JSON.stringify(S);
const ask = (q, db) => MP.pilot.ask(q, { state: S, c: C, notes, db });
const near = (a, b) => a != null && Math.abs(a - b) < 0.006;
const CASES = [
  // [Frage, Absicht, erwartete Zahl (oder null), Zusatzprüfung]
  ['Wie viel für Lebensmittel diesen Monat?', 'ausgaben', 114.5],
  ['Was hab ich letzten Monat bei Amazon ausgegeben?', 'ausgaben', 65.98],
  ['wieviel hab ich fur lebensmitel ausgegebn', 'ausgaben', 114.5],
  ['Was habe ich im Oktober für Lebensmittel ausgegeben?', 'ausgaben', 70],
  ['Ausgaben im November', 'ausgaben', 1280.96],
  ['Was habe ich diese Woche ausgegeben?', 'ausgaben', 40.5],
  ['Wie viel hab ich gestern ausgegeben', 'ausgaben', 22],
  ['Was hab ich bei Rewe ausgegeben?', 'ausgaben', 54.3],
  ['Kann ich mir 80 € leisten?', 'leisten', 80, r => r.big === 'Ja'],
  ['kann ich mir 80,50 euro leisten', 'leisten', 80.5],
  ['Kann ich mir 3000 Euro leisten?', 'leisten', 3000, r => r.big === 'Nein' && r.tone === 'bad'],
  ['Wie viel darf ich heute ausgeben?', 'tagesbudget', MP.round2(C.daily)],
  ['Wie steht mein Monat?', 'monat', C.rest],
  ['Wie ist mein Kontostand?', 'kontostand', C.M.close],
  ['Was wird diese Woche abgebucht?', 'abbuchungen', 10.99, r => r.text.includes('Spotify')],
  ['Was wird diesen Monat noch abgebucht?', 'abbuchungen', 115.99],
  ['Was wird nächste Woche abgebucht?', 'abbuchungen', 20],
  ['Wann kommt mein Gehalt?', 'einnahme', 2400, r => r.big === 'Di 15.12.'],
  ['Wann kommt die Miete?', 'abbuchungen', 750, r => r.title.includes('01.01.')],
  ['Wann ist die nächste Rate fällig?', 'abbuchungen', 150, r => r.title.includes('Autokredit')],
  ['Welche Abos habe ich?', 'abos', 32.47],
  ['Was ist mein teuerstes Abo?', 'abos', 13.99, r => r.title.includes('Netflix')],
  ['Wie hoch sind meine Fixkosten?', 'abos', 887.47],
  ['Was kostet Netflix?', 'abos', 13.99, r => r.links.some(l => l.act === 'pKuend') && r.links.some(l => l.act === 'wEdit' && l.arg === 'n2') && r.links.some(l => l.act === 'pArt' && l.arg === 'app-abo-kuendigen')],
  ['Netflix kündigen', 'abos', 13.99, r => r.links[0].act === 'pKuend' && r.links[0].arg === '2'],
  ['Wie kündige ich ein Abo?', 'kuendigen', null, r => r.links.some(l => l.act === 'pKuend')],
  ['Wie viel Schulden habe ich noch?', 'schulden', 2550],
  ['Wann bin ich schuldenfrei?', 'schulden', 2550, r => r.big === 'Mai 2028'],
  ['Wie steht mein Sparziel?', 'sparziele', 300, r => r.big === '25 %'],
  ['Gebe ich mehr aus als im Vormonat?', 'vergleich', 58],
  ['Wie viel ist bei Lebensmitteln noch übrig?', 'topf', 335.5],
  ['Soll ich in Aktien investieren?', 'beratung', null, r => r.text.includes('Verbraucherzentrale')],
  ['Wie mache ich ein Backup?', 'wissen', null, r => r.title === 'Backup speichern' && r.links.some(l => l.href === '#mehr/daten')],
  ['Kündigungsfrist Wohnung', 'wissen', null, r => r.title === 'Vermieter Kontakt'],
  ['Was bedeutet die Ampel?', 'wissen', null],
  ['qqqxxyyzz', 'wissen', null, r => r.title.includes('weiß ich noch nichts') && r.links.some(l => l.act === 'wNew')],
];
for (const [q, intent, val, extra] of CASES) {
  let r = null, err = '';
  try { r = ask(q); } catch (e) { err = e.message; }
  const good = r && r.intent === intent && (val == null || near(r.value, val)) && (!extra || extra(r));
  ok(good, `„${q}“ → ${intent}${val != null ? ' ' + val : ''}` + (good ? '' : `  (bekommen: ${err || (r && r.intent + ' ' + r.value + ' | ' + r.title)})`));
}
ok(CASES.length >= 25, `${CASES.length} Fragen geprüft (mind. 25)`);
ok(CASES.every(([q]) => { const r = ask(q); return r.links.length <= 4 && typeof r.title === 'string' && r.title.length; }), 'Jede Antwort: ein Satz + höchstens 4 Verknüpfungen');
// Beträge und Zeitwörter
const A = MP.pilot.amountOf;
ok(A('80') === 80 && A('80,50') === 80.5 && A('80 Euro') === 80 && A('1.200 €') === 1200 && A('am 15.12. für 30 €') === 30 && A('in 30 Tagen 45 €') === 45, 'Beträge: 80 · 80,50 · 80 Euro · 1.200 € · Datum/Tage werden übersprungen');
const rg = (q, f) => MP.pilot.range(q, '2026-12-10', f) || {};
ok(rg('heute').from === '2026-12-10' && rg('diese Woche').from === '2026-12-07' && rg('diese Woche', true).to === '2026-12-13' && rg('letzten Monat').from === '2026-11-01' && rg('im März').from === '2026-03-01' && rg('im Märtz').from === '2026-03-01' && rg('nächste woche', true).from === '2026-12-14', 'Zeitwörter: heute, diese/nächste Woche, letzten Monat, Monatsnamen (auch mit Tippfehler)');
// Ohne Wissensdatenbank
let noDb = null; try { noDb = [ask('Wie mache ich ein Backup?', null), ask('Kann ich mir 80 € leisten?', null), ask('Wie kündige ich ein Abo?', null)]; } catch (e) { }
ok(noDb && noDb.every(Boolean) && noDb[1].big === 'Ja', 'Funktioniert auch ohne wissen-db.js (CP_WISSEN fehlt)');
ok(MP.pilot.ask('', { state: S, c: C }) === null && !!MP.pilot.ask('Abos', { state: S }), 'Leere Frage → nichts; ohne fertige Rechnung wird selbst gerechnet');
// Kaufcheck ohne Fixkosten (v0.38.4): kein „Ja“, dafür der Weg zum Eintragen
{
  const o = sample(); o.recurring = [];
  const r = MP.pilot.ask('Kann ich mir 20 € leisten?', { state: o, c: MP.compute(o) });
  ok(r.intent === 'leisten' && r.big === 'Noch unklar' && !/^Ja/.test(r.title) && r.links.some(l => l.act === 'entNew' && l.arg === 'recurring'), 'Leistbarkeit ohne Fixkosten: „Noch unklar“ + „Fixkosten eintragen“');
}
// Datenschutz: nichts verändert, nichts gespeichert, kein Netz
ok(JSON.stringify(S) === before, 'Daten bleiben unverändert');
const core = fs.readFileSync(coreFile, 'utf8'); const pil = core.slice(core.indexOf('MP.pilot = '));
ok(!/fetch\(|XMLHttpRequest|localStorage|sendBeacon|WebSocket|console\.log/.test(pil), 'Pilot im Rechenkern: kein Netz, kein Speicher, kein Log');
// Wissensdatenbank-Format
const db = globalThis.CP_WISSEN;
ok(db && db.v === 1 && Array.isArray(db.artikel) && db.artikel.length >= 5 && db.artikel.every(a => a.id && a.thema && a.titel && a.kurz && a.text && a.text.length <= 700 && Array.isArray(a.stichwoerter) && Array.isArray(a.fragen) && Array.isArray(a.links) && a.links.every(l => l.label && /^#/.test(l.ziel))), 'wissen-db.js: Format stimmt (id, thema, titel, kurz, text ≤ ~600, stichwoerter, fragen, links)');
ok(new Set(db.artikel.map(a => a.id)).size === db.artikel.length, 'wissen-db.js: eindeutige ids');
console.log(fails ? `\n${fails} Rechenkern-Prüfung(en) fehlgeschlagen` : '\nPilot-Rechenkern ok');

// ---------- (b) Browser ----------
const url = process.argv[2];
const KEY = process.argv[3] || 'centpilot.dev.v1';
if (!url) process.exit(fails ? 1 : 0);
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
    localStorage.removeItem(k + '.pilot'); localStorage.removeItem(k + '.wissen');
  }, KEY);
  await p.goto(url + '#mehr/pilot'); await p.reload(); await p.waitForTimeout(600);
  const origin = new URL(url).origin; const net = [];
  p.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) net.push(r.url()); });
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const card = () => p.innerText('#pilotOut');
  const askB = async q => { await p.fill('#pilotQ', q); await p.waitForTimeout(150); return card(); };

  ok(await p.isVisible('#pilotQ') && (await p.getAttribute('#pilotQ', 'placeholder')).startsWith('Frag mich etwas'), 'Seite #mehr/pilot: großes Frage-Feld „Frag mich etwas …“');
  ok((await p.$$('#view > .pchips .pchip')).length === 4, '4 Beispielfragen zum Antippen');
  ok((await p.innerText('#view')).includes('Pilot rechnet nur auf deinem Gerät. Ohne Internet.'), 'Hinweis: rechnet nur auf dem Gerät, ohne Internet');
  ok(await p.evaluate(() => typeof window.CP_WISSEN === 'object' && CP_WISSEN.artikel.length >= 5), 'wissen-db.js ist geladen');
  ok(!(await p.isVisible('details.pfaq details.faq')) && (await p.$$('details.pfaq details.faq')).length >= 10, 'Ohne Frage: „Häufige Fragen“ eingeklappt');
  ok(await p.evaluate(() => [...document.querySelectorAll('.pchip, #pilotQ')].every(e => e.getBoundingClientRect().height >= 44 && parseFloat(getComputedStyle(e).fontSize) >= 14)), 'Tippflächen ≥ 44 px, Text ≥ 14 px');

  await p.click('#view > .pchips .pchip >> text=Wie viel darf ich heute ausgeben?'); await p.waitForTimeout(250);
  let r = await card();
  ok(await p.isVisible('.pcard') && r.includes('Beste Antwort') && /\d.*€/.test(await p.innerText('.pcard .pbig')), 'Beispiel-Chip liefert eine Antwort-Karte mit großer Zahl');
  ok((await p.inputValue('#pilotQ')) === 'Wie viel darf ich heute ausgeben?', 'Chip füllt das Frage-Feld');
  ok((await p.$$('.pcard')).length === 1, 'Genau eine Antwort-Karte');

  r = await askB('Welche Abos habe ich?');
  ok(r.includes('Netflix') && r.includes('Verknüpft') && (await p.$$('#pLinks .plink')).length >= 2, 'Abos: Antwort + Verknüpfungen');
  r = await askB('Netflix kündigen');
  await p.click('#pLinks [data-act=pKuend]'); await p.waitForTimeout(250);
  ok((await p.innerText('#sheetBody')).includes('Netflix nimmt Kündigungen'), 'Verknüpfung „Netflix kündigen“ öffnet den Kündigen-Assistenten');
  await p.evaluate(() => document.querySelector('#sheet .sheet-bg').click()); await p.waitForTimeout(200);
  r = await askB('Wie mache ich ein Backup?');
  await p.click('#pLinks [data-act=pArt]'); await p.waitForTimeout(250);
  ok((await p.innerText('#sheetBody')).includes('Backup speichern'), 'Wissensartikel öffnet sich');
  await p.click('#sheet [data-close].btn'); await p.waitForTimeout(150);
  r = await askB('Was hab ich im November bei Rewe ausgegeben?');
  ok(/95,00\s€/.test(r), 'Händler + Monat: „im November bei Rewe“ → 95,00 €');
  await p.click('#pLinks [data-act=pTx]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => location.hash) === '#umsaetze' && (await p.inputValue('#txQ')) === 'rewe', '„Diese Buchungen ansehen“ öffnet Umsätze mit Filter');

  // Alte Routen leiten weiter, eine Kachel im Mehr
  await go('#mehr/hilfe');
  ok(await p.evaluate(() => location.hash) === '#mehr/pilot' && await p.isVisible('#pilotQ'), '#mehr/hilfe → #mehr/pilot');
  await go('#mehr/wissen');
  ok(await p.evaluate(() => location.hash) === '#mehr/pilot' && await p.isVisible('#pilotQ'), '#mehr/wissen → #mehr/pilot');
  await go('#mehr');
  ok(await p.isVisible(':is(.tile,.mk-weitere a)[href="#mehr/pilot"]') && !(await p.$('.tile[href="#mehr/hilfe"]')) && !(await p.$('.tile[href="#mehr/wissen"]')), 'Mehr: eine Kachel „Pilot“ statt Hilfe + Wissen');
  if (await p.$('.tile[href="#mehr/pilot"]')) ok((await p.textContent('.tile[href="#mehr/pilot"]')).includes('Fragen, Hilfe'), 'Kachel: „Pilot – Fragen, Hilfe, Notizen“'); else ok(await p.isVisible('.mk-weitere a[href="#mehr/pilot"]'), 'Pilot unter „Weitere“ (Dev-Patch 99h)');
  await p.click(':is(.tile,.mk-weitere a)[href="#mehr/pilot"]'); await p.waitForTimeout(300);
  await p.click('#backBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash) === '#mehr', 'Zurück aus Pilot = Mehr');

  // Notiz anlegen und finden
  await go('#mehr/pilot'); await askB('');
  ok((await card()).includes('Zuletzt gefragt'), 'Letzte Fragen werden angeboten');
  ok((await p.$$('#pilotOut .pchips .pchip')).length <= 3, 'Höchstens 3 letzte Fragen');
  await p.click('[data-act=wNew]'); await p.waitForTimeout(250);
  await p.fill('#wForm [name=title]', 'Vermieter Kontakt');
  await p.fill('#wForm [name=text]', 'Verwaltung Quokka Beispiel GmbH (fiktiv). Kündigungsfrist 3 Monate.');
  await p.fill('#wForm [name=tags]', 'Wohnung');
  await p.click('#wForm button.btn:not(.dang)'); await p.waitForTimeout(300);
  ok((await card()).includes('Vermieter Kontakt'), 'Notiz angelegt und sichtbar');
  ok(await p.evaluate(k => (localStorage.getItem(k + '.wissen') || '').includes('Quokka') && !localStorage.getItem(k).includes('Quokka'), KEY), 'Notiz im eigenen Speicher, nicht im Sync-Stand');
  r = await askB('Wie lange ist die Kündigungsfrist für die Wohnung?');
  ok(/Beste Antwort[\s\S]*Vermieter Kontakt/.test(r), 'Frage findet die eigene Notiz als beste Antwort');
  ok(await p.evaluate(k => !/Kartenzahlung|REWE|Hausverwaltung/i.test(localStorage.getItem(k + '.pilot') || ''), KEY), 'Gespeichert werden nur die letzten Fragen, keine Umsätze');

  // Globale Suche bietet „Pilot fragen“
  await go('#heute'); await p.click('#searchBtn'); await p.waitForTimeout(200);
  await p.fill('#gQ', 'Was wird diese Woche abgebucht?'); await p.waitForTimeout(150);
  ok(await p.isVisible('#gList .pask'), 'Suche: Eintrag „Pilot fragen: …“');
  await p.click('#gList .pask'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => location.hash) === '#mehr/pilot' && (await p.inputValue('#pilotQ')) === 'Was wird diese Woche abgebucht?' && await p.isVisible('.pcard'), '„Pilot fragen“ öffnet Pilot mit der Frage und Antwort');

  // Offline nach dem ersten Laden
  await ctx.setOffline(true);
  r = await askB('Kann ich mir 80 € leisten?');
  ok(/Beste Antwort[\s\S]*(Ja|Knapp|Nein)/.test(r), 'Offline: Leistbarkeit wird beantwortet');
  r = await askB('Wie kündige ich ein Abo?');
  ok(r.includes('Kündigen'), 'Offline: Wissen wird gefunden');
  await go('#mehr'); await go('#mehr/pilot');
  ok(await p.isVisible('#pilotQ'), 'Offline: Seite bleibt bedienbar');
  await ctx.setOffline(false);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Keine waagerechte Verschiebung');
  ok(!net.length, 'Kein Netzverkehr durch Pilot' + (net.length ? ': ' + net.join(', ') : ''));
  ok(!errs.length, 'Keine Konsolen-/JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  // Offline mit Service Worker: Neu laden ohne Netz, Pilot + Wissensdatenbank kommen aus dem Cache
  const ctx2 = await b.newContext({ ...devices['iPhone SE'] });
  await ctx2.route('**/*supabase.co/**', r => r.abort());
  const q = await ctx2.newPage(); const errs2 = []; q.on('pageerror', e => errs2.push(e.message));
  await q.goto(url); await q.waitForTimeout(300);
  await q.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  const swOk = await q.evaluate(async () => { if (!navigator.serviceWorker) return false; navigator.serviceWorker.register('sw.js').catch(() => { }); /* App registriert nur unter https */ const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 8000))]); return !!reg; });
  if (swOk) {
    await q.waitForTimeout(800);
    await ctx2.setOffline(true);
    await q.goto(url + '#mehr/pilot').catch(() => { }); await q.waitForTimeout(800);
    ok(await q.isVisible('#pilotQ').catch(() => false), 'Offline neu geladen (Service Worker): Pilot öffnet sich');
    ok(await q.evaluate(() => !!(window.CP_WISSEN && CP_WISSEN.artikel.length)).catch(() => false), 'Offline: wissen-db.js aus dem Cache');
    await ctx2.setOffline(false);
  } else ok(true, 'Service Worker nicht verfügbar – Offline-Neuladen übersprungen');
  ok(!errs2.length, 'Service-Worker-Lauf ohne JS-Fehler' + (errs2.length ? ': ' + errs2.join(' | ') : ''));
  // Ohne Wissensdatenbank (Datei fehlt): Pilot läuft weiter
  const ctx3 = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx3.route('**/*supabase.co/**', r => r.abort()); await ctx3.route('**/wissen-db.js*', r => r.abort());
  const w = await ctx3.newPage(); const errs3 = []; w.on('pageerror', e => errs3.push(e.message));
  await w.goto(url + '#mehr/pilot'); await w.waitForTimeout(500);
  await w.fill('#pilotQ', 'Wie kündige ich ein Abo?'); await w.waitForTimeout(150);
  ok(await w.evaluate(() => !window.CP_WISSEN) && await w.isVisible('.pcard') && !errs3.length, 'Ohne wissen-db.js: Pilot antwortet trotzdem, keine JS-Fehler' + (errs3.length ? ': ' + errs3.join(' | ') : ''));
  await ctx3.close();
  await b.close();
  console.log(fails ? `\n${fails} FEHLER` : '\nAlle Pilot-Prüfungen ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
