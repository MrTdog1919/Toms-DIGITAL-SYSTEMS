// Lücken zu Finanzguru (Dev-Patch 80): mehr Banken beim CSV-Import, Auto-Kategorien, Abo-Erkennung,
// Vertragswecker, Statistik. Nur fiktive Beispieldaten.
//   node tests/finanzguru-test.js                                  → Rechenkern
//   node tests/finanzguru-test.js http://localhost:8000/dev/ [Key] → zusätzlich im Browser (Playwright)
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const coreFile = ['core.js', 'dev/core.js'].map(f => path.join(root, f)).find(f => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('function contractAlerts('));
if (!coreFile) { console.log('FEHLER Patch 80 nicht gefunden'); process.exit(1); }
const MP = require(coreFile);
const imp = csv => { const p = MP.parseCSV(csv); return MP.toTx(p, p.map); };

// 1) CSV-Import
let r = imp('Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-11-03 10:12:00,2026-11-03 10:12:05,REWE Markt,-12.50,0.00,EUR,COMPLETED,0\nCARD_PAYMENT,Current,2026-11-04 10:00:00,2026-11-04 10:00:01,Shop X,-30.00,0.00,EUR,DECLINED,0\nTOPUP,Current,2026-11-05 09:00:00,2026-11-05 09:00:01,Apple Pay Top-Up,100.00,0.00,EUR,COMPLETED,0');
ok(r.ok.length === 2 && r.ok[0].payee === 'REWE Markt' && r.ok[0].amount === -12.5 && r.ok[0].date === '2026-11-03', 'Revolut: Datum, Empfänger, Betrag erkannt');
ok(r.bad.length === 1, 'Revolut: abgelehnte Zahlung wird nicht übernommen');
r = imp('"Booking Date","Value Date","Partner Name","Partner Iban","Type","Payment Reference","Account Name","Amount (EUR)"\n"2026-11-02","2026-11-02","Spotify AB","","Debit Transfer","Premium","Haupt","-11.99"');
ok(r.ok.length === 1 && r.ok[0].payee === 'Spotify AB' && r.ok[0].purpose === 'Premium' && r.ok[0].amount === -11.99, 'N26: englische Spalten erkannt');
r = imp('Buchungstag;Valuta;Zahlungsempfänger;Vorgang/Verwendungszweck;Währung;Umsatz;Soll/Haben\n02.11.2026;02.11.2026;Hausverwaltung Beispiel;MIETE;EUR;750,00;S\n01.11.2026;01.11.2026;Arbeitgeber Muster GmbH;LOHN;EUR;2.400,00;H');
ok(r.ok.length === 2 && r.ok[0].amount === -750 && r.ok[1].amount === 2400 && r.ok[0].purpose === 'MIETE', 'Volksbank: Soll/Haben ergibt das Vorzeichen');
r = imp('"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";\n"03.11.2026";"03.11.2026";"Lastschrift";"Auftraggeber: NETFLIX.COM Buchungstext: Netflix Abo";"-13,99";');
ok(r.ok.length === 1 && r.ok[0].payee === 'NETFLIX.COM' && r.ok[0].purpose === 'Netflix Abo', 'comdirect: Empfänger aus dem Buchungstext');
r = imp('"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)"\n"01.11.26";"01.11.26";"Gebucht";"Arbeitgeber Muster GmbH";"Max Muster";"Gehalt";"Eingang";"";"2.400,00"\n"02.11.26";"02.11.26";"Gebucht";"Max Muster";"REWE Markt";"Einkauf";"Ausgang";"";"-20,00"');
ok(r.ok[0].payee === 'Arbeitgeber Muster GmbH' && r.ok[1].payee === 'REWE Markt', 'DKB: bei Geldeingang zählt der Absender');
r = imp('Buchungstag;Verwendungszweck;Betrag\n01.11.2026;Test;-1.200');
ok(r.ok[0].amount === -1200, 'Alter Fall bleibt: 1.200 = tausendzweihundert');

// 2) Auto-Kategorien
const s = MP.emptyState();
const cat = (payee, amount, extra) => MP.classify(s, { payee, purpose: 'Kartenzahlung', amount, ...(extra || {}) }).cat;
ok(cat('LIEFERANDO.DE', -20) === 'Essen gehen' && cat('McDonalds 1234', -8) === 'Essen gehen', 'Händler-Katalog: Lieferando, McDonalds → Essen gehen');
ok(cat('IKEA Deutschland', -80) === 'Shopping' && cat('H&M', -30) === 'Kleidung' && cat('JET Tankstelle', -50) === 'Mobilität', 'IKEA, H&M, Tankstelle richtig');
ok(cat('Apotheke am Markt', -10) === 'Gesundheit', 'Apotheke → Gesundheit');
ok(cat('Unbekannter Laden', -10) === 'Unkategorisiert', 'Unbekannt bleibt „Unkategorisiert“');
ok(cat('Familienkasse', 250) === 'Zuschuss' && cat('IKEA Deutschland', 30) === 'Sonstige Einnahmen', 'Einnahme-Kategorien nur bei Geldeingang');
ok(cat('IKEA Deutschland', -80, { ownCat: 'Wohnen' }) === 'Wohnen', 'Eigene Auswahl hat Vorrang');
s.rules.push({ word: 'IKEA', cat: 'Freizeit', ref: '' });
ok(cat('IKEA Deutschland', -80) === 'Freizeit', 'Eigene Regel hat Vorrang vor dem Katalog');

// 3) Erkennung: Miete trotz Standard-Regel „MIETE“ vorgeschlagen
const e = MP.emptyState(); e.settings.testDate = '2026-12-07';
['07', '08', '09', '10', '11'].forEach((m, i) => e.tx.push({ id: 'm' + i, date: `2026-${m}-03`, payee: 'Hausverwaltung Beispiel', purpose: 'MIETE ' + m, amount: -700, ownCat: '', ownRef: '', note: '' }));
ok(MP.detectRecurring(e).some(d => d.amount === 700 && d.interval === 1), 'Erkennung: Miete wird vorgeschlagen, obwohl die Standard-Regel einen Bezug setzt');

// 4) Vertragswecker
const v = MP.emptyState(); v.settings.testDate = '2026-12-07';
v.recurring = [
  { id: 'a', name: 'Handyvertrag', type: 'Fixkosten', cat: 'Kommunikation', amount: 20, interval: 1, first: '2025-03-01', cancelled: '', endDate: '2027-02-28', notice: 3 },
  { id: 'b', name: 'Fitnessstudio', type: 'Abo', cat: 'Fitness', amount: 30, interval: 1, first: '2025-01-01', cancelled: '', endDate: '2027-01-10', notice: 1 },
  { id: 'c', name: 'Strom', type: 'Fixkosten', cat: 'Energie', amount: 80, interval: 1, first: '2025-01-01', cancelled: '', endDate: '2027-12-31', notice: 1 },
  { id: 'd', name: 'Alt', type: 'Abo', cat: 'Fitness', amount: 10, interval: 1, first: '2025-01-01', cancelled: '2026-12-31', endDate: '2027-01-01', notice: 1 },
];
const al = MP.contractAlerts(v);
const A = n => al.find(x => x.name === n);
ok(A('Handyvertrag') && A('Handyvertrag').missed && !A('Handyvertrag').soon, 'Handy: Frist (28.11.) verpasst erkannt');
ok(A('Fitnessstudio') && A('Fitnessstudio').soon && A('Fitnessstudio').deadline === '2026-12-10' && A('Fitnessstudio').left === 3 && A('Fitnessstudio').lvl === 'bad', 'Fitness: bis 10.12. kündigen, in 3 Tagen, rot');
ok(A('Strom') && !A('Strom').soon, 'Strom: noch lange hin, keine Erinnerung');
ok(!A('Alt'), 'Gekündigte Verträge: keine Erinnerung');

// 5) Statistik
const d = MP.demoState();
const C = MP.compute(d); const st = MP.stats(d, C);
const last = st.months[st.months.length - 1], m = C.months[C.months.length - 1];
ok(Math.abs(last.out - m.exp) < 0.01 && Math.abs(last.in - m.inc) < 0.01, 'Statistik: Monatssummen = Rechenkern');
ok(st.free.income === 2400 && st.free.free === Math.round((2400 - C.forecast.monthlyFixed - st.free.rates) * 100) / 100, 'Frei verfügbar = Einnahmen − Fixkosten − Raten');
ok(st.cats.length && st.cats.every(c => Number.isFinite(c.now) && Number.isFinite(c.avg)), 'Kategorien-Vergleich ohne Rechenfehler');
ok(st.top.length > 0 && st.top[0].sum >= st.top[st.top.length - 1].sum, 'Top-Händler sortiert');
ok(Number.isFinite(st.avgToDay) && st.day === 15, 'Vergleich bis zum gleichen Tag');
const st0 = MP.stats(MP.emptyState());
ok(st0.months.length >= 1 && st0.top.length === 0 && st0.free.free === 0, 'Leerer Stand: Statistik ohne Fehler');

// ---------- Browser ----------
const url = process.argv[2];
if (!url) { console.log(fails ? `${fails} FEHLER` : 'Alles ok (Rechenkern)'); process.exit(fails ? 1 : 0); }
const KEY = process.argv[3] || 'centpilot.dev.v1';
(async () => {
  const { chromium, devices } = require('playwright');
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', x => x.abort()); await ctx.route('**/*duckduckgo.com/**', x => x.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', x => errs.push(x.message)); p.on('console', x => { if (x.type() === 'error' && !/Failed to load resource/.test(x.text())) errs.push(x.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.viewChosen = true;
    s.settings.testDate = ''; s.recurring.find(r => r.name === 'Handyvertrag').endDate = MP.addMonths(MP.addDays(MP.localToday(), 10), 1); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  const dl = await p.evaluate(() => MP.addDays(MP.localToday(), 10).split('-').reverse().join('.'));
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const txt = await p.evaluate(() => document.querySelector('#view').textContent);
  ok(txt.includes('Handyvertrag: bis ' + dl + ' kündigen'), 'Zu erledigen: Vertragswecker meldet „Handyvertrag: bis ' + dl + ' kündigen“');
  await p.evaluate(() => { location.hash = '#mehr'; }); await p.waitForTimeout(300);
  ok(await p.isVisible('.tile[href="#mehr/statistik"], .mk-weitere a[href="#mehr/statistik"]'), 'Mehr: Statistik (Kachel oder unter „Weitere“)');
  await p.click('.tile[href="#mehr/statistik"], .mk-weitere a[href="#mehr/statistik"]'); await p.waitForTimeout(300);
  const sv = await p.innerText('#view');
  ok(/Statistik/.test(sv) && /Frei verfügbar/.test(sv) && /Kategorien diesen Monat/.test(sv), 'Statistik-Seite zeigt Hauptaussage, frei verfügbar, Kategorien');
  ok(!/NaN|undefined|Infinity/.test(sv), 'Statistik ohne NaN/undefined');
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  ok(h <= 2200, 'Statistik nicht zu lang (' + h + ' px)');
  await p.evaluate(() => { location.hash = '#mehr/recurring'; }); await p.waitForTimeout(300);
  ok((await p.innerText('#view')).includes('kündigen bis ' + dl), 'Liste zeigt „kündigen bis ' + dl + '“');
  await p.click('#view .li:has-text("Netflix")'); await p.waitForTimeout(300);
  ok(await p.isVisible('input[name=endDate]') && await p.isVisible('select[name=notice]'), 'Formular: Vertrag läuft bis + Kündigungsfrist');
  await p.fill('input[name=endDate]', '2027-06-30'); await p.selectOption('select[name=notice]', '3');
  await p.click('#entForm button.btn:not(.sec):not(.dang)'); await p.waitForTimeout(400);
  const nf = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).recurring.find(r => r.name === 'Netflix'), KEY);
  ok(nf && nf.endDate === '2027-06-30' && nf.notice === 3, 'Vertragsende und Frist gespeichert (Zahl)');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Alles ok');
  process.exit(fails ? 1 : 0);
})();
