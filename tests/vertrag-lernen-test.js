// Verträge: Zuordnung, neuer Preis, anderer Abstand, PayPal und lernende Regeln (nur erfundene Beispieldaten).
// Rechenkern:  node tests/vertrag-lernen-test.js
// + Browser:   node tests/vertrag-lernen-test.js http://localhost:8000/dev/ centpilot.dev.v1
const path = require('path');
const MP = require(path.join(__dirname, '..', 'core.js'));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); if (!c) fails++; };
const NOW = '2026-12-20';
function stand() {
  const s = MP.emptyState(); s.demo = false; s.settings.testDate = NOW; let n = 0;
  s.add = (date, payee, purpose, amount, ownRef = '') => { const t = { id: 'b' + (++n), date, payee, purpose, amount: -amount, ownCat: '', ownRef, note: '' }; s.tx.push(t); return t; };
  s.fix = (name, amount, interval, first, x = {}) => { const r = { id: 'r' + (++n), name, type: 'Fixkosten', cat: 'Sonstige Ausgaben', amount, interval, first, cancelled: '', mt: 1, ...x }; s.recurring.push(r); return r; };
  return s;
}
const monate = (von, n, schritt = 1, tag = '05') => Array.from({ length: n }, (_, i) => MP.addMonths(von + '-' + tag, i * schritt));
const finde = s => MP.detectRecurring(s, NOW);
const nimm = (s, x) => MP.acceptDetection(s, x);

// ---------- 1) Zuordnung trotz Standard-Regel (Miete, Strom, Handy, Kfz) ----------
for (const [name, payee, zweck, betrag] of [['Meine Wohnung', 'Muster Immobilien GmbH', 'MIETE Wohnung 3', 700], ['Energie Muster', 'Energie Muster', 'STROM Abschlag', 60], ['Funk Muster', 'Funk Muster', 'MOBILFUNK Rechnung', 20]]) {
  const s = stand(); monate('2026-08', 4).forEach(d => s.add(d, payee, zweck, betrag));
  const v = finde(s).find(x => x.kind === 'neu'); const m = v && MP.acceptDetection(s, v, { name });
  const t = s.add('2026-12-05', payee, zweck, betrag); const n = m ? MP.applyDetections(s, []) : 0;
  ok(v && n === 1 && t.ownRef === name && !finde(s).length, `„${name}“ (${zweck}): nächste Buchung wird von selbst zugeordnet, ohne Merkmal auf dem Gerät`, { v: v && v.name, n, r: t.ownRef });
}
{ // Bezug auf einen gelöschten Vertrag blockiert nichts
  const s = stand(); monate('2026-09', 4).forEach(d => s.add(d, 'Fitnessclub Muster', 'Beitrag', 29.9, 'Alter Vertrag'));
  const v = finde(s)[0]; if (v) nimm(s, v);
  ok(v && s.tx.every(t => t.ownRef === v.name), 'Bezug auf einen gelöschten Vertrag wird beim Übernehmen ersetzt');
}
// ---------- 2) Neuer Preis ----------
for (const [iv, wort] of [[1, 'monatlich'], [3, 'vierteljährlich'], [12, 'jährlich']]) {
  const s = stand(), r = s.fix('Versicherung X', 60, iv, '2024-01-05'), tage = monate(iv === 12 ? '2024-12' : iv === 3 ? '2026-03' : '2026-09', iv === 12 ? 3 : 4, iv);
  tage.slice(0, -1).forEach(d => s.add(d, 'Muster Versicherung AG', 'Beitrag', 60, 'Versicherung X'));
  const t = s.add(tage[tage.length - 1], 'Muster Versicherung AG', 'Beitrag', 75);
  const auto = MP.applyDetections(s, []), v = finde(s);
  ok(auto === 0 && v.length === 1 && v[0].kind === 'preis' && v[0].amount === 75 && v[0].alt === 60 && /75,00 € statt 60,00 €/.test(v[0].reason), `${wort}: 60 → 75 € fragt „Neuer Preis“, kein zweiter Vertrag`, v.map(x => [x.kind, x.amount, x.reason]));
  const m = nimm(s, v[0]);
  ok(r.amount === 75 && t.ownRef === 'Versicherung X' && s.recurring.length === 1 && !finde(s).length, `${wort}: Übernehmen ändert den Betrag und ordnet zu`);
  MP.undoDetection(s, m); ok(r.amount === 60 && t.ownRef === '', `${wort}: Rückgängig stellt 60 € wieder her`);
}
{ // schon zweimal zum neuen Preis gebucht, zwischendurch ein Einkauf beim selben Anbieter
  const s = stand(); s.fix('Versicherung X', 60, 1, '2026-01-05'); monate('2026-07', 4).forEach(d => s.add(d, 'Muster Versicherung AG', 'Beitrag', 60, 'Versicherung X')); monate('2026-11', 2).forEach(d => s.add(d, 'Muster Versicherung AG', 'Beitrag', 75));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'preis', 'Zwei Buchungen zum neuen Preis: eine Frage, kein zweiter Vertrag', v.map(x => [x.kind, x.amount]));
  nimm(s, v[0]); MP.applyDetections(s, []); ok(s.tx.every(t => t.ownRef === 'Versicherung X') && !finde(s).length, 'Nach dem Übernehmen folgt die zweite Buchung von selbst');
}
{ // „Nein“ zum Preis
  const s = stand(); s.fix('Versicherung X', 60, 1, '2026-01-05'); monate('2026-08', 4).forEach(d => s.add(d, 'Muster Versicherung AG', 'Beitrag', 60, 'Versicherung X')); s.add('2026-12-05', 'Muster Versicherung AG', 'Beitrag', 75);
  MP.ablehnen(s, finde(s)[0]); ok(!finde(s).length, '„Nein“ zum neuen Preis: kommt nicht wieder', finde(s));
}
{ // Eintrag veraltet, kleine Schritte sind schon zugeordnet
  const s = stand(); s.fix('Funk', 20, 1, '2026-01-05'); monate('2026-08', 3).forEach(d => s.add(d, 'Funk Muster', 'Tarif', 20, 'Funk')); monate('2026-11', 2).forEach(d => s.add(d, 'Funk Muster', 'Tarif', 22.5));
  const n = MP.applyDetections(s, []), v = finde(s); ok(n === 2 && v.length === 1 && v[0].kind === 'preis' && v[0].amount === 22.5 && !v[0].txIds.length, 'Kleiner Preisschritt wird zugeordnet, danach Frage zum Eintrag', v);
  nimm(s, v[0]); ok(s.recurring[0].amount === 22.5 && !finde(s).length, 'Eintrag hat den neuen Betrag');
}
// ---------- 3) PayPal ----------
{
  const s = stand(); s.fix('Netflix', 13.99, 1, '2026-01-05', { type: 'Abo' });
  monate('2026-08', 4).forEach(d => s.add(d, 'PayPal Europe S.a.r.l. et Cie S.C.A', '1034567890/PP.1234.PP/. Netflix, Ihr Einkauf bei Netflix', 13.99, 'Netflix'));
  const a = s.add('2026-12-05', 'PayPal Europe S.a.r.l. et Cie S.C.A', '1034567891/PP.1234.PP/. Netflix, Ihr Einkauf bei Netflix', 13.99), b = s.add('2026-12-07', 'PayPal Europe S.a.r.l. et Cie S.C.A', '1034567892/PP.1234.PP/. Bastelwelt, Ihr Einkauf bei Bastelwelt', 13.99);
  ok(MP.payeeKey(a) === 'netflix' && MP.payeeKey(b) === 'bastelwelt', 'PayPal: Laden steht im Zweck', [MP.payeeKey(a), MP.payeeKey(b)]);
  MP.applyDetections(s, [{ key: 'pp pp', amount: 13.99, name: 'Netflix', ts: 1 }]);
  ok(MP.classify(s, a).ref === 'Netflix' && !MP.classify(s, b).ref && !finde(s).length, 'PayPal: Netflix zugeordnet, Einkauf bei Bastelwelt nicht');
}
{ // Laden unbekannt: nur bei genau gleichem Betrag
  const s = stand(); s.fix('Musik', 10.99, 1, '2026-01-05', { type: 'Abo' }); monate('2026-08', 4).forEach(d => s.add(d, 'PayPal Europe', 'PP.1234.PP', 10.99, 'Musik'));
  const a = s.add('2026-12-03', 'PayPal Europe', 'PP.1234.PP', 11.49), b = s.add('2026-12-06', 'PayPal Europe', 'PP.1234.PP', 10.99);
  MP.applyDetections(s, []); ok(!a.ownRef && b.ownRef === 'Musik' && !finde(s).length, 'PayPal ohne Laden: nur genau gleicher Betrag', [MP.payeeKey(a), a.ownRef, b.ownRef, finde(s)]);
}
// ---------- 4) Anderer Abstand ----------
{
  const s = stand(), r = s.fix('Rundfunk', 55.08, 1, '2026-01-05'); monate('2026-03', 4, 3).forEach(d => s.add(d, 'Rundfunk Muster', 'Beitrag', 55.08, 'Rundfunk'));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'abstand' && v[0].interval === 3 && v[0].alt === 1, 'Eingetragen monatlich, gebucht vierteljährlich: Frage', v);
  const m = nimm(s, v[0]); ok(r.interval === 3 && r.first === '2026-03-05' && !finde(s).length, 'Übernehmen setzt vierteljährlich');
  MP.undoDetection(s, m); ok(r.interval === 1 && r.first === '2026-01-05', 'Rückgängig stellt den alten Abstand wieder her');
}
{
  const s = stand(), r = s.fix('Kfz Muster', 240, 12, '2026-03-05'); monate('2026-03', 4, 3).forEach(d => s.add(d, 'Kfz Muster AG', 'Beitrag', 60));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'abstand' && v[0].interval === 3 && v[0].amount === 60, '240 € im Jahr eingetragen, 60 € im Vierteljahr gebucht: ein Vertrag', v.map(x => [x.kind, x.interval, x.amount, x.name]));
  if (v[0]) { const m = nimm(s, v[0]); ok(r.amount === 60 && r.interval === 3 && s.tx.every(t => t.ownRef === 'Kfz Muster') && !finde(s).length, 'Übernehmen: 60 € vierteljährlich, alles zugeordnet'); MP.undoDetection(s, m); ok(r.amount === 240 && r.interval === 12 && s.tx.every(t => !t.ownRef), 'Rückgängig: wieder 240 € im Jahr'); }
}
// ---------- 5) Lernende Regeln ----------
{ // schwankende Beträge
  const s = stand(); s.fix('Wasser', 40, 1, '2026-01-05'); [38, 52, 41, 60, 45].forEach((a, i) => s.add(monate('2026-07', 5)[i], 'Wasserwerk Muster', 'Verbrauch', a, 'Wasser'));
  const g = MP.vertragsWissen(s).get('Wasser'); ok(g.schwankt && g.min === 38 && g.max === 60 && g.iv === 1, 'Gelernt: Betrag schwankt zwischen 38 und 60 €, monatlich');
  const t = s.add('2026-12-05', 'Wasserwerk Muster', 'Verbrauch', 58); MP.applyDetections(s, []); ok(t.ownRef === 'Wasser' && !finde(s).length, 'Schwankender Betrag im gelernten Bereich wird zugeordnet, keine Preisfrage', finde(s));
  const u = s.add('2026-12-09', 'Wasserwerk Muster', 'Reparatur', 50); MP.applyDetections(s, []); ok(!u.ownRef, 'Zweite Buchung im selben Monat bleibt offen');
}
{ // neuer Empfängername
  const s = stand(); s.fix('Internet', 39.99, 1, '2026-01-05'); monate('2026-07', 5).forEach(d => s.add(d, 'Altnetz Muster', 'Anschluss', 39.99, 'Internet')); const t = s.add('2026-12-06', 'Glasfaser Beispiel', 'Anschluss', 39.99);
  ok(MP.applyDetections(s, []) === 0, 'Neuer Empfänger wird nicht ungefragt zugeordnet');
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'zuordnen' && v[0].level === 'wahrscheinlich' && v[0].name === 'Internet', 'Neuer Empfänger, gleicher Betrag, erwarteter Tag: Frage', v);
  nimm(s, v[0]); const u = s.add('2027-01-05', 'Glasfaser Beispiel', 'Anschluss', 39.99); MP.applyDetections(s, []); ok(t.ownRef === 'Internet' && u.ownRef === 'Internet', 'Danach kennt CentPilot den neuen Namen');
}
{ // Korrektur: Zuordnung aufgehoben
  const s = stand(); s.fix('Fitness', 29.9, 1, '2026-01-05'); monate('2026-08', 4).forEach(d => s.add(d, 'Fitnessclub Muster', 'Beitrag', 29.9, 'Fitness')); const t = s.add('2026-12-05', 'Fitnessclub Muster', 'Getränke', 29.9); t.nichtRef = ['Fitness'];
  ok(MP.applyDetections(s, []) === 0 && !finde(s).length, 'Von dir aufgehobene Zuordnung kommt nicht zurück', finde(s));
}
{ // falsch zugeordneter Einkauf lehrt nichts
  const s = stand(); s.fix('Hörbücher', 13.99, 1, '2026-01-05'); monate('2026-07', 5).forEach(d => s.add(d, 'Hoerwelt Muster', '', 13.99, 'Hörbücher')); s.add('2026-09-08', 'Bastelwelt', 'Kleber', 13.99, 'Hörbücher'); const t = s.add('2026-12-06', 'Bastelwelt', 'Papier', 13.99), u = s.add('2026-12-05', 'Hoerwelt Muster', '', 13.99);
  MP.applyDetections(s, []); ok(!t.ownRef && u.ownRef === 'Hörbücher', 'Ein falsch zugeordneter Einkauf bringt der Regel nichts Falsches bei');
}
{ // zwei Verträge beim selben Anbieter
  const s = stand(); s.fix('Handy', 20, 1, '2026-01-05'); s.fix('DSL', 45, 1, '2026-01-05'); monate('2026-08', 4).forEach(d => { s.add(d, 'Telekom Muster', 'Handy', 20, 'Handy'); s.add(d, 'Telekom Muster', 'DSL', 45, 'DSL'); });
  const a = s.add('2026-12-05', 'Telekom Muster', 'Rechnung', 45), b = s.add('2026-12-05', 'Telekom Muster', 'Rechnung', 20); MP.applyDetections(s, []); ok(a.ownRef === 'DSL' && b.ownRef === 'Handy', 'Zwei Verträge beim selben Anbieter: der Betrag entscheidet');
}
{ // gekündigt
  const s = stand(); s.fix('Zeitung', 15, 1, '2026-01-05', { cancelled: '2026-11-30' }); monate('2026-08', 4).forEach(d => s.add(d, 'Zeitung Muster', 'Abo', 15, 'Zeitung')); const t = s.add('2026-12-05', 'Zeitung Muster', 'Abo', 15);
  MP.applyDetections(s, []); ok(!t.ownRef, 'Abbuchung nach der Kündigung wird nicht still zugeordnet');
}
// ---------- 6) Neue Verträge: Preisstufe und schwankende Beträge ----------
{
  const s = stand(); [...monate('2025-12', 2, 3), ...monate('2026-06', 3, 3)].forEach((d, i) => s.add(d, 'Muster Rechtsschutz', 'Beitrag', i < 2 ? 60 : 78));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'neu' && v[0].interval === 3 && v[0].amount === 78 && v[0].count === 5, 'Preis 60 → 78 € vor dem ersten Übernehmen: ein Vertrag zum neuen Preis', v.map(x => [x.kind, x.amount, x.count]));
}
{
  const s = stand(); [62, 88, 71, 95, 66, 80].forEach((a, i) => s.add(monate('2026-07', 6)[i], 'Stadtwerke Muster', 'Verbrauch', a));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'neu' && v[0].count === 6 && /schwankt zwischen 62 € und 95 €/.test(v[0].reason) && v[0].amount === 77, 'Schwankende Rechnung wird als ein Vertrag erkannt', v.map(x => [x.kind, x.amount, x.count, x.reason]));
}
{
  const s = stand(); monate('2026-08', 5).forEach(d => { s.add(d, 'Muster Telekom', 'Handy', 20); s.add(d, 'Muster Telekom', 'DSL', 45); });
  const v = finde(s); ok(v.length === 2 && v.every(x => x.kind === 'neu' && x.count === 5), 'Zwei Verträge beim selben Anbieter bleiben zwei', v.map(x => [x.kind, x.amount, x.count]));
}
{ // drei verschieden teure Einkäufe im Monatstakt sind noch kein Vertrag
  const s = stand(); [22, 31, 47].forEach((a, i) => s.add(monate('2026-10', 3)[i], 'Friseur Muster', 'Kartenzahlung', a)); ok(!finde(s).length, 'Drei verschieden teure Besuche im Monatstakt: kein Vertrag', finde(s).map(x => [x.kind, x.amount, x.reason]));
}
{ // einmaliger Einkauf beim Vertragspartner: ähnlicher Betrag, falscher Tag
  const s = stand(); s.fix('Fitness', 29.9, 1, '2026-01-20'); monate('2026-07', 5, 1, '20').forEach(d => s.add(d, 'Fitnessclub Muster', 'Beitrag', 29.9, 'Fitness'));
  const e = s.add('2026-12-09', 'Fitnessclub Muster', 'Shirt', 27.5), t = s.add('2026-12-20', 'Fitnessclub Muster', 'Beitrag', 29.9); MP.applyDetections(s, []);
  ok(!e.ownRef && t.ownRef === 'Fitness', 'Ähnlicher Betrag am ungewohnten Tag verdrängt die echte Abbuchung nicht', [e.ownRef, t.ownRef]);
}
{ // neuer Preis, im selben Monat dazu ein Einkauf in ähnlicher Höhe
  const s = stand(); s.fix('Energie', 44.91, 1, '2026-01-25'); monate('2026-05', 4, 1, '25').forEach(d => s.add(d, 'Energie Muster', 'Abschlag', 44.91, 'Energie')); s.add('2026-09-20', 'Energie Muster', 'Einmalig', 30); monate('2026-09', 3, 1, '25').forEach(d => s.add(d, 'Energie Muster', 'Abschlag', 62.88));
  const v = finde(s); ok(v.length === 1 && v[0].kind === 'preis' && v[0].amount === 62.88, 'Neuer Preis wird auch neben einem Einkauf gefunden', v.map(x => [x.kind, x.amount, x.reason]));
}
// ---------- Funde der Zweitprüfung (26.12.2026) ----------
{ // Schulden: alte Raten nie von selbst nachtragen, sonst fällt die Restschuld auf 0
  const s = stand(); s.debts = [{ id: 'd1', name: 'Autokredit', principal: 2000, rate: 200, firstRate: '2026-12-05' }]; monate('2025-01', 23).forEach(d => s.add(d, 'Musterbank Kredit', 'Rate', 200)); s.add('2026-12-05', 'Musterbank Kredit', 'Rate', 200, 'Autokredit');
  const alt = MP.applyDetections(s, []), t = s.add('2027-01-05', 'Musterbank Kredit', 'Rate', 200), neu = MP.applyDetections(s, []);
  ok(alt === 0 && neu === 1 && t.ownRef === 'Autokredit' && !finde(s).some(x => x.kind === 'zuordnen'), 'Schulden: alte Raten bleiben unberührt, die nächste Rate wird zugeordnet', [alt, neu]);
}
{ // bezahlte Schuld nimmt nichts mehr an, die neue bei derselben Bank wird gefragt
  const s = stand(); s.debts = [{ id: 'd1', name: 'Sofa', principal: 300, rate: 100, firstRate: '2026-05-05' }, { id: 'd2', name: 'Fernseher', principal: 400, rate: 100, firstRate: '2026-09-05' }];
  monate('2026-05', 3).forEach(d => s.add(d, 'Kreditbank Muster', 'Rate', 100, 'Sofa')); monate('2026-09', 4).forEach(d => s.add(d, 'Kreditbank Muster', 'Rate', 100));
  const n = MP.applyDetections(s, []), v = finde(s); ok(n === 0 && v.length === 1 && v[0].kind === 'zuordnen' && v[0].name === 'Fernseher' && v[0].level === 'wahrscheinlich' && v[0].txIds.length === 4, 'Schulden: bezahlte Schuld bekommt nichts, die neue wird gefragt', [n, v.map(x => [x.kind, x.name, x.level, x.count])]);
}
{ // Zuordnen von selbst ist keine Änderung von Hand: Beim Abgleich gewinnt die Handarbeit vom anderen Gerät
  const s = stand(); s.fix('Fitness', 30, 1, '2026-01-05'); monate('2026-06', 4).forEach(d => s.add(d, 'Fitnessclub Muster', 'Beitrag', 30, 'Fitness')); const x = s.add('2026-10-05', 'Fitnessclub Muster', 'Beitrag', 30), y = s.add('2026-11-05', 'Fitnessclub Muster', 'Beitrag', 30); s.tx.forEach(t => { t.mt = 1000; }); s.mt = 1000;
  const { add, fix, ...rein } = s, kopie = o => JSON.parse(JSON.stringify(o)), A = kopie(rein), B = kopie(rein); MP.applyDetections(A, []); const id = (z, t) => z.tx.find(q => q.id === t.id);
  ok(id(A, x).ownRef === 'Fitness' && id(A, x).refAuto === 1 && id(A, x).mt === 1000, 'Von selbst zugeordnet: als solches vermerkt, Änderungszeit bleibt');
  Object.assign(id(A, x), { ownRef: '', nichtRef: ['Fitness'], mt: 2000 }); delete id(A, x).refAuto; Object.assign(id(A, y), { ownCat: 'Shopping', note: 'wichtig', mt: 2000 }); A.settings.buffer = 999; A.mt = 2000;
  MP.applyDetections(B, []); const M = MP.mergeState(B, A); MP.applyDetections(M, []);
  ok(!id(M, x).ownRef && id(M, y).note === 'wichtig' && M.settings.buffer === 999, 'Zweites Gerät mit altem Stand überschreibt keine Handarbeit', [id(M, x), id(M, y), M.settings.buffer]);
}
{ // eine einzige falsche Zuordnung lehrt nicht weiter, Beträge wandern nicht
  const s = stand(); s.fix('Videodienst', 12.99, 1, '2026-01-05'); s.add('2026-05-07', 'REWE Markt', 'Einkauf', 12.99, 'Videodienst'); [13.5, 14.2, 12.1, 15.3, 16.8, 18, 20].forEach((a, i) => s.add(MP.addDays('2026-06-05', i * 28), 'REWE Markt', 'Einkauf', a)); ok(MP.applyDetections(s, []) === 0, 'Ein falsch zugeordneter Einkauf zieht keine weiteren nach');
  const w = stand(); w.fix('Tarif', 20, 1, '2026-01-05'); [20, 20].forEach((a, i) => w.add(monate('2026-05', 2)[i], 'Funk Muster', 'Tarif', a, 'Tarif')); [22.5, 25.5, 29, 33].forEach((a, i) => w.add(monate('2026-07', 4)[i], 'Funk Muster', 'Tarif', a)); ok(MP.applyDetections(w, []) === 1, 'Steigt der Betrag immer weiter, wird ab 15 % gefragt');
}
{ // Rückgängig bei zwei Empfängernamen, auch was danach von selbst dazukam
  const s = stand(), r = s.fix('Strom', 50, 1, '2026-01-05'); monate('2026-05', 6).forEach((d, i) => s.add(d, i % 2 ? 'Stadtwerke Muster' : 'Netzwerk Beispiel', 'Abschlag', 50, 'Strom')); monate('2026-11', 2).forEach(d => s.add(d, 'Netzwerk Beispiel', 'Abschlag', 62)); s.tx.forEach(t => { t.mt = 1; });
  const vorher = s.tx.map(t => t.ownRef).join(), v = finde(s), m = nimm(s, v[0]); MP.applyDetections(s, []); const da = s.tx.every(t => t.ownRef === 'Strom'); MP.undoDetection(s, m);
  ok(da && r.amount === 50 && s.tx.map(t => t.ownRef).join() === vorher && MP.applyDetections(s, []) === 0, 'Rückgängig löst genau, was dazukam', s.tx.map(t => t.ownRef));
}
{ // Abstand und Betrag in einem Schritt
  const s = stand(), r = s.fix('Kfz', 240, 12, '2026-03-05'); monate('2026-03', 4, 3).forEach(d => s.add(d, 'Kfz Muster AG', 'Beitrag', 60, 'Kfz')); const v = finde(s), m = nimm(s, v[0]);
  ok(v[0].kind === 'abstand' && r.interval === 3 && r.amount === 60, 'Anderer Abstand: der Betrag wird mit angepasst, keine 960 € im Jahr', [v[0].kind, r.interval, r.amount]); MP.undoDetection(s, m); ok(r.amount === 240 && r.interval === 12, 'Rückgängig stellt beides wieder her');
}
{ // von Hand aufgehoben: auch das Merkmal auf dem Gerät lehrt nicht weiter
  const s = stand(); s.fix('Judo', 12.99, 1, '2026-11-05'); const t = s.add('2026-11-05', 'Judo Shop Muster', 'Gürtel', 12.99), m = nimm(s, finde(s)[0]); t.ownRef = ''; t.nichtRef = ['Judo']; s.add('2026-12-05', 'Judo Shop Muster', 'Hose', 12.99);
  ok(MP.applyDetections(s, [m]) === 0, 'Von Hand aufgehoben: nichts wird mehr still zugeordnet');
}
{ // Kredit: Raten vor der ersten eingetragenen Rate werden kein zweiter Vertrag
  const s = stand(); s.debts = [{ id: 'd1', name: 'Autokredit', principal: 2000, rate: 200, firstRate: '2026-12-05' }]; monate('2025-01', 23).forEach(d => s.add(d, 'Musterbank Kredit', 'Rate', 200)); s.add('2026-12-05', 'Musterbank Kredit', 'Rate', 200, 'Autokredit');
  ok(!finde(s).length, 'Kredit: alte Raten werden nicht als neuer Vertrag vorgeschlagen', finde(s).map(x => [x.kind, x.name, x.level]));
}
{ // Bestätigung aufgehoben: was CentPilot daraus gelernt und zugeordnet hat, löst sich mit
  const s = stand(); s.debts = [{ id: 'd1', name: 'Kredit', principal: 1000, rate: 100, firstRate: '2026-07-05' }]; const t = s.add('2026-07-05', 'Verein Muster', 'Beitrag', 100, 'Kredit'); monate('2026-08', 5).forEach(d => s.add(d, 'Verein Muster', 'Beitrag', 100));
  const n = MP.applyDetections(s, []); t.ownRef = ''; t.nichtRef = ['Kredit']; MP.applyDetections(s, []); ok(n === 5 && !s.tx.some(x => x.ownRef || x.refAuto) && MP.applyDetections(s, []) === 0, 'Bestätigung aufgehoben: die selbst zugeordneten Raten lösen sich mit', [n, s.tx.map(x => x.ownRef)]);
  const w = stand(); w.fix('Netz', 20, 1, '2026-06-05'); monate('2026-06', 3).forEach(d => w.add(d, 'Netz Muster', 'Tarif', 20, 'Netz')); monate('2026-09', 3).forEach(d => w.add(d, 'Netz Muster', 'Tarif', 20)); MP.applyDetections(w, []); w.recurring[0].name = 'Internet'; w.tx.forEach(x => { if (!x.refAuto) x.ownRef = 'Internet'; }); MP.applyDetections(w, []);
  ok(w.tx.every(x => x.ownRef === 'Internet'), 'Auf dem anderen Gerät umbenannt: selbst Zugeordnetes zieht mit', w.tx.map(x => x.ownRef));
}
{ // schwankender Betrag, falscher Abstand: Schnitt eintragen
  const s = stand(), r = s.fix('Wasser', 240, 12, '2026-03-05'); [50, 62, 55, 68].forEach((a, i) => s.add(monate('2026-03', 4, 3)[i], 'Wasserwerk Muster', 'Verbrauch', a, 'Wasser')); const v = finde(s); nimm(s, v[0]);
  ok(v[0].kind === 'abstand' && r.interval === 3 && r.amount === 58.75 && !finde(s).length, 'Anderer Abstand bei schwankendem Betrag: der Schnitt wird eingetragen', [v[0].kind, r.interval, r.amount]);
}
{ // eine falsche Bestätigung macht keinen „sicheren“ Vorschlag
  const s = stand(); s.fix('Handy', 15, 1, '2026-01-05'); s.add('2026-05-07', 'REWE Markt', 'Einkauf', 14.5, 'Handy'); [15, 16, 14, 16.5, 15.5, 17].forEach((a, i) => s.add(monate('2026-06', 6, 1, '08')[i], 'REWE Markt', 'Einkauf', a)); const v = finde(s);
  ok(MP.applyDetections(s, []) === 0 && !v.some(x => x.level === 'sicher'), 'Eine einzelne Bestätigung ergibt höchstens „wahrscheinlich“', v.map(x => [x.kind, x.level, x.reason]));
}
{ // zwei Verträge mit gleichem Betrag beim selben Anbieter: der Tag entscheidet
  const s = stand(); s.fix('Karte A', 30, 1, '2026-01-05'); s.fix('Karte B', 30, 1, '2026-01-12'); monate('2026-08', 3).forEach(d => s.add(d, 'Funk Muster', 'Tarif', 30, 'Karte A')); monate('2026-08', 3, 1, '12').forEach(d => s.add(d, 'Funk Muster', 'Tarif', 30, 'Karte B'));
  const a = s.add('2026-11-05', 'Funk Muster', 'Tarif', 30), b = s.add('2026-11-12', 'Funk Muster', 'Tarif', 30); MP.applyDetections(s, []); ok(a.ownRef === 'Karte A' && b.ownRef === 'Karte B', 'Gleicher Betrag, gleicher Anbieter: der Tag entscheidet', [a.ownRef, b.ownRef]);
}
// ---------- 7) „Nein“ gilt auf allen Geräten ----------
{
  const s = stand(); monate('2026-08', 5).forEach(d => s.add(d, 'Lesezirkel Muster', 'Lieferung', 20.4)); const v = finde(s)[0]; MP.ablehnen(s, v);
  s.add('2027-01-05', 'Lesezirkel Muster', 'Lieferung', 20.9); ok(!MP.detectRecurring(s, '2027-01-10').length, '„Nein“ hält auch, wenn sich der Betrag leicht ändert');
  const { add, fix, ...rein } = s, a = JSON.parse(JSON.stringify(rein)), b = JSON.parse(JSON.stringify({ ...rein, vertragNein: [] })), z = MP.mergeState(b, a);
  ok((z.state || z).vertragNein.length === 1, 'Abgleich PC und iPhone nimmt das „Nein“ mit', Object.keys(z));
  const no = { [v.sig]: 123 }, c = JSON.parse(JSON.stringify({ ...rein, vertragNein: [] })); const n1 = MP.neinAbgleichen(c, no), n2 = MP.neinAbgleichen(c, no);
  ok(n1 === 1 && n2 === 0 && c.vertragNein.length === 1 && !MP.detectRecurring(c, NOW).length, 'Altes „Nein“ vom Gerät wird genau einmal übernommen');
  c.deleted = { ['vn_' + v.sig]: Date.now() }; c.vertragNein = []; MP.neinAbgleichen(c, no); ok(!Object.keys(no).length && finde(c).length === 1, 'Wieder eingeblendet gilt auch für das alte Gerät');
}
// ---------- 8) Alte und kaputte Daten, Tempo ----------
{
  const leer = MP.emptyState(); delete leer.vertragNein; ok(MP.applyDetections(leer, []) === 0 && !MP.detectRecurring(leer, NOW).length, 'Leerer Stand ohne neue Liste: kein Fehler');
  const s = stand(); s.tx.push({ id: 'k1', date: '', payee: null, purpose: undefined, amount: 'x' }, { id: 'k2', date: '2026-12-01', amount: -5 }); s.fix('Leer', 0, 0, ''); s.add('2026-12-01', 'Etwas', '', 5, 'Leer');
  let e = ''; try { MP.applyDetections(s, [{ name: 'gibt es nicht' }]); finde(s); } catch (x) { e = x.stack; } ok(!e, 'Unvollständige Buchungen: kein Fehler', e);
  const g = stand(); for (let i = 0; i < 40; i++) { g.fix('Vertrag ' + i, 10 + i, 1, '2024-01-05'); monate('2024-01', 35).forEach((d, j) => g.add(d, 'Anbieter ' + String.fromCharCode(97 + i % 26) + 'x' + 'yz'[i % 2] + 'q', 'Beitrag', 10 + i, j < 34 ? 'Vertrag ' + i : '')); }
  for (let i = 0; i < 3600; i++) g.add(MP.addDays('2024-01-01', i % 1080), 'Laden ' + 'abcdefghij'[i % 10] + 'abcdefg'[i % 7] + 'mno', 'Kartenzahlung', 5 + i * 7 % 90);
  const t0 = Date.now(); MP.applyDetections(g, []); const t1 = Date.now(); finde(g); const t2 = Date.now(); console.log(`       ${g.tx.length} Buchungen: zuordnen ${t1 - t0} ms, erkennen ${t2 - t1} ms`); ok(t2 - t0 < 3000, 'Auch bei 5.000 Buchungen schnell');
}

(async () => {
  const url = process.argv[2];
  if (url) {
    const KEY = process.argv[3] || 'centpilot.dev.v1';
    const { chromium, devices } = require('playwright');
    const b = await chromium.launch(), ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
    await ctx.route(u => new URL(u).origin !== new URL(url).origin, r => r.abort()); // nur die geprüfte Seite selbst (lokal oder online), sonst nie nach draußen
    const p = await ctx.newPage(), errs = []; p.on('pageerror', x => errs.push(x.message));
    const tag = (m, d) => MP.addDays(MP.addMonths(MP.localToday(), -m), d || 0);
    // Miete (eigener Name, Standard-Regel „MIETE“), Versicherung mit neuem Preis, Rundfunk vierteljährlich gebucht, Netflix über PayPal, neuer Vertrag
    const s = stand(); s.settings.testDate = ''; s.settings.viewChosen = true; s.settings.startDate = tag(12); s.settings.startBalance = 1000; s.betaOk = true; s.welcome = false;
    s.fix('Meine Wohnung', 700, 1, tag(6, -2)); [5, 4, 3, 2, 1].forEach(m => s.add(tag(m, -2), 'Muster Immobilien GmbH', 'MIETE Wohnung 3', 700, 'Meine Wohnung')); const miete = s.add(tag(0, -2), 'Muster Immobilien GmbH', 'MIETE Wohnung 3', 700);
    s.fix('Versicherung X', 60, 1, tag(6, -3)); [4, 3, 2, 1].forEach(m => s.add(tag(m, -3), 'Muster Versicherung AG', 'Beitrag', 60, 'Versicherung X')); const teurer = s.add(tag(0, -3), 'Muster Versicherung AG', 'Beitrag', 75);
    s.fix('Rundfunk', 55.08, 1, tag(9, -4)); [9, 6, 3, 0].forEach(m => s.add(tag(m, -4), 'Rundfunk Muster', 'Beitrag', 55.08, 'Rundfunk'));
    [4, 3, 2, 1, 0].forEach(m => s.add(tag(m, -5), 'Lesezirkel Muster', 'Lieferung', 20.4));
    const { add, fix, ...rein } = s; rein.sync = null; rein.mt = 1000;
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, rein]);
    await p.goto(url + '#mehr/recurring'); await p.reload(); await p.waitForTimeout(900);
    const les = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY), klick = async (t, a) => { await p.click(`.li.erk:has-text("${t}") [data-act=${a}]`); await p.waitForTimeout(400); }, text = () => p.innerText('#view');
    const id = (x, i) => x.tx.find(t => t.id === i);
    ok(id(await les(), miete.id).ownRef === 'Meine Wohnung', 'App: Miete unter eigenem Namen wird beim Öffnen zugeordnet');
    { const x = await les(); ok(id(x, miete.id).refAuto === 1 && !id(x, miete.id).mt && x.mt === 1000, 'App: Zuordnen beim Öffnen zählt nicht als Änderung von Hand', [id(x, miete.id), x.mt]); }
    let v = await text();
    ok(/Neuer Preis: Versicherung X/.test(v) && /75,00 € statt 60,00 €/.test(v) && /Anderer Abstand: Rundfunk/.test(v) && !/Zuordnen: Meine Wohnung/.test(v) && (await p.$$('.li.erk')).length === 3, 'App: Fragen zu Preis und Abstand sichtbar, kein zweiter Vertrag', v.slice(0, 700));
    if (process.env.BILD) { await p.screenshot({ path: process.env.BILD + '-1.png', fullPage: false }); }
    await klick('Neuer Preis', 'erkYes'); let x = await les();
    ok(x.recurring.find(r => r.name === 'Versicherung X').amount === 75 && id(x, teurer.id).ownRef === 'Versicherung X' && /kostet jetzt 75,00/.test(await p.innerText('#toast')), 'App: neuer Preis übernommen');
    await p.click('#toast .undo'); await p.waitForTimeout(400); x = await les();
    ok(x.recurring.find(r => r.name === 'Versicherung X').amount === 60 && !id(x, teurer.id).ownRef && /Neuer Preis/.test(await text()), 'App: Rückgängig, die Frage steht wieder da');
    await klick('Neuer Preis', 'erkYes'); await klick('Anderer Abstand', 'erkYes'); x = await les(); ok(x.recurring.find(r => r.name === 'Rundfunk').interval === 3, 'App: Abstand übernommen');
    await klick('Lesezirkel', 'erkNo'); x = await les(); ok(x.vertragNein.length === 1 && !(await p.$('.li.erk')) && /ausgeblendet/.test(await text()), 'App: „Nein“ steht im gemeinsamen Stand');
    await p.reload(); await p.waitForTimeout(700); ok(!(await p.$('.li.erk')) && (await les()).vertragNein.length === 1, 'App: „Nein“ bleibt nach dem Neuladen, nicht doppelt');
    await p.click('[data-act=erkWieder]'); await p.waitForTimeout(400); x = await les(); ok(!x.vertragNein.length && !!(await p.$('.li.erk:has-text("Lesezirkel")')), 'App: „Wieder anzeigen“ holt den Vorschlag zurück');
    await p.reload(); await p.waitForTimeout(700); ok(!!(await p.$('.li.erk:has-text("Lesezirkel")')), 'App: und er bleibt da');
    // Was wurde gelernt? Steht im Eintrag
    await p.click('.li:not(.erk):has-text("Versicherung X")'); await p.waitForTimeout(400); const g = await p.innerText('#sheet .gelernt');
    ok(/Gelernt aus 5 Buchungen: monatlich/.test(g) && /75,00/.test(g) && /Muster Versicherung/i.test(g), 'App: Eintrag zeigt, was gelernt wurde', g);
    if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '-2.png' });
    // Umbenennen: Zuordnung und Lernen gehen mit
    await p.fill('#entForm input[name=name]', 'Haftpflicht'); await p.click('#entForm .acts button.btn:not(.sec):not(.dang)'); await p.waitForTimeout(500); x = await les();
    ok(x.tx.filter(t => t.ownRef === 'Haftpflicht').length === 5 && !x.tx.some(t => t.ownRef === 'Versicherung X') && x.recurring.length === 3, 'App: Umbenennen nimmt alles mit');
    // Zuordnung von Hand aufheben: bleibt aufgehoben
    await p.evaluate(() => { location.hash = '#umsaetze'; }); await p.waitForTimeout(500);
    await p.click('.li:has-text("Muster Immobilien")'); await p.waitForTimeout(400);
    await p.evaluate(() => { const d = document.querySelector('#txForm details'); if (d) d.open = true; }); await p.selectOption('#txForm select[name=ownRef]', ''); await p.click('#txForm .acts button.btn:not(.dang)'); await p.waitForTimeout(500); await p.reload(); await p.waitForTimeout(700); x = await les();
    const frei = x.tx.filter(t => (t.nichtRef || []).includes('Meine Wohnung')); ok(frei.length === 1 && !frei[0].ownRef, 'App: von Hand aufgehobene Zuordnung bleibt aufgehoben', frei);
    // Zweiter Start ändert nichts mehr
    const v1 = JSON.stringify((await les()).tx); await p.evaluate(() => { location.hash = '#heute'; }); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(700); ok(JSON.stringify((await les()).tx) === v1, 'App: erneutes Öffnen ändert keine Buchung');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'App: nichts ragt seitlich heraus');
    ok(!errs.length, 'App: keine Fehlermeldung', errs);
    await b.close();
  }
  console.log(fails ? fails + ' Fehler' : 'Lernende Verträge ok'); process.exit(fails ? 1 : 0);
})();
