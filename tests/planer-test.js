// Finanz-Planer (Tilgungsplan, Sparziele verteilen) im Pilot. Nur fiktive Beispieldaten.
//   node tests/planer-test.js   → Rechenkern (ohne Browser)
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
// Solange der Planer ein Dev-Patch ist, steckt er nur in dev/core.js; nach der Freigabe im Hauptordner.
const coreFile = ['core.js', 'dev/core.js'].map(f => path.join(root, f)).find(f => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('function debtPlan('));
if (!coreFile) { console.log('FEHLER Planer nicht gefunden'); process.exit(1); }
const MP = require(coreFile);
console.log('Rechenkern: ' + path.relative(root, coreFile));

// Tilgungsplan
let p = MP.debtPlan([{ name: 'A', rest: 300, rate: 100 }], 0);
ok(p.months === 3 && p.base === 3 && p.interest === 0, 'Eine Schuld ohne Zins: 300 € / 100 € = 3 Monate');
p = MP.debtPlan([{ name: 'Klein', rest: 200, rate: 50 }, { name: 'Groß', rest: 1000, rate: 50 }], 0);
ok(p.base === 20 && p.months === 12 && p.order[0] === 'Klein', 'Umschichtung frei werdender Raten: 12 statt 20 Monate, Klein zuerst');
ok(MP.debtPlan([{ name: 'Klein', rest: 200, rate: 50 }, { name: 'Groß', rest: 1000, rate: 50 }], 100).months === 6, 'Mit 100 € extra: 1200 € / 200 € = 6 Monate');
const D = [{ name: 'Teuer', rest: 2000, rate: 60, zins: 15 }, { name: 'Billig', rest: 500, rate: 60, zins: 1 }];
const sb = MP.debtPlan(D, 100, 'schneeball'), lw = MP.debtPlan(D, 100, 'lawine');
ok(lw.interest < sb.interest, `Lawine spart Zinsen (${lw.interest} < ${sb.interest})`);
ok(MP.debtPlan([{ name: 'X', rest: 1000, rate: 5, zins: 20 }], 0).months === null, 'Rate deckt Zinsen nicht → kein Ende (null)');
ok(MP.debtPlan([], 50).months === 0, 'Keine Schulden → 0 Monate');

// Sparziele verteilen
const G = MP.goalPlan([{ name: 'Urlaub', target: 1200, saved: 0, due: '2027-12-31' }, { name: 'Laptop', target: 600, saved: 0, due: '2027-06-30' }, { name: 'Puffer', target: 500, saved: 100 }], 300, '2026-12-15');
const by = n => G.goals.find(g => g.name === n);
ok(by('Laptop').need === 100 && by('Urlaub').need === 100, 'Nötiger Betrag je Termin (6 bzw. 12 Monate)');
ok(Math.abs(G.goals.reduce((a, g) => a + g.give, 0) + G.rest - 300) < 0.02, 'Verteilung ergibt genau den Monatsbetrag');
ok(G.enough && by('Puffer').give === 100, 'Rest geht an Ziel ohne Termin');
const G2 = MP.goalPlan([{ name: 'Urlaub', target: 1200, saved: 0, due: '2027-12-31' }, { name: 'Laptop', target: 600, saved: 0, due: '2027-06-30' }], 150, '2026-12-15');
ok(!G2.enough && G2.goals.find(g => g.name === 'Laptop').ok && !G2.goals.find(g => g.name === 'Urlaub').ok, 'Zu wenig: frühester Termin zuerst, späterer wackelt');

// Pilot
const S = MP.demoState(); const C = MP.compute(S);
const ask = q => MP.pilot.ask(q, { state: S, c: C });
let r = ask('Was wäre wenn ich 50 € mehr tilge?');
ok(r.intent === 'planer' && /früher schuldenfrei/.test(r.title) && /50,00\s€ extra/.test(r.text), 'Pilot: „50 € mehr tilgen“ → Planer: ' + r.title);
r = ask('Schulden Lawine mit 100 € extra');
ok(r.intent === 'planer' && /Lawine/.test(r.text), 'Pilot: Lawine erkannt');
ok(ask('Wann bin ich schuldenfrei?').intent === 'schulden', 'Bestehende Schulden-Frage unverändert');
ok(ask('Wie viel Schulden habe ich?').intent === 'schulden', 'Restschuld-Frage unverändert');
S.goals = [{ id: 'g1', name: 'Urlaub', target: 1200, saved: 0, due: '2027-12-31' }];
r = MP.pilot.ask('Verteile 200 € pro Monat auf meine Sparziele', { state: S, c: MP.compute(S) });
ok(r.intent === 'planer' && /Urlaub/.test(r.text), 'Pilot: Sparziele verteilen: ' + r.text);
ok(ask('Kann ich mir 80 € leisten?').intent === 'leisten', 'Leistbarkeit unverändert');

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
