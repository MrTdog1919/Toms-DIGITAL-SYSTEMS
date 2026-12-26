// Kategorien (v0.40.0): node tests/kategorien-test.js [http://localhost:8000/ moneypilot.v1]
// Ohne Adresse nur der Rechenkern, mit Adresse zusätzlich „Einsortieren“ im Browser. Nur erfundene Buchungen.
const fs = require('fs'), path = require('path');
const kern = f => new Function(fs.readFileSync(f, 'utf8') + ';return MP')();
const MP = kern(process.env.KERN || path.join(__dirname, '..', 'core.js'));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
let n = 0;
const tx = (payee, purpose = '', amount = -10, extra = {}) => ({ id: 't' + (++n), date: '2026-12-10', payee, purpose, amount, ownCat: '', ownRef: '', note: '', ...extra });
const kat = (payee, purpose, amount) => MP.classify(MP.emptyState(), tx(payee, purpose, amount)).cat;

(async () => {
  // 1) Bekannte Namen, die am Muster vorbeigingen (Punkt, Apostroph, &, +)
  for (const [p, soll] of [["McDonald's Berlin", 'Essen gehen'], ['UBER *EATS', 'Essen gehen'], ['Dean&David', 'Essen gehen'], ['APPLE.COM/BILL', 'Streaming & Abos'], ['RTL+', 'Streaming & Abos'], ['E.ON Energie', 'Energie'], ['www.bahn.de', 'Mobilität'], ['UBER *TRIP', 'Mobilität']])
    ok(kat(p) === soll, `${p} → ${soll} (${kat(p)})`);
  // 2) Zusammengesetzte Wörter
  for (const [p, soll] of [['Löwenapotheke Musterstadt', 'Gesundheit'], ['Stadtbäckerei Muster', 'Lebensmittel'], ['Zahnarztpraxis Dr. Beispiel', 'Gesundheit'], ['Getränkemarkt Muster', 'Lebensmittel'], ['Musterautohaus GmbH', 'Mobilität'], ['Dönerhaus Beispiel', 'Essen gehen'], ['Spätkauf Muster', 'Lebensmittel'], ['Buchladen Seitenweise', 'Shopping'], ['Bargeldauszahlung', 'Sonstige Ausgaben'], ['Fitness Beispiel', 'Freizeit'], ['Bäcker Beispiel', 'Lebensmittel'], ['Fahrradversicherung Muster', 'Versicherung']])
    ok(kat(p) === soll, `${p} → ${soll} (${kat(p)})`);
  // 3) Keine falschen Treffer
  for (const p of ['Hamburger Sparkasse', 'Brandenburger Hof Verwaltung', 'Max Mustermann', 'Kreditkartenabrechnung', 'Barbara Beispiel', 'Optimus Handel', 'Thomas Bäcker', 'Max Burger'])
    ok(kat(p) === 'Unkategorisiert', `${p} bleibt offen (${kat(p)})`);
  ok(kat('Musterversicherung', '', 50) === 'Sonstige Einnahmen', 'Geldeingang bekommt keine Ausgaben-Kategorie');
  // 4) Vertrag gibt seine Kategorie weiter
  { const s = MP.emptyState(); s.recurring = [{ id: 'r1', name: 'Musikschule', cat: 'Freizeit', amount: 40, interval: 1, first: '2026-01-01' }]; s.debts = [{ id: 'd1', name: 'Laptop', principal: 600, firstRate: '2026-01-01', rate: 50 }];
    ok(MP.classify(s, tx('Muster eV', '', -40, { ownRef: 'Musikschule' })).cat === 'Freizeit', 'Buchung mit Bezug übernimmt die Kategorie des Vertrags');
    ok(MP.classify(s, tx('Musterbank', '', -50, { ownRef: 'Laptop' })).cat === 'Kredit & Raten', 'Rate einer Schuld → Kredit & Raten');
    ok(MP.classify(s, tx('Muster eV', '', -40, { ownRef: 'Musikschule', ownCat: 'Shopping' })).cat === 'Shopping', 'Eigene Wahl geht vor'); }
  // 5) Gruppen
  const s = MP.emptyState();
  s.tx = [...[1, 2, 3].map(i => tx('KRIMSKRAMS ' + i + ' MUSTERSTADT', '', -i)), tx('Erika Beispiel', 'Danke'), tx('Erika Beispiel', 'Essen'),
    tx('PayPal Europe S.a.r.l.', '1234 . Bastelwelt, Ihr Einkauf bei Bastelwelt'), tx('PayPal Europe S.a.r.l.', '99 . Fotolabor, Ihr Einkauf bei Fotolabor'), tx('PayPal Europe S.a.r.l.', '55 PP'), tx('PayPal Europe S.a.r.l.', '56 PP'), tx('REWE', '')];
  const g = MP.ohneKategorie(MP.compute(s, '2026-12-20'));
  ok(g.length === 6 && g[0].n === 3 && /^KRIMSKRAMS/.test(g[0].name) && g[0].summe === 6, `Gruppen nach Laden, größte zuerst (${g.map(x => x.n + '× ' + x.name).join(' | ')})`);
  ok(g.some(x => x.name === 'Bastelwelt') && g.some(x => x.name === 'Fotolabor') && g.filter(x => /^PayPal/.test(x.name)).every(x => x.n === 1), 'PayPal: nach Laden getrennt, unbekannte einzeln');
  ok(g.reduce((a, x) => a + x.n, 0) === MP.compute(s, '2026-12-20').uncategorized, 'Jede offene Buchung ist in genau einer Gruppe');
  const vor = JSON.stringify([s.rules, s.tx.map(t => t.ownCat)]);
  const m = MP.gruppeEinsortieren(s, g[0].ids, 'Shopping');
  ok(m.wort === 'krimskrams' && MP.compute(s, '2026-12-20').uncategorized === 6, 'Eine Antwort sortiert alle drei ein (' + m.wort + ')');
  ok(MP.classify(s, tx('Krimskrams 77 Berlin')).cat === 'Shopping', 'Gilt auch für neue Buchungen');
  MP.gruppeZurueck(s, m); ok(JSON.stringify([s.rules, s.tx.map(t => t.ownCat)]) === vor, 'Rückgängig stellt genau den alten Stand her');
  const pp = g.find(x => x.key.startsWith('einzeln ')), m2 = MP.gruppeEinsortieren(s, pp.ids, 'Freizeit');
  ok(!m2.wort && m2.einzeln.length === 1 && MP.compute(s, '2026-12-20').uncategorized === 8, 'PayPal ohne Laden: nur diese eine Buchung, keine Regel');
  MP.gruppeZurueck(s, m2); ok(JSON.stringify([s.rules, s.tx.map(t => t.ownCat)]) === vor, 'Auch das lässt sich zurücknehmen');
  { const x = MP.emptyState(); x.tx = [tx('Muster Verein', ''), tx('Muster Verein Ausflug', '')]; ok(MP.gruppenWort(x, [x.tx[0].id]) === '', 'Name träfe auch andere Buchungen: keine Regel'); }
  // Regeln aus „Einsortieren“ sind eng: nur Ausgaben, nur dieser Empfänger, nur ganze Wörter
  { const x = MP.emptyState(); x.tx = [tx('Anna', 'Danke')]; const r = MP.gruppeEinsortieren(x, [x.tx[0].id], 'Shopping'), k = (...a) => MP.classify(x, tx(...a)).cat;
    ok(r.wort === 'anna' && k('Anna', 'Pizza-Abend') === 'Shopping' && k('Johanna Muster') === 'Unkategorisiert' && k('Annabell') === 'Unkategorisiert' && k('Max Muster', 'für Anna') === 'Unkategorisiert' && k('Anna', '', 30) === 'Sonstige Einnahmen', 'Regel „Anna“ trifft weder Johanna noch den Zweck noch Geldeingänge'); }
  { const x = MP.emptyState(); x.tx = [tx('', 'Rechnung 4711'), tx('', 'Einkauf')]; ok(x.tx.every(t => MP.gruppenWort(x, [t.id]) === ''), 'Buchung ohne Empfänger: keine Regel'); }
  // Gleicher Anfang, verschiedene Empfänger: wird gezeigt und lässt sich trennen
  { const x = MP.emptyState(); x.tx = [tx('Stadt Musterstadt Kita'), tx('Stadt Musterstadt Ordnungsamt'), tx('Stadt Musterstadt Kita')]; const c = MP.compute(x, '2026-12-20'), a = MP.ohneKategorie(c), b = MP.ohneKategorie(c, new Set([a[0].key]));
    ok(a.length === 1 && a[0].namen.length === 2 && b.length === 2 && b[0].n === 2 && MP.gruppenWort(x, b[0].ids) === 'stadt musterstadt kita', 'Verschiedene Empfänger mit gleichem Anfang lassen sich getrennt fragen'); }
  // Gerätesync: beide Geräte geändert, die Regel bleibt. Zurückgenommen bleibt sie weg.
  { const bau = () => { const x = MP.emptyState(); x.tx = ['a', 'b', 'c'].map(id => ({ ...tx('Krimskrams ' + id.charCodeAt(0)), id })); return x; }, x = bau(), y = bau(), r = MP.gruppeEinsortieren(x, ['a', 'b', 'c'], 'Shopping'); x.mt = 1000; y.mt = 2000;
    const offen = s => MP.compute(s, '2026-12-20').uncategorized; ok(offen(MP.mergeState(x, y)) === 0 && offen(MP.mergeState(y, x)) === 0, 'Gerätesync: Einsortiertes bleibt, auch wenn das andere Gerät neuer ist');
    const alt = JSON.parse(JSON.stringify(x)); MP.gruppeZurueck(x, r); ok(offen(MP.mergeState(alt, x)) === 3 && offen(MP.mergeState(x, alt)) === 3, 'Gerätesync: Zurückgenommenes kommt nicht wieder'); }
  { const x = MP.emptyState(); x.tx = [tx('Tom 1'), tx('Tom 2')]; const r = MP.gruppeEinsortieren(x, x.tx.map(t => t.id), 'Freizeit'); ok(!r.wort && r.einzeln.length === 2, 'Zu kurzer Name: keine Regel, Buchungen trotzdem einsortiert'); }
  // 6) Ausblick über ein Jahr: Raten enden, wenn die Schuld bezahlt ist
  { const x = MP.emptyState(); x.settings.startDate = '2026-12-01'; x.settings.startBalance = 1000; x.debts = [{ id: 'd', name: 'Laptop', principal: 120, firstRate: '2027-01-05', rate: 50 }];
    const l = MP.compute(x, '2026-12-20', null, 370).forecast.list.map(f => f.amount); ok(JSON.stringify(l) === '[-50,-50,-20]', 'Raten enden mit der Schuld ' + JSON.stringify(l));
    ok(MP.compute(x, '2026-12-20').forecast.days === 30, 'Ausblick sonst weiter 30 Tage'); }

  const url = process.argv[2], KEY = process.argv[3] || 'moneypilot.v1';
  if (url) {
    const { chromium, devices } = require('playwright'), b = await chromium.launch();
    const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' }); await ctx.route('**/*supabase.co/**', r => r.abort());
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url + 'wartung.html');
    const st = MP.emptyState(), heute = MP.localToday(); Object.assign(st, { welcome: false, betaOk: true, betaSince: Date.now() }); Object.assign(st.settings, { viewChosen: true, startDate: MP.monthStart(heute), startBalance: 900 });
    st.recurring = [{ id: 'r', name: 'Miete', type: 'Fixkosten', cat: 'Wohnen', amount: 300, interval: 1, first: heute, cancelled: '' }];
    st.tx = [...Array(12).keys()].map(i => tx('Krimskrams <b>' + i + '</b> Musterstadt', 'Karte', -5, { date: heute })).concat([1, 2].map(() => tx('Erika Beispiel', 'Danke', -20, { date: heute })), tx('Zauberbude', '', -7, { date: heute }));
    await p.evaluate(([k, s]) => { localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.einricht', JSON.stringify({ fertig: true })); localStorage.setItem(k + '.logos', 'aus'); }, [KEY, st]);
    const lies = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY), offen = async () => MP.compute(await lies()).uncategorized;
    await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
    ok(/15 Buchungen ohne Kategorie/.test(await p.innerText('#eiKarte')) && /Von 3 Empfängern/.test(await p.innerText('#eiKarte')), 'Karte nennt Buchungen und Empfänger');
    await p.click('[data-act=einsortieren]'); await p.waitForTimeout(350);
    ok(/Krimskrams <b>/.test(await p.innerText('#eiForm')) && /12 Buchungen/.test(await p.innerText('#eiForm')), 'Größte Gruppe zuerst, Name als reiner Text');
    ok(await p.$$eval('#eiForm [data-ei]', l => l.length > 10 && l.every(x => x.getBoundingClientRect().height >= 44)), 'Alle Kategorien als große Knöpfe');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Keine waagerechte Verschiebung');
    const platz = () => p.$eval('#eiForm [data-ei="Shopping"]', n => Math.round(n.getBoundingClientRect().top)), y0 = await platz();
    await p.click('#eiForm [data-ei="Shopping"]'); await p.waitForTimeout(100);
    await p.click('#eiForm [data-ei="Lebensmittel"]'); await p.waitForTimeout(400);
    ok(await offen() === 3, 'Doppeltipp: der nächste Empfänger wird nicht mit einsortiert');
    ok(Math.abs(await platz() - y0) <= 2, 'Die Kategorien bleiben beim nächsten Empfänger am gleichen Platz');
    ok(await offen() === 3 && /Erika Beispiel/.test(await p.innerText('#eiForm')), 'Ein Tipp sortiert 12 ein, dann kommt der nächste Empfänger');
    ok((await lies()).rules.some(r => r.word.startsWith('krimskrams') && r.cat === 'Shopping'), 'Regel für künftige Buchungen steht unter Regeln');
    await p.click('#eiForm [data-eizurueck]'); await p.waitForTimeout(450);
    ok(await offen() === 15 && !(await lies()).rules.some(r => r.word.startsWith('krimskrams')) && /Krimskrams/.test(await p.innerText('#eiForm')), 'Rückgängig: alles wie vorher, Empfänger ist wieder dran');
    await p.click('#eiForm [data-ei="Shopping"]'); await p.waitForTimeout(450); await p.click('#eiForm [data-eiweiter]'); await p.waitForTimeout(450);
    ok(/Zauberbude/.test(await p.innerText('#eiForm')), 'Überspringen geht weiter, ohne etwas zu ändern');
    await p.click('#eiForm [data-ei="Freizeit"]'); await p.waitForTimeout(250);
    ok(await offen() === 2 && /Fertig für jetzt/.test(await p.innerText('#sheet')), 'Am Ende: klare Schlussmeldung mit dem Rest');
    await p.click('#sheet [data-close]'); await p.waitForTimeout(300);
    ok(/2 Buchungen ohne Kategorie/.test(await p.innerText('#eiKarte')), 'Karte zeigt den neuen Stand');
    ok(!errs.length, 'Keine Skriptfehler ' + errs.join(' | ')); await b.close();
  }
  console.log(fails ? `${fails} FEHLER` : 'Kategorien ok'); process.exit(fails ? 1 : 0);
})();
