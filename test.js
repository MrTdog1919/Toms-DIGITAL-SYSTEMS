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
assert.strictEqual(MP.parseAmount('-1.234,56'), -1234.56);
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
