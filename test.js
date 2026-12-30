// Mini-Test des Rechenkerns: node test.js
const MP = require('./core.js');
const assert = require('assert');
const c = MP.compute(MP.demoState());
assert.strictEqual(c.rest, 1979.04);
assert.strictEqual(c.daily.toFixed(2), '123.69');
assert.strictEqual(c.light, 'green');
assert.strictEqual(MP.buyCheck(c, 3000).verdict, 'nein');
assert.strictEqual(MP.buyCheck(c, 400).verdict, 'knapp');
assert.strictEqual(MP.buyCheck(c, 50).verdict, 'ja');
// Kaufcheck ohne Fixkosten (v0.38.4): nie „Ja“, weil der Rest zu hoch ist. „Nein“ und „Knapp“ bleiben.
{
  const s = MP.emptyState(); s.settings.startDate = '2026-12-01'; s.settings.startBalance = 1500;
  const v = (st, preis) => MP.buyCheck(MP.compute(st, '2026-12-25'), preis);
  assert.deepStrictEqual([v(s, 50).verdict, v(s, 50).noFix], ['offen', true]);
  assert.strictEqual(v(s, 700).verdict, 'knapp'); assert.strictEqual(v(s, 700).noFix, true);
  assert.strictEqual(v(s, 1600).verdict, 'nein'); assert.strictEqual(v(s, 0), null);
  const mit = r => ({ ...s, recurring: [{ name: 'Miete', type: 'Fixkosten', amount: 650, first: '2026-12-28', interval: 1, ...r }] });
  assert.deepStrictEqual([v(mit({}), 50).verdict, v(mit({}), 50).noFix], ['ja', false]);
  assert.strictEqual(v(mit({ cancelled: '2027-03-31' }), 50).verdict, 'ja'); // gekündigt, läuft aber noch
  assert.strictEqual(v(mit({ cancelled: '2026-11-30' }), 50).verdict, 'offen'); // schon beendet
  console.log('Kaufcheck ohne Fixkosten ok');
}
assert.strictEqual(MP.parseAmount('-1.234,56'), -1234.56);
assert.strictEqual(MP.parseAmount('1.200'), 1200);
assert.strictEqual(MP.parseDate('20.11.26'), '2026-11-20');
const p = MP.parseCSV('Info;x\n;\nBuchung;Valuta;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n21.11.2026;21.11.2026;BVG;Lastschrift;Ticket;1,00;EUR;-58,00;EUR');
assert.deepStrictEqual(MP.toTx(p, p.map).ok[0], { date: '2026-11-21', amount: -58, payee: 'BVG', purpose: 'Ticket' });
console.log('Alle Tests ok');
// Umbuchung: gleicher Tag, Gegenbetrag, zwei Konten → zählt nicht
{
  const s = MP.demoState();
  const before = MP.compute(s).rest;
  s.tx.push({ id: 'u1', bankId: 'x1', acct: 'A', date: '2026-11-12', payee: 'Ich', purpose: 'To EUR', amount: -300 },
            { id: 'u2', bankId: 'x2', acct: 'B', date: '2026-11-12', payee: 'Ich', purpose: 'From EUR', amount: 300 });
  const c2 = MP.compute(s);
  assert.strictEqual(c2.rest, before);
  assert.strictEqual(c2.transfers, 2);
  assert.strictEqual(c2.M.inc, MP.compute(MP.demoState()).M.inc);
  // eigene Kategorie verhindert Automatik
  s.tx[s.tx.length - 1].ownCat = 'Gehalt';
  assert.strictEqual(MP.compute(s).transfers, 0);
  console.log('Umbuchung ok');
}

// Gerätesync: Zusammenführen
{
  const assert = require('assert');
  const MP = require('./core.js');
  const base = MP.emptyState();
  const pc = { ...base, mt: 2, tx: [{ id: 'a', date: '2026-11-01', amount: -5, mt: 1 }, { id: 'b_x', bankId: 'x', date: '2026-11-02', amount: -9 }], settings: { ...base.settings, buffer: 200 } };
  const ip = { ...base, mt: 1, tx: [{ id: 'c', date: '2026-11-03', amount: -7 }, { id: 'zz', bankId: 'x', date: '2026-11-02', amount: -9 }], deleted: { a: Date.now() } };
  const m = MP.mergeState(ip, pc);
  assert.deepStrictEqual(m.tx.map(t => t.id).sort(), ['b_x', 'c']);
  assert.strictEqual(m.settings.buffer, 200);
  const r = MP.mergeState({ ...ip, resetAt: 5 }, pc);
  assert.strictEqual(r.tx.length, 2); assert.strictEqual(r.resetAt, 5);
  assert.ok(!('sync' in MP.sharedPart({ sync: { token: 't' }, tx: [] })));
  console.log('Gerätesync ok');
}

// Spracheingabe
{
  const assert = require('assert');
  const MP = require('./core.js');
  assert.deepStrictEqual(MP.parseSpoken('12 Euro Mittagessen'), { amount: 12, sign: -1, explicit: 0, payee: 'Mittagessen' });
  assert.strictEqual(MP.parseSpoken('zwölf euro fünfzig bei Rewe').amount, 12.5);
  assert.strictEqual(MP.parseSpoken('Gehalt 2000 Euro').sign, 1);
  assert.strictEqual(MP.parseSpoken('1.250 Euro Miete').amount, 1250);
  assert.strictEqual(MP.parseSpoken('Gehalt 2.500').explicit, 1);
  assert.strictEqual(MP.parseSpoken('Gehalt 2.500').payee, 'Gehalt');
  assert.strictEqual(MP.parseSpoken('50 Euro zurückbekommen').sign, 1);
  assert.strictEqual(MP.parseSpoken('2500 Arbeit').explicit, 0);
  assert.strictEqual(MP.parseSpoken('20 Euro bezahlt Kino').explicit, -1);
  console.log('Spracheingabe ok');
}

// Einnahmen: Einnahmearten, Regeln nur für Geldeingänge, regelmäßige Einnahmen
{
  const assert = require('assert');
  const MP = require('./core.js');
  const s = MP.emptyState(); s.settings.startDate = '2026-11-01'; s.settings.startBalance = 100; s.settings.testDate = '2026-11-20';
  ['Gehalt', 'Prämie', 'Erstattung', 'Zuschuss', 'Sonstige Einnahmen'].forEach(c => assert.ok(s.categories.some(x => x.name === c && x.type === 'in'), c));
  assert.strictEqual(MP.classify(s, { payee: 'Firma', purpose: 'BONUS Q4', amount: 300 }).cat, 'Prämie');
  assert.strictEqual(MP.classify(s, { payee: 'Shop', purpose: 'BONUS-Karte', amount: -20 }).cat, 'Unkategorisiert');
  assert.strictEqual(MP.incomeCatFor('Weihnachtsgeld 500'), 'Prämie');
  assert.strictEqual(MP.incomeCatFor('Gehalt 2500'), 'Gehalt');
  s.incomes = [{ id: 'g', name: 'Gehalt Firma', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-11-15', end: '' }];
  let c = MP.compute(s);
  assert.strictEqual(c.incomeLate.length, 1); assert.strictEqual(c.expectedOpen, 2400);
  assert.strictEqual(c.rest, 100); // erwartetes Gehalt zählt nicht fürs Budget
  s.tx.push({ id: 't', date: '2026-11-16', payee: 'Firma', purpose: 'LOHN 11', amount: 2400 }); // Bankumsatz ohne Bezug, Kategorie Gehalt
  c = MP.compute(s);
  assert.strictEqual(c.incomeLate.length, 0); assert.strictEqual(c.expectedOpen, 0);
  assert.strictEqual(c.rest, 2500);
  assert.strictEqual(c.nextIncome.date, '2026-12-15');
  console.log('Einnahmen ok');
}
// Ende-zu-Ende-Verschlüsselung (v0.12)
(async () => { const x = await MP.seal({ tx: [{ payee: 'Geheim' }] }, 'pw'); assert.ok(x.enc === 'cp1' && !JSON.stringify(x).includes('Geheim')); assert.deepStrictEqual(await MP.unseal(x, 'pw'), { tx: [{ payee: 'Geheim' }] }); await assert.rejects(MP.unseal(x, 'falsch')); assert.deepStrictEqual(await MP.unseal({ a: 1 }, 'pw'), { a: 1 }); console.log('Verschlüsselung ok'); })();
// Stufe 2b: Anmelde-Code getrennt vom Schlüssel
(async () => { const a = await MP.authCode('pw'), a2 = await MP.authCode('pw'), b = await MP.authCode('anderes'); assert.strictEqual(a, a2); assert.notStrictEqual(a, b); assert.ok(/^[A-Za-z0-9_-]{43}$/.test(a), 'Code 256 Bit, URL-sicher'); assert.ok(!a.includes('pw')); const s = await MP.seal({ x: 1 }, 'pw'); assert.ok(!JSON.stringify(s).includes(a)); await assert.rejects(MP.authCode('')); console.log('Anmelde-Code ok'); })();

// Kontostand mit Bankabruf (v0.38.3): genau die Summe der Konten, Rest und Ausblick rechnen damit
{
  const s = MP.demoState(); s.settings.testDate = ''; const now = '2026-11-15';
  const alt = MP.compute(s, now), bank = { summe: 2034.5, tag: now }, neu = MP.compute(s, now, bank);
  assert.strictEqual(alt.konto.vonBank, false); assert.strictEqual(alt.konto.stand, alt.M.close); assert.strictEqual(alt.forecast.start, alt.M.close);
  assert.strictEqual(neu.konto.stand, 2034.5); assert.strictEqual(neu.forecast.start, 2034.5); assert.strictEqual(neu.konto.vonBank, true);
  // Demo-Umsätze ohne Bankkennung: KAUFLAND −85 (14.11.) und Buchladen −24,99 (13.11.) liegen in den letzten 3 Tagen und fehlen der Bank noch
  assert.strictEqual(neu.konto.offen, -109.99);
  assert.strictEqual(neu.rest, MP.round2(2034.5 - 109.99 - neu.M.planOpen - neu.M.ratesOpen));
  assert.strictEqual(MP.round2(neu.months[0].close - alt.months[0].close), MP.round2(neu.M.close - alt.M.close)); // Verlauf wandert mit
  assert.strictEqual(neu.M.inc, alt.M.inc); assert.strictEqual(neu.M.exp, alt.M.exp);
  // Bank hat dieselben Beträge geliefert (anderer Name, einen Tag später) → nicht noch einmal abziehen
  s.tx.push({ id: 'b_1', bankId: '1', date: '2026-11-15', payee: 'Kaufland Berlin', purpose: '', amount: -85 }, { id: 'b_2', bankId: '2', date: '2026-11-14', payee: 'BUCHLADEN', purpose: '', amount: -24.99 });
  assert.strictEqual(MP.compute(s, now, bank).konto.offen, 0);
  // Stand von gestern: heutige Bankbuchung steckt noch nicht darin, zählt aber schon im Rest. Angezeigt wird weiter die Summe der Bank.
  const gestern = MP.compute(s, now, { summe: 2034.5, tag: '2026-11-14' });
  assert.strictEqual(gestern.konto.offen, -85); assert.strictEqual(gestern.konto.stand, 2034.5);
  // Zwei gleiche Handeinträge, die Bank hat erst einen geliefert: der zweite zählt weiter
  const zwei = MP.emptyState(); zwei.tx = [{ id: 'h1', date: now, payee: 'Kiosk', amount: -20 }, { id: 'h2', date: now, payee: 'Kiosk 2', amount: -20 }, { id: 'b_3', bankId: '3', date: now, payee: 'KIOSK GMBH', amount: -20 }];
  assert.strictEqual(MP.compute(zwei, now, bank).konto.offen, -20);
  // Alter Bankstand (Freigabe abgelaufen): alle Handeinträge danach zählen, nicht nur die der letzten 3 Tage
  const altB = MP.emptyState(); altB.tx = [1, 5, 9, 14].map(n => ({ id: 'a' + n, date: '2026-11-' + String(n).padStart(2, '0'), payee: 'Laden ' + n, amount: -50 }));
  assert.strictEqual(MP.compute(altB, now, { summe: 1000, tag: '2026-11-04' }).konto.offen, -150);
  // Startkontostand und Korrekturen ändern mit Bankabruf nichts mehr
  s.settings.startBalance = 99999; s.corrections.push({ id: 'k', month: '2026-11-15', amount: 500 });
  assert.strictEqual(MP.compute(s, now, bank).rest, MP.round2(2034.5 - neu.M.planOpen - neu.M.ratesOpen));
  // Null und Minus sind gültige Summen
  assert.strictEqual(MP.compute(s, now, { summe: 0, tag: now }).konto.stand, 0);
  assert.strictEqual(MP.compute(s, now, { summe: -50, tag: now }).light, 'red');
  assert.strictEqual(MP.compute(MP.emptyState(), now, bank).rest, 2034.5);
  // Miete ist schon vom Guthaben weg, der Umsatz kommt erst am Abend: nicht doppelt abziehen
  const m = MP.emptyState(), erster = '2026-12-01';
  m.recurring = [{ id: 'r1', name: 'Miete', type: 'Fixkosten', cat: 'Wohnen', amount: 750, interval: 1, first: '2026-01-01' }, { id: 'r2', name: 'Strom', type: 'Fixkosten', cat: 'Energie', amount: 85, interval: 1, first: '2026-01-28' }];
  m.incomes = [{ id: 'i1', name: 'Gehalt', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-01-01' }];
  m.debts = [{ id: 'd1', name: 'Kredit', principal: 1000, firstRate: '2026-01-01', rate: 100 }];
  m.tx = [{ id: 'b_a', bankId: 'a', date: '2026-11-20', payee: 'REWE', amount: -40 }];
  const vor = [MP.bankBasis(m, 1500)], st = (summe, x = m, v = vor) => MP.compute(x, erster, { summe, tag: erster, vor: v });
  assert.strictEqual(st(1500).rest, 1500 - 750 - 85 - 100);
  assert.deepStrictEqual(st(750).konto.schon, ['Miete']); assert.strictEqual(st(750).rest, 750 - 85 - 100); // Miete erkannt, Rest unverändert
  assert.strictEqual(st(738).rest, 738 - 85 - 100); // dazu ein kleiner Einkauf
  assert.deepStrictEqual(st(650).konto.schon, ['Miete', 'Kredit']); assert.strictEqual(st(650).rest, 650 - 85);
  assert.deepStrictEqual(st(1200).konto.schon, []); assert.strictEqual(st(1200).rest, 1200 - 935); // 300 € Einkauf ist keine Miete
  assert.deepStrictEqual(st(500).konto.schon, []); // 1.000 € weg passt nicht zu 850 € → vorsichtig, nichts annehmen
  assert.deepStrictEqual(st(750, m, []).konto.schon, []); // ohne früheren Stand nichts annehmen
  const g = st(3900); assert.deepStrictEqual(g.konto.schon, ['Gehalt']); assert.ok(!g.forecast.list.some(f => f.name === 'Gehalt' && f.date === erster)); // Gehalt da: Ausblick zählt es nicht noch einmal
  // Umsatz geliefert: gleiche Zahl wie vorher, nichts mehr „erkannt“
  const mit = { ...m, tx: [...m.tx, { id: 'b_m', bankId: 'm', date: erster, payee: 'Hausverwaltung', amount: -750, ownRef: 'Miete' }] };
  assert.strictEqual(st(750, mit).rest, 750 - 85 - 100); assert.deepStrictEqual(st(750, mit).konto.schon, []);
  console.log('Kontostand von der Bank ok');
}

require("./tests/payday-test.js");
