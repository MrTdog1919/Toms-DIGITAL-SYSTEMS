// Erkennung Abos & Fixkosten (nur fiktive Beispieldaten).
// Rechenkern:  node tests/erkennung-test.js
// + Browser:   node tests/erkennung-test.js http://localhost:8000/dev/ centpilot.dev.v1
const path = require('path');
const MP = require(path.join(__dirname, '..', 'dev', 'core.js'));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };

function sample() {
  const s = MP.demoState();
  const add = (date, payee, purpose, amount) => s.tx.push({ id: 'x' + s.tx.length, date, payee, purpose, amount, ownCat: '', ownRef: '', note: '' });
  for (const m of ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']) {
    add(m + '-12', 'PAYPAL *SPOTIFY', 'Spotify P0000 Beispiel', -10.99);       // Abo über PayPal
    add(m + '-02', 'Stadtwerke Muster', 'ABSCHLAG Gas Vertrag 0000', -60);     // Fixkosten
  }
  add('2026-07-21', 'REWE Markt GmbH', 'Kartenzahlung', -45); add('2026-08-19', 'REWE Markt GmbH', 'Kartenzahlung', -52.3);
  add('2026-09-22', 'REWE Markt GmbH', 'Kartenzahlung', -38.1);                // Einkauf: kein Abo
  add('2025-11-28', 'Muster Haftpflicht AG', 'Beitrag 2026', -64.2); add('2026-11-27', 'Muster Haftpflicht AG', 'Beitrag 2027', -66.9); // jährlich, Preis leicht erhöht
  add('2026-11-14', 'FunkNetz Mobil GmbH', 'Rechnung 11/2026', -20);           // gehört zu angelegtem „Handyvertrag“
  add('2026-09-03', 'Lesezirkel Muster', 'Kd 12345678 DE89 3704 0044 0532 0130 00', -9.9); add('2026-11-20', 'Lesezirkel Muster', 'Lieferung', -9.9); // unregelmäßig → Fall für die KI
  add('2026-03-05', 'Altabo Beispiel', 'Monatsabo', -7.99); add('2026-04-05', 'Altabo Beispiel', 'Monatsabo', -7.99); // längst beendet
  s.settings.testDate = '2026-11-30';
  return s;
}

// 1) Erkennen
let s = sample();
const sug = MP.detectRecurring(s, '2026-11-30');
const by = n => sug.find(x => x.name === n);
const sp = by('Spotify');
ok(sp && sp.kind === 'neu' && sp.type === 'Abo' && sp.interval === 1 && sp.amount === 10.99 && sp.level === 'sicher', 'Spotify über PayPal: monatliches Abo, sicher');
const gas = sug.find(x => x.key === 'stadtwerke muster');
ok(gas && gas.type === 'Fixkosten' && gas.cat === 'Energie' && gas.name === 'Stadtwerke Muster', 'Stadtwerke: Fixkosten, Kategorie Energie, Name vom Empfänger');
const hp = sug.find(x => x.key === 'muster haftpflicht');
ok(hp && hp.interval === 12 && hp.amount === 66.9, 'Haftpflicht: jährlich erkannt, trotz Preiserhöhung, aktueller Betrag');
ok(by('Podwelt') && by('Podwelt').type === 'Abo', 'Demo-Abo „Podwelt“ (2× gleicher Betrag, „Monatsabo“) erkannt');
ok(!sug.some(x => /rewe/.test(x.key)), 'Wechselnde Einkäufe (REWE) sind kein Abo');
ok(!sug.some(x => /aral|shell/.test(x.key)), 'Tanken ist kein Abo');
ok(!sug.some(x => /altabo/.test(x.key)), 'Lange beendetes Abo wird nicht mehr vorgeschlagen');
ok(!sug.some(x => x.kind === 'neu' && /netflix|hausverwaltung/.test(x.key)), 'Schon angelegte Posten (Netflix, Miete) nicht doppelt');
const z = sug.find(x => x.kind === 'zuordnen' && x.name === 'Handyvertrag');
ok(z && z.txIds.length === 1, 'Neue Buchung ohne Bezug wird dem angelegten „Handyvertrag“ zugeordnet');
ok(sug[0].kind === 'zuordnen', 'Zuordnungen stehen oben');
ok(MP.payeeKey({ payee: 'NETFLIX.COM 0000', purpose: '' }) === 'netflix', 'Empfänger bereinigt: NETFLIX.COM 0000 → netflix');

// 2) Ablehnen: Vorschlag verschwindet
const no = { [sp.sig]: Date.now() };
ok(!MP.detectRecurring(s, '2026-11-30', no).some(x => x.name === 'Spotify'), 'Abgelehnter Vorschlag bleibt weg');

// 3) Übernehmen: Posten angelegt, Buchungen zugeordnet, Budget zählt nicht doppelt
const restBefore = MP.compute(s).rest;
const mark = MP.acceptDetection(s, sp);
const r = s.recurring.find(x => x.name === 'Spotify');
ok(r && r.type === 'Abo' && r.interval === 1 && r.first === '2026-07-12' && r.auto, 'Übernehmen legt Abo an (erste Abbuchung = erster Fund)');
ok(s.tx.filter(t => t.ownRef === 'Spotify').length === 5, 'Alle 5 Spotify-Buchungen zugeordnet');
ok(MP.compute(s).rest === restBefore, 'November schon gebucht → Restbudget unverändert (keine Doppelzählung)');
ok(!MP.detectRecurring(s, '2026-11-30').some(x => x.name === 'Spotify'), 'Nach Übernehmen kein Vorschlag mehr');
const mz = MP.acceptDetection(s, z);
ok(s.tx.find(t => t.id === z.txIds[0]).ownRef === 'Handyvertrag' && mz.name === 'Handyvertrag', 'Zuordnen setzt Bezug „Handyvertrag“');

// 4) Neue Bankbuchung nach Bestätigung → automatisch zugeordnet
s.tx.push({ id: 'neu1', date: '2026-12-12', payee: 'PAYPAL *SPOTIFY', purpose: 'Spotify P0000 Beispiel', amount: -11.99, ownCat: '', ownRef: '', note: '' });
s.tx.push({ id: 'neu2', date: '2026-12-13', payee: 'PAYPAL *SPOTIFY', purpose: 'Geschenkkarte', amount: -50, ownCat: '', ownRef: '', note: '' });
const m1 = { ...mark, rec: { ...r } };
ok(MP.applyDetections(s, [m1]) === 1 && s.tx.find(t => t.id === 'neu1').ownRef === 'Spotify' && !s.tx.find(t => t.id === 'neu2').ownRef, 'Neue Abbuchung (Preis +1 €) automatisch zugeordnet, andere Beträge nicht');
// 5) Stand vom anderen Gerät ersetzt die Kopie → Posten wird wiederhergestellt, gelöschter nicht
s.recurring = s.recurring.filter(x => x.name !== 'Spotify');
ok(MP.applyDetections(s, [m1]) === 1 && s.recurring.some(x => x.name === 'Spotify'), 'Fehlender bestätigter Posten wird wiederhergestellt');
s.recurring = s.recurring.filter(x => x.name !== 'Spotify'); s.deleted = { [r.id]: Date.now() };
MP.applyDetections(s, [m1]); // löst die von selbst zugeordnete Buchung, danach ändert sich nichts mehr
ok(MP.applyDetections(s, [m1]) === 0 && !s.recurring.some(x => x.name === 'Spotify') && !s.tx.find(t => t.id === 'neu1').ownRef, 'Gelöschter Posten kommt nicht zurück');
// 6) Leerer Stand / Einnahmen / Umbuchungen
ok(MP.detectRecurring(MP.emptyState()).length === 0, 'Leerer Stand: keine Vorschläge, kein Fehler');
const e = MP.emptyState(); ['2026-09-01', '2026-10-01', '2026-11-01'].forEach((d, i) => e.tx.push({ id: 'g' + i, date: d, payee: 'Arbeitgeber Muster', purpose: 'GEHALT', amount: 2000 }));
ok(MP.detectRecurring(e, '2026-11-15').length === 0, 'Gehalt (Einnahme) ist kein Abo');

// 7) KI-Hilfe: nur unklare Gruppen, Nummern maskiert, Antwort wird normaler Vorschlag
{
  const k = sample();
  const sg = MP.detectRecurring(k, '2026-11-30');
  const cand = MP.kiCandidates(k, '2026-11-30', sg);
  const lz = cand.find(g => g.id === 'lesezirkel muster');
  ok(lz && !cand.some(g => sg.some(x => x.key === g.id)), 'KI bekommt nur Gruppen, die die Regeln nicht schon erkannt haben');
  const first = MP.kiCandidates(k, '2026-11-30', [], {}).find(g => g.id === 'lesezirkel muster');
  ok(first && !/\d{4}/.test(JSON.stringify(cand.map(({ txIds, dates, ...g }) => g))), 'Lange Nummern (Kundennr., IBAN) werden nicht gesendet');
  const ks = MP.kiToSuggestion(k, lz, { recurring: true, type: 'Abo', name: 'Lesezirkel', cat: 'Freizeit', interval: 1, confidence: 82, reason: 'Zeitschriften-Abo' });
  ok(ks && ks.kind === 'neu' && ks.source === 'ki' && ks.cat === 'Freizeit' && ks.txIds.length === 2 && ks.level === 'sicher', 'KI-Antwort → Vorschlag mit Übernehmen/Nein');
  ok(!MP.kiToSuggestion(k, lz, { recurring: false, type: 'Keins', confidence: 90 }) && !MP.kiToSuggestion(k, lz, { recurring: true, type: 'Abo', confidence: 40 }), 'Kein Abo oder unsicher → kein Vorschlag');
  ok(MP.kiToSuggestion(k, lz, { recurring: true, type: 'Abo', name: 'X', cat: 'Gibtsnicht', interval: 7, confidence: 90 }).cat === 'Streaming & Abos', 'Unbekannte Kategorie/Intervall der KI werden abgefangen');
}

(async () => {
  const url = process.argv[2];
  if (url) {
    const KEY = process.argv[3] || 'centpilot.dev.v1';
    const { chromium, devices } = require('playwright');
    const b = await chromium.launch();
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    let kiCalls = 0, kiBody = null;
    await ctx.route('**/functions/v1/ki-erkennung', async r => {
      kiCalls++; kiBody = JSON.parse(r.request().postData() || '{}');
      const ids = (kiBody.groups || []).map(g => g.id);
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, results: ids.map(id => id === 'lesezirkel muster' ? { id, recurring: true, type: 'Abo', name: 'Lesezirkel', cat: 'Freizeit', interval: 1, confidence: 85, reason: 'Zeitschriften-Abo' } : { id, recurring: false, type: 'Keins', name: '', cat: '', interval: 0, confidence: 90, reason: 'Einkauf' }) }) });
    });
    await ctx.route('**/functions/v1/mp-sync/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"version":0,"data":null,"tx":[],"banks":[]}' }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', x => errs.push(x.message));
    await p.goto(url); await p.waitForTimeout(300);
    const st = sample(); st.demo = false; st.welcome = false; st.betaOk = true; st.settings.viewChosen = true;
    await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, st]);
    await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(800);
    await p.evaluate(() => { const d = document.querySelector('details.todo-more'); if (d) d.open = true; });
    const home = await p.innerText('#view');
    ok(/Vorschläge: Abos & Fixkosten erkannt/.test(home), 'Heute: Hinweis „Vorschläge: Abos & Fixkosten erkannt“');
    await p.evaluate(() => { location.hash = '#mehr/recurring'; }); await p.waitForTimeout(500);
    let v = await p.innerText('#view');
    ok(v.includes('Automatisch erkannt') && v.includes('Spotify') && v.includes('Zuordnen: Handyvertrag'), 'Fixkosten & Abos: Vorschläge sichtbar');
    const n0 = await p.$$eval('.li.erk', x => x.length);
    await p.click('.li.erk:has-text("Spotify") [data-act=erkYes]'); await p.waitForTimeout(400);
    const s1 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    ok(s1.recurring.some(x => x.name === 'Spotify') && s1.tx.filter(t => t.ownRef === 'Spotify').length === 5, 'Übernehmen: Abo angelegt + Buchungen zugeordnet');
    ok((await p.innerText('#toast')).includes('Spotify'), 'Rückmeldung nach Übernehmen');
    await p.click('#toast .undo'); await p.waitForTimeout(400);
    const s2 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    ok(!s2.recurring.some(x => x.name === 'Spotify') && !s2.tx.some(t => t.ownRef === 'Spotify'), 'Rückgängig nimmt alles zurück');
    await p.click('.li.erk:has-text("Podwelt") [data-act=erkNo]'); await p.waitForTimeout(400);
    ok(!(await p.innerText('#view')).includes('Podwelt') && (await p.$$eval('.li.erk', x => x.length)) === n0 - 1, 'Nein: Vorschlag ausgeblendet');
    ok(await p.evaluate(k => Object.keys(JSON.parse(localStorage.getItem(k + '.erkennung')).no).length === 1, KEY), 'Ablehnung wird gemerkt');
    await p.click('.li.erk:has-text("Stadtwerke") [data-act=erkEdit]'); await p.waitForTimeout(300);
    await p.fill('#entForm input[name=name]', 'Gas'); await p.click('#entForm .acts button.btn:not(.sec):not(.dang)'); await p.waitForTimeout(400);
    const s3 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    ok(s3.recurring.some(x => x.name === 'Gas' && x.cat === 'Energie') && s3.tx.filter(t => t.ownRef === 'Gas').length === 5, 'Anpassen: eigener Name, Buchungen zugeordnet');
    const all = await p.$('[data-act=erkAll]');
    if (all) { await all.click(); await p.waitForTimeout(400); }
    v = await p.innerText('#view');
    ok(!v.includes('Zuordnen: Handyvertrag'), 'Alle sicheren übernehmen');
    // KI-Hilfe: ohne Sync-Passwort kein Knopf; mit: erst Nachfrage, dann Vorschlag mit KI-Zeichen
    ok(!(await p.$('[data-act=erkKiAsk]')), 'Ohne Sync-Passwort kein KI-Knopf');
    await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.sync = { token: 'test-token', lastPull: Date.now() }; s.cloudVer = 1; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
    await p.reload(); await p.waitForTimeout(600);
    await p.evaluate(() => { location.hash = '#heute'; }); await p.waitForTimeout(200);
    await p.evaluate(() => { location.hash = '#mehr/recurring'; }); await p.waitForTimeout(500);
    if (process.env.BETA === '1') {
      // Beta: keine KI, kein Server – auch mit Sync-Daten kein KI-Knopf und kein Aufruf
      ok(!(await p.$('[data-act=erkKiAsk]')) && kiCalls === 0, 'Beta: kein KI-Knopf, nichts gesendet');
      ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
      await b.close(); console.log(fails ? `${fails} FEHLER` : 'Erkennung ok'); process.exit(fails ? 1 : 0);
    }
    await p.click('[data-act=erkKiAsk]'); await p.waitForTimeout(200);
    ok((await p.innerText('#view')).includes('keine IBAN') && kiCalls === 0, 'Erst Nachfrage mit Datenschutz-Hinweis, noch nichts gesendet');
    await p.click('[data-act=erkKiGo]'); await p.waitForTimeout(800);
    ok(kiCalls === 1 && kiBody.groups.some(g => g.id === 'lesezirkel muster') && !JSON.stringify(kiBody).includes('txIds') && !/\d{5}/.test(JSON.stringify(kiBody.groups.map(g => g.payee + g.purpose))), 'Sendet nur unklare Gruppen, ohne IDs und lange Nummern');
    v = await p.innerText('#view');
    ok(v.includes('Lesezirkel') && v.includes('KI'), 'KI-Vorschlag erscheint mit KI-Zeichen');
    await p.click('.li.erk:has-text("Lesezirkel") [data-act=erkYes]'); await p.waitForTimeout(400);
    const s4 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    ok(s4.recurring.some(x => x.name === 'Lesezirkel') && s4.tx.filter(t => t.ownRef === 'Lesezirkel').length === 2, 'KI-Vorschlag übernehmen legt Abo an');
    await p.click('[data-act=erkKiAsk]'); await p.waitForTimeout(200); await p.click('[data-act=erkKiGo]'); await p.waitForTimeout(600);
    ok(kiCalls === 1 || !kiBody.groups.some(g => /rewe/.test(g.id)), '„Kein Abo“-Antworten werden nicht erneut gesendet');
    ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
    await b.close();
  }
  console.log(fails ? `${fails} FEHLER` : 'Erkennung ok');
  process.exit(fails ? 1 : 0);
})();
