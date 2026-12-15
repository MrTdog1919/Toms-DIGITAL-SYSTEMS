// Simulierter Betatest mit künstlichen Personas (KEINE echten Menschen, KEINE echten Daten).
// Erzeugt N fiktive Nutzer mit unterschiedlichem Verhalten (ADHS-typisch, Studierende, Familie, Selbstständige …),
// lässt jeden davon die App-Logik durchlaufen und misst, wo es hakt.
//
//   node tools/betatest-sim.js                         → 1.000 Personas, nur Rechenkern (Sekunden)
//   node tools/betatest-sim.js --n 2000 --seed 7       → andere Anzahl / anderer Zufall
//   node tools/betatest-sim.js --url http://localhost:8000/dev/ --bn 40 --key centpilot.dev.v1
//                                                       → zusätzlich 40 Personas im echten Browser (iPhone SE)
//   --core dev/core.js (Standard) · --json datei.json (Ergebnis speichern) · --strict (Exit 1 bei Absturz/Grenzwert)
//
// Alle Zahlen sind Ergebnisse einer Simulation. Sie zeigen technische Schwachstellen, keine echte Zufriedenheit.
const path = require('path');
const fs = require('fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = k => process.argv.includes('--' + k);
const root = path.join(__dirname, '..');
const MP = require(path.resolve(root, arg('core', 'dev/core.js')));
const N = +arg('n', 1000), SEED = +arg('seed', 42);

// ---------- Zufall (wiederholbar) ----------
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(SEED);
const rnd = (a, b) => a + R() * (b - a);
const int = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(R() * a.length)];
const chance = p => R() < p;
const r2 = x => Math.round(x * 100) / 100;

// ---------- Fiktive Händler (Gattungsnamen und bekannte Ketten, keine Personen) ----------
const VAR = [ // [Empfänger, Verwendungszweck, erwartete Kategorie, Betrag von, bis]
  ['REWE Markt GmbH', 'Kartenzahlung', 'Lebensmittel', 8, 90], ['EDEKA Center', 'Kartenzahlung', 'Lebensmittel', 6, 80],
  ['LIDL Dienstleistung', 'Kartenzahlung', 'Lebensmittel', 5, 70], ['ALDI SUED', 'Kartenzahlung', 'Lebensmittel', 5, 70],
  ['NETTO Marken-Discount', 'Kartenzahlung', 'Lebensmittel', 5, 50], ['Kaufland', 'Kartenzahlung', 'Lebensmittel', 10, 90],
  ['PENNY Markt', 'Kartenzahlung', 'Lebensmittel', 4, 40], ['dm-drogerie markt', 'Kartenzahlung', 'Drogerie', 4, 40],
  ['ROSSMANN', 'Kartenzahlung', 'Drogerie', 3, 35], ['Mueller Drogerie', 'Kartenzahlung', 'Drogerie', 5, 40],
  ['ARAL Station', 'Kartenzahlung', 'Mobilität', 30, 90], ['SHELL Deutschland', 'Kartenzahlung', 'Mobilität', 30, 90],
  ['JET Tankstelle', 'Kartenzahlung', 'Mobilität', 30, 80], ['DB Vertrieb GmbH', 'Fahrkarte', 'Mobilität', 9, 120],
  ['Uber BV', 'Fahrt', 'Mobilität', 8, 35], ['FlixBus', 'Ticket', 'Mobilität', 10, 50],
  ['LIEFERANDO.DE', 'Bestellung', 'Essen gehen', 12, 45], ['McDonalds', 'Kartenzahlung', 'Essen gehen', 5, 20],
  ['Burger King', 'Kartenzahlung', 'Essen gehen', 6, 20], ['Starbucks', 'Kartenzahlung', 'Essen gehen', 4, 12],
  ['Wolt', 'Bestellung', 'Essen gehen', 14, 40], ['Pizzeria Bella', 'Kartenzahlung', 'Essen gehen', 10, 40],
  ['AMAZON EU S.A R.L.', 'Bestellung', 'Shopping', 8, 120], ['IKEA Deutschland', 'Kartenzahlung', 'Shopping', 15, 250],
  ['MediaMarkt', 'Kartenzahlung', 'Shopping', 20, 400], ['Saturn', 'Kartenzahlung', 'Shopping', 20, 300],
  ['OTTO Versand', 'Bestellung', 'Shopping', 20, 150], ['eBay', 'Kauf', 'Shopping', 5, 80],
  ['ZALANDO SE', 'Bestellung', 'Kleidung', 20, 140], ['H&M', 'Kartenzahlung', 'Kleidung', 10, 80],
  ['Primark', 'Kartenzahlung', 'Kleidung', 8, 60], ['Deichmann', 'Kartenzahlung', 'Kleidung', 20, 70],
  ['CinemaxX', 'Kartenzahlung', 'Freizeit', 9, 30], ['Steam Games', 'Kauf', 'Freizeit', 5, 70],
  ['PlayStation Store', 'Kauf', 'Freizeit', 5, 70], ['Thalia', 'Kartenzahlung', 'Freizeit', 8, 30],
  ['Apotheke am Markt', 'Kartenzahlung', 'Gesundheit', 4, 40], ['OBI Baumarkt', 'Kartenzahlung', 'Shopping', 10, 120],
  ['Hornbach', 'Kartenzahlung', 'Shopping', 10, 150], ['TEDi', 'Kartenzahlung', 'Shopping', 3, 25],
];
const SUBS = [ // [Empfänger, Zweck, Name, Typ, Kategorie, Betrag, Intervall]
  ['NETFLIX.COM', 'Netflix Abo', 'Netflix', 'Abo', 'Streaming & Abos', 13.99, 1], ['Spotify AB', 'Spotify Premium', 'Spotify', 'Abo', 'Streaming & Abos', 11.99, 1],
  ['Disney Plus', 'Disney+ Abo', 'Disney+', 'Abo', 'Streaming & Abos', 9.99, 1], ['Amazon Prime', 'Prime Mitgliedschaft', 'Amazon Prime', 'Abo', 'Streaming & Abos', 89.9, 12],
  ['DAZN Limited', 'DAZN Abo', 'DAZN', 'Abo', 'Streaming & Abos', 34.99, 1], ['Apple Services', 'iCloud+', 'Apple', 'Abo', 'Streaming & Abos', 2.99, 1],
  ['McFit GmbH', 'Mitgliedsbeitrag', 'Fitnessstudio', 'Abo', 'Fitness', 24.9, 1], ['Urban Sports Club', 'Mitgliedschaft', 'Fitnessstudio', 'Abo', 'Fitness', 49, 1],
  ['Deutsche Bahn', 'Deutschlandticket', 'Deutschlandticket', 'Abo', 'Mobilität', 58, 1], ['Microsoft', 'Microsoft 365', 'Microsoft 365', 'Abo', 'Streaming & Abos', 99, 12],
  ['Xbox Game Pass', 'Game Pass Ultimate', 'Xbox Game Pass', 'Abo', 'Streaming & Abos', 17.99, 1], ['Audible GmbH', 'Audible Abo', 'Audible', 'Abo', 'Streaming & Abos', 9.95, 1],
];
const FIX = [
  ['Hausverwaltung Beispiel', 'MIETE', 'Miete', 'Fixkosten', 'Wohnen', [350, 1400], 1], ['Stadtwerke Beispiel', 'STROM ABSCHLAG', 'Strom', 'Fixkosten', 'Energie', [35, 140], 1],
  ['FunkNetz Mobil GmbH', 'MOBILFUNK RECHNUNG', 'Handyvertrag', 'Fixkosten', 'Kommunikation', [8, 45], 1], ['Kabel Beispiel GmbH', 'Internet DSL', 'Internet', 'Fixkosten', 'Kommunikation', [25, 50], 1],
  ['Muster Versicherung AG', 'Haftpflichtversicherung', 'Haftpflicht', 'Fixkosten', 'Versicherung', [50, 90], 12], ['ARD ZDF Beitragsservice', 'Rundfunkbeitrag', 'Rundfunkbeitrag', 'Fixkosten', 'Wohnen', [55.08, 55.08], 3],
  ['Kfz Versicherung Beispiel', 'KFZ-VERSICHERUNG', 'Kfz-Versicherung', 'Fixkosten', 'Versicherung', [80, 160], 3],
];
const ARCH = [ // Persona-Typen: Anteil, Einkommen, Verhalten
  { id: 'adhs-impulsiv', share: .22, inc: [1600, 3200], impulse: .25, gap: .15, manualRec: .2, debt: .3, irregular: .1 },
  { id: 'adhs-vergesslich', share: .18, inc: [1500, 3000], impulse: .1, gap: .45, manualRec: .1, debt: .2, irregular: .1 },
  { id: 'studierend', share: .12, inc: [600, 1200], impulse: .12, gap: .2, manualRec: .2, debt: .05, irregular: .5 },
  { id: 'familie', share: .14, inc: [3000, 5500], impulse: .05, gap: .1, manualRec: .6, debt: .35, irregular: .05 },
  { id: 'selbststaendig', share: .08, inc: [1200, 6000], impulse: .08, gap: .2, manualRec: .4, debt: .2, irregular: 1 },
  { id: 'rente', share: .08, inc: [1100, 2000], impulse: .02, gap: .1, manualRec: .7, debt: .05, irregular: 0 },
  { id: 'minijob-buergergeld', share: .08, inc: [560, 1100], impulse: .08, gap: .25, manualRec: .3, debt: .25, irregular: .3 },
  { id: 'gutverdienend-planer', share: .10, inc: [3500, 7000], impulse: .03, gap: .05, manualRec: .8, debt: .1, irregular: 0 },
];
const BANKS = ['sparkasse', 'ing', 'dkb', 'comdirect', 'n26', 'revolut', 'volksbank'];
const NOW = '2026-12-07';

function makePersona(i) {
  let x = R(), a = ARCH[ARCH.length - 1];
  for (const c of ARCH) { if (x < c.share) { a = c; break; } x -= c.share; }
  const months = pick([1, 2, 3, 3, 4, 6, 6, 9, 12]);
  const income = r2(rnd(...a.inc));
  const bank = pick(BANKS);
  const p = { i, arch: a.id, bank, months, income, irregular: chance(a.irregular), tx: [], subs: [], fixed: [], contracts: [] };
  const start = MP.addMonths(MP.monthStart(NOW), -months + 1);
  // Fixkosten und Abos (wahr = was die Person wirklich hat)
  const fx = FIX.filter((f, k) => k < 3 || chance(.5));
  fx.forEach(f => { const amt = r2(rnd(...f[5])); p.fixed.push({ payee: f[0], purpose: f[1], name: f[2], type: f[3], cat: f[4], amount: f[4] === 'Wohnen' && f[2] === 'Miete' ? Math.min(amt, income * .5) : amt, iv: f[6], day: int(1, 28) }); });
  const nSubs = a.id.startsWith('adhs') ? int(2, 8) : int(0, 4);
  [...SUBS].sort(() => R() - .5).slice(0, nSubs).forEach(s => p.subs.push({ payee: s[0], purpose: s[1], name: s[2], type: s[3], cat: s[4], amount: s[5], iv: s[6], day: int(1, 28) }));
  // Verträge mit Mindestlaufzeit (für den Vertragswecker): Handy, Fitness, Strom
  [...p.fixed, ...p.subs].forEach(r => { if (/Handy|Fitness|Strom|Internet|DAZN/.test(r.name) && chance(.6)) { r.end = MP.addMonths(NOW, int(-3, 14)); r.notice = pick([1, 1, 3]); p.contracts.push(r); } });
  const T = (date, payee, purpose, amount, truth) => p.tx.push({ date, payee, purpose, amount: r2(amount), truth });
  for (let m = 0; m < months; m++) {
    const ms = MP.addMonths(start, m), dim = MP.dayNum(MP.monthEnd(ms)) - MP.dayNum(ms) + 1;
    const day = d => MP.addDays(ms, Math.min(d, dim) - 1);
    const lastDay = ms === MP.monthStart(NOW) ? +NOW.slice(8) : dim;
    // Einkommen
    if (p.irregular) { const k = int(0, 3); for (let j = 0; j < k; j++) T(day(int(1, lastDay)), 'Kunde ' + pick(['Alpha', 'Beta', 'Gamma', 'Delta']) + ' GmbH', 'Rechnung ' + int(100, 999), p.income / Math.max(1, k) * rnd(.5, 1.5), 'inc'); }
    else if (lastDay >= 1) T(day(1), a.id === 'rente' ? 'Deutsche Rentenversicherung' : 'Arbeitgeber Muster GmbH', a.id === 'rente' ? 'RENTE' : 'LOHN/GEHALT', p.income, 'inc');
    [...p.fixed, ...p.subs].forEach(r => { if ((m % r.iv) === 0 && r.day <= lastDay) T(day(r.day), r.payee, r.purpose + ' ' + (m + 1), -r.amount * (chance(.05) ? 1.1 : 1), r.type === 'Abo' ? 'abo' : 'fix'); });
    // Alltag
    const nVar = int(12, 40) * lastDay / dim;
    for (let j = 0; j < nVar; j++) { const v = pick(VAR); T(day(int(1, lastDay)), v[0] + (chance(.3) ? ' ' + int(1000, 9999) : ''), v[1], -rnd(v[3], v[4]), 'var:' + v[2]); }
    if (chance(a.impulse)) T(day(int(1, lastDay)), pick(['MediaMarkt', 'AMAZON EU S.A R.L.', 'ZALANDO SE', 'Steam Games']), 'Kartenzahlung', -rnd(150, 900), 'impulse');
    if (chance(.3)) T(day(int(1, lastDay)), 'Eigenes Konto', 'Umbuchung Spartopf', -rnd(20, 300), 'transfer');
    if (chance(.1)) T(day(int(1, lastDay)), 'PayPal Europe', 'PP.1234 Erstattung', rnd(5, 60), 'refund');
  }
  p.tx.sort((x, y) => x.date < y.date ? -1 : 1);
  return { p, a, start };
}

// ---------- Kontoauszug als CSV im Stil verschiedener Banken (Spaltennamen wie dort üblich, Inhalte fiktiv) ----------
const deDate = (d, short) => `${d.slice(8)}.${d.slice(5, 7)}.${short ? d.slice(2, 4) : d.slice(0, 4)}`;
const deAmt = (n, thou) => { const s = Math.abs(n).toFixed(2).split('.'); const int = thou ? s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') : s[0]; return (n < 0 ? '-' : '') + int + ',' + s[1]; };
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
function toCSV(p) {
  const L = p.tx;
  switch (p.bank) {
    case 'sparkasse': return ['"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"',
      ...L.map(t => [q('DE00000000000000000000'), q(deDate(t.date, true)), q(deDate(t.date, true)), q(t.amount < 0 ? 'KARTENZAHLUNG' : 'GUTSCHRIFT'), q(t.purpose), q(t.payee), q(''), q(''), q(deAmt(t.amount)), q('EUR'), q('Umsatz gebucht')].join(';'))].join('\n');
    case 'ing': return ['Umsatzanzeige;Datei erstellt am: 07.12.2026 10:00', '', 'IBAN;DE00 0000 0000 0000 0000 00', 'Kontoname;Girokonto', '', 'Buchung;Valuta;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung',
      ...L.map(t => [deDate(t.date), deDate(t.date), t.payee, t.amount < 0 ? 'Lastschrift' : 'Gutschrift', t.purpose, '0,00', 'EUR', deAmt(t.amount, true), 'EUR'].join(';'))].join('\n');
    case 'dkb': return ['"Konto";"Girokonto DE00000000000000000000"', '""', '"Kontostand vom 07.12.2026:";"1.000,00 €"', '""',
      '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"',
      ...L.map(t => [deDate(t.date, true), deDate(t.date, true), 'Gebucht', t.amount < 0 ? 'Max Muster' : t.payee, t.amount < 0 ? t.payee : 'Max Muster', t.purpose, t.amount < 0 ? 'Ausgang' : 'Eingang', '', deAmt(t.amount, true), '', '', ''].map(q).join(';'))].join('\n');
    case 'comdirect': return [';', '"Umsätze Girokonto";"Zeitraum: 365 Tage";', '', '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";',
      ...L.map(t => [deDate(t.date), deDate(t.date), t.amount < 0 ? 'Lastschrift / Belastung' : 'Gutschrift', `Auftraggeber: ${t.payee} Buchungstext: ${t.purpose}`, deAmt(t.amount, true)].map(q).join(';') + ';')].join('\n');
    case 'n26': return ['"Booking Date","Value Date","Partner Name","Partner Iban","Type","Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"',
      ...L.map(t => [t.date, t.date, t.payee, '', t.amount < 0 ? 'Debit Transfer' : 'Credit Transfer', t.purpose, 'Hauptkonto', t.amount.toFixed(2), '', '', ''].map(q).join(','))].join('\n');
    case 'revolut': return ['Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      ...L.map(t => [t.amount < 0 ? 'CARD_PAYMENT' : 'TOPUP', 'Current', t.date + ' 10:12:00', t.date + ' 10:12:05', t.payee, t.amount.toFixed(2), '0.00', 'EUR', 'COMPLETED', '0.00'].join(','))].join('\n');
    default: return ['Buchungstag;Valuta;Textschlüssel;Primanota;Zahlungsempfänger;ZahlungsempfängerKto;ZahlungsempfängerIBAN;ZahlungsempfängerBLZ;ZahlungsempfängerBIC;Vorgang/Verwendungszweck;Kundenreferenz;Währung;Umsatz;Soll/Haben',
      ...L.map(t => [deDate(t.date), deDate(t.date), '', '', t.payee, '', '', '', '', t.purpose, '', 'EUR', deAmt(Math.abs(t.amount), true), t.amount < 0 ? 'S' : 'H'].join(';'))].join('\n');
  }
}

// ---------- Ein Persona-Durchlauf (Rechenkern) ----------
const ASK = ['Wie viel kann ich heute ausgeben?', 'Welche Abos habe ich?', 'Was habe ich diesen Monat für Lebensmittel ausgegeben?', 'Kann ich mir 200 € leisten?', 'Was sollte ich wissen?', 'Wann kommt mein Gehalt?', 'Wie kündige ich ein Abo?', 'Was kostet mich Netflix im Jahr?'];
const bad = v => typeof v === 'number' && !Number.isFinite(v);
const badTxt = s => /NaN|undefined|\[object Object\]|Infinity/.test(String(s));
function runPersona({ p, a, start }) {
  const r = { arch: p.arch, bank: p.bank, crash: [], csv: {}, cat: {}, det: {}, todo: 0, ins: 0, pilotMiss: 0, warn: [] };
  const step = (name, fn) => { try { return fn(); } catch (e) { r.crash.push(name + ': ' + String(e && e.message || e).slice(0, 120)); return null; } };
  // 1) Kontoauszug importieren
  const csv = toCSV(p);
  const parsed = step('parseCSV', () => MP.parseCSV(csv));
  let imported = [];
  if (parsed) {
    const res = step('toTx', () => MP.toTx(parsed, parsed.map)) || { ok: [], bad: [] };
    const want = p.tx.length, got = res.ok.length;
    const sumW = r2(p.tx.reduce((s, t) => s + t.amount, 0)), sumG = r2(res.ok.reduce((s, t) => s + t.amount, 0));
    r.csv = { want, got, sumOk: Math.abs(sumW - sumG) < 0.05, payeeOk: res.ok.length ? res.ok.filter((t, k) => p.tx[k] && t.payee && t.payee.includes(p.tx[k].payee.split(' ')[0])).length / res.ok.length : 0 };
    imported = res.ok.map((t, k) => ({ id: 'x' + k, ...t, ownCat: '', ownRef: '', note: '', _truth: (p.tx[k] || {}).truth }));
  }
  if (!imported.length) imported = p.tx.map((t, k) => ({ id: 'x' + k, ...t, ownCat: '', ownRef: '', note: '', _truth: t.truth })); // Fallback: manuell eingetragen
  // 2) Zustand aufbauen
  const s = MP.emptyState();
  s.settings = { ...s.settings, startBalance: r2(rnd(-400, 2500)), startDate: start, buffer: pick([0, 100, 150, 300]), testDate: NOW };
  s.tx = imported;
  if (chance(a.manualRec)) s.recurring = [...p.fixed, ...p.subs].map((x, k) => ({ id: 'r' + k, name: x.name, type: x.type, cat: x.cat, amount: x.amount, interval: x.iv, first: MP.addDays(start, x.day - 1), cancelled: '', ...(x.end ? { endDate: x.end, notice: x.notice } : {}) }));
  if (!p.irregular) s.incomes = [{ id: 'i1', name: a.id === 'rente' ? 'Rente' : 'Gehalt', cat: 'Gehalt', amount: p.income, interval: 1, first: start, end: '' }];
  if (chance(a.debt)) s.debts = [{ id: 'd1', name: 'Ratenkredit', creditor: 'Musterbank (fiktiv)', principal: r2(rnd(500, 8000)), firstRate: start, rate: r2(rnd(30, 250)) }];
  if (chance(.3)) s.goals = [{ id: 'g1', name: 'Notgroschen', target: 1000, saved: r2(rnd(0, 900)), due: MP.addMonths(NOW, int(1, 12)) }];
  // 3) Rechnen
  const C = step('compute', () => MP.compute(s));
  if (C) {
    ['rest', 'daily', 'spentShare'].forEach(k => { if (bad(C[k])) r.crash.push('compute.' + k + ' nicht endlich'); });
    if (bad(C.forecast.end) || bad(C.forecast.low.bal)) r.crash.push('forecast nicht endlich');
    if (C.daily < 0) r.crash.push('Tagesbudget negativ');
    if (!['red', 'yellow', 'green'].includes(C.light)) r.crash.push('Ampel ungültig');
    if (C.rest < 0 && C.light !== 'red') r.crash.push('Minus, aber Ampel nicht rot');
    // Kategorien: Anteil richtig einsortiert (nur Alltag), Anteil „Unkategorisiert“
    const varTx = C.tx.filter(t => String(t._truth || '').startsWith('var:'));
    r.cat = { total: C.tx.filter(t => t.amount < 0 && !t.transfer).length, uncat: C.uncategorized, varOk: varTx.filter(t => t.cat === t._truth.slice(4)).length, varN: varTx.length };
    // „Zu erledigen“-Last (für ADHS: viele offene Punkte = Überforderung)
    r.todo = C.overdue.length + C.incomeLate.length + (C.uncategorized ? 1 : 0) + (C.duplicates ? 1 : 0) + C.pots.filter(x => x.share > 1).length + (C.daysSinceTx >= 7 ? 1 : 0);
    r.dups = C.duplicates; r.uncat = C.uncategorized;
    // Kaufcheck: Preis > Rest muss „nein“ sein
    const v = step('buyCheck', () => MP.buyCheck(C, Math.max(1, C.rest + 50)));
    if (v && C.rest >= 0 && v.verdict !== 'nein') r.crash.push('Kaufcheck sagt nicht nein, obwohl Geld fehlt');
    // Hinweise
    const hs = step('insights', () => MP.insights(s, C, new Set())) || [];
    r.ins = hs.length;
    if (new Set(hs.map(h => h.id)).size !== hs.length) r.crash.push('Hinweise doppelt');
    hs.forEach(h => { if (badTxt(h.t + h.s)) r.crash.push('Hinweis-Text kaputt: ' + h.t); });
    // Pilot
    ASK.forEach(qq => { const ans = step('pilot', () => MP.pilot.ask(qq, { state: s, c: C, notes: [] })); if (!ans || !ans.intent || ans.intent === 'unklar') r.pilotMiss++; if (ans && badTxt(ans.text + ans.big + ans.title)) r.crash.push('Pilot-Text kaputt: ' + qq); });
    // Erkennung Abos & Fixkosten (nur wenn nichts angelegt)
    if (!s.recurring.length) {
      const det = step('detectRecurring', () => MP.detectRecurring(s)) || [];
      const truth = [...p.subs, ...p.fixed].filter(x => p.months >= (x.iv === 1 ? 3 : 99));
      const found = truth.filter(x => det.some(d => d.amount && Math.abs(d.amount - x.amount) <= Math.max(1, x.amount * .15) && (d.key || '').length && (d.name || '').toLowerCase().slice(0, 3) && (x.payee.toLowerCase().includes((d.key || '').split(' ')[0]) || (d.name || '').toLowerCase().includes(x.name.toLowerCase().slice(0, 4)))));
      const falsePos = det.filter(d => !truth.concat(p.subs, p.fixed).some(x => Math.abs(d.amount - x.amount) <= Math.max(1, x.amount * .15)));
      r.det = { truth: truth.length, found: found.length, n: det.length, falsePos: falsePos.length };
    }
    // Vertragswecker (falls vorhanden)
    if (typeof MP.contractAlerts === 'function' && s.recurring.length) {
      const al = step('contractAlerts', () => MP.contractAlerts(s, NOW)) || [];
      const due = p.contracts.filter(x => { const dl = MP.addMonths(x.end, -x.notice); return dl >= NOW && dl <= MP.addDays(NOW, 30); });
      r.vw = { due: due.length, hit: due.filter(x => al.some(z => z.name === x.name && z.soon)).length };
    }
    // Statistik (falls vorhanden)
    if (typeof MP.stats === 'function') {
      const st = step('stats', () => MP.stats(s, C));
      if (st) { const last = st.months[st.months.length - 1], m = C.months[C.months.length - 1]; if (last && m && (Math.abs(last.out - m.exp) > 0.05)) r.crash.push('Statistik ≠ Monatssumme'); if (badTxt(JSON.stringify(st))) r.crash.push('Statistik NaN'); }
    }
    // Sync: Zusammenführen mit sich selbst darf nichts ändern
    const mg = step('mergeState', () => MP.mergeState(MP.sharedPart(s), MP.sharedPart(s)));
    if (mg && mg.tx.length !== s.tx.length) r.crash.push('Sync verliert Umsätze');
  }
  return r;
}

// ---------- Auswertung ----------
function summarize(res) {
  const n = res.length, pct = (a, b) => b ? Math.round(1000 * a / b) / 10 : 0, avg = a => a.length ? Math.round(10 * a.reduce((x, y) => x + y, 0) / a.length) / 10 : 0;
  const crashes = {}; res.forEach(r => r.crash.forEach(c => { const k = c.split(':')[0]; crashes[k] = (crashes[k] || 0) + 1; }));
  const byBank = {}; res.forEach(r => { const b = byBank[r.bank] || (byBank[r.bank] = { n: 0, rowsOk: 0, sumOk: 0, payee: 0 }); b.n++; if (r.csv.got === r.csv.want) b.rowsOk++; if (r.csv.sumOk) b.sumOk++; b.payee += r.csv.payeeOk || 0; });
  Object.values(byBank).forEach(b => { b.importOk = pct(b.sumOk, b.n); b.payeeOk = Math.round(100 * b.payee / b.n); delete b.payee; });
  const varN = res.reduce((a, r) => a + (r.cat.varN || 0), 0), varOk = res.reduce((a, r) => a + (r.cat.varOk || 0), 0);
  const out = res.reduce((a, r) => a + (r.cat.total || 0), 0), unc = res.reduce((a, r) => a + (r.cat.uncat || 0), 0);
  const dt = res.filter(r => r.det.truth != null), tr = dt.reduce((a, r) => a + r.det.truth, 0), fd = dt.reduce((a, r) => a + r.det.found, 0), dn = dt.reduce((a, r) => a + r.det.n, 0), fp = dt.reduce((a, r) => a + r.det.falsePos, 0);
  const vw = res.filter(r => r.vw), vwD = vw.reduce((a, r) => a + r.vw.due, 0), vwH = vw.reduce((a, r) => a + r.vw.hit, 0);
  const arch = {}; res.forEach(r => { const x = arch[r.arch] || (arch[r.arch] = { n: 0, todo: [], todoHigh: 0 }); x.n++; x.todo.push(r.todo); if (r.todo >= 4) x.todoHigh++; });
  Object.keys(arch).forEach(k => { arch[k] = { n: arch[k].n, todoAvg: avg(arch[k].todo), todo4plus: pct(arch[k].todoHigh, arch[k].n) }; });
  return {
    personas: n, seed: SEED, stichtag: NOW, abstuerzePersonas: res.filter(r => r.crash.length).length, abstuerze: crashes,
    import: byBank,
    kategorien: { alltagRichtig: pct(varOk, varN), ausgabenOhneKategorie: pct(unc, out) },
    erkennung: { personas: dt.length, trefferquote: pct(fd, tr), vorschlaege: dn, fehlalarme: pct(fp, dn) },
    vertragswecker: vw.length ? { personas: vw.length, faellig: vwD, erinnert: pct(vwH, vwD) } : 'nicht vorhanden',
    statistik: typeof MP.stats === 'function' ? 'vorhanden' : 'nicht vorhanden',
    pilotNichtVerstanden: pct(res.reduce((a, r) => a + r.pilotMiss, 0), n * ASK.length),
    hinweiseSchnitt: avg(res.map(r => r.ins)),
    zuErledigen: arch,
    beispiele: res.filter(r => r.crash.length).slice(0, 5).map(r => r.arch + '/' + r.bank + ': ' + r.crash.slice(0, 2).join(' | ')),
  };
}

// ---------- Browser-Runde (echte Oberfläche, iPhone SE) ----------
async function browserRound(url, key, bn, personas) {
  const { chromium, devices } = require('playwright');
  const b = await chromium.launch();
  const out = { personas: 0, seitenfehler: 0, fehler: [], heuteHoehe: [], kleineTasten: 0, kleineTastenBeispiele: new Set(), kleineSchrift: 0, kleineSchriftBeispiele: new Set(), kaufcheckOk: 0, eintragenOk: 0 };
  for (let k = 0; k < bn; k++) {
    const { p, start } = personas[k];
    const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
    await ctx.route('**/*supabase.co/**', r => r.abort());
    await ctx.route('**/*duckduckgo.com/**', r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(url); await pg.waitForTimeout(200);
    await pg.evaluate(([k2, txs, st, inc]) => { const s = MP.emptyState(); s.welcome = false; s.betaOk = true; s.betaSince = Date.now(); s.viewChosen = true; s.settings.startBalance = 800; s.settings.startDate = st; s.tx = txs.map((t, i) => ({ id: 'b' + i, ...t, ownCat: '', ownRef: '', note: '' })); s.incomes = [{ id: 'i1', name: 'Gehalt', cat: 'Gehalt', amount: inc, interval: 1, first: st, end: '' }]; localStorage.setItem(k2, JSON.stringify(s)); }, [key, p.tx.map(({ truth, ...t }) => t), start, p.income]);
    await pg.goto(url + '#heute'); await pg.reload(); await pg.waitForTimeout(500);
    for (const h of ['#heute', '#umsaetze', '#ausblick', '#mehr', '#mehr/recurring', '#mehr/statistik']) {
      await pg.evaluate(x => { location.hash = x; }, h); await pg.waitForTimeout(250);
      const m = await pg.evaluate(() => {
        const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const small = [...document.querySelectorAll('#view button, #view a, #view summary, #view input, #view select, nav a, nav button')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); const lab = e.closest('label'); return r.height < 40 && !e.closest('p, li.small, .small, small') && !(lab && lab.getBoundingClientRect().height >= 40); }).map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 25));
        const tinyEl = [...document.querySelectorAll('#view *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 13), tiny = tinyEl.length, tinyBsp = tinyEl.slice(0, 3).map(e => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '') + ' ' + getComputedStyle(e).fontSize);
        return { h: document.documentElement.scrollHeight, small, tiny, tinyBsp };
      });
      if (h === '#heute') out.heuteHoehe.push(m.h);
      out.kleineTasten += m.small.length; m.small.slice(0, 3).forEach(x => out.kleineTastenBeispiele.add(h + ': ' + x)); out.kleineSchrift += m.tiny; m.tinyBsp.forEach(x => out.kleineSchriftBeispiele.add(h + ': ' + x));
    }
    // Kaufcheck
    await pg.evaluate(() => { location.hash = '#heute'; }); await pg.waitForTimeout(250);
    const pr = await pg.$('#buyForm input');
    if (pr && !(await pr.isVisible())) { const sm = await pg.$('#todayMore > summary'); if (sm) { await sm.click(); await pg.waitForTimeout(150); } } // Dev 99h: Kaufcheck liegt unter „Mehr anzeigen“
    if (pr) { await pr.fill('49'); await pg.waitForTimeout(250); if (/Ja|Knapp|Nein/.test(await pg.innerText('#view'))) out.kaufcheckOk++; }
    // Schnell eintragen
    const add = await pg.$('#addBtn');
    if (add) { await add.click(); await pg.waitForTimeout(250); const a1 = await pg.$('input[name=amount]'); if (a1) { await a1.fill('7,50'); await pg.fill('input[name=payee]', 'Bäckerei Test'); await pg.click('#txForm .acts button.btn:not(.dang)'); await pg.waitForTimeout(300); const n = await pg.evaluate(k2 => JSON.parse(localStorage.getItem(k2)).tx.filter(t => t.payee === 'Bäckerei Test' && Math.abs(t.amount + 7.5) < .01).length, key); if (n === 1) out.eintragenOk++; } }
    out.seitenfehler += errs.length; errs.slice(0, 2).forEach(e => out.fehler.push(e.slice(0, 120)));
    out.personas++;
    await ctx.close();
  }
  await b.close();
  const hs = out.heuteHoehe.sort((x, y) => x - y);
  return { personas: out.personas, seitenfehler: out.seitenfehler, fehler: [...new Set(out.fehler)].slice(0, 5), heuteHoeheMedian: hs[Math.floor(hs.length / 2)] || 0, kleineTastenJePersona: Math.round(10 * out.kleineTasten / Math.max(1, out.personas)) / 10, kleineTastenBeispiele: [...out.kleineTastenBeispiele].slice(0, 8), kleineSchriftJePersona: Math.round(10 * out.kleineSchrift / Math.max(1, out.personas)) / 10, kleineSchriftBeispiele: [...out.kleineSchriftBeispiele].slice(0, 8), kaufcheck: `${out.kaufcheckOk}/${out.personas}`, eintragen: `${out.eintragenOk}/${out.personas}` };
}

(async () => {
  const t0 = Date.now();
  const personas = []; for (let i = 0; i < N; i++) personas.push(makePersona(i));
  const res = personas.map(runPersona);
  const sum = summarize(res);
  sum.dauerMs = Date.now() - t0;
  const url = arg('url');
  if (url) sum.browser = await browserRound(url, arg('key', 'centpilot.dev.v1'), +arg('bn', 30), personas);
  console.log('SIMULATION – künstliche Personas, keine echten Nutzer\n' + JSON.stringify(sum, null, 2));
  if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(sum, null, 2) + '\n');
  if (has('strict')) {
    const fail = [];
    if (sum.abstuerzePersonas) fail.push(sum.abstuerzePersonas + ' Personas mit Absturz/Rechenfehler');
    if (sum.browser && sum.browser.seitenfehler) fail.push(sum.browser.seitenfehler + ' Seitenfehler im Browser');
    Object.entries(sum.import).forEach(([b, x]) => { if (x.importOk < +arg('min-import', 0)) fail.push(`Import ${b}: ${x.importOk} %`); });
    if (sum.kategorien.ausgabenOhneKategorie > +arg('max-uncat', 100)) fail.push('Ohne Kategorie: ' + sum.kategorien.ausgabenOhneKategorie + ' %');
    if (fail.length) { console.log('FEHLER ' + fail.join(' · ')); process.exit(1); }
    console.log('ok    Simulation innerhalb der Grenzwerte');
  }
})();
