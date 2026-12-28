// Kategorien (v0.40.0 bis v0.45.0): node tests/kategorien-test.js [http://localhost:8000/ moneypilot.v1]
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

  // 7) v0.41.0: mehr Namen, Texte der Bank, Personen, Buchungen ohne Empfänger
  for (const [p, soll] of [['DM FIL.1234 H:12', 'Drogerie'], ['dm', 'Drogerie'], ['MÜLLER Handels GmbH', 'Drogerie'], ['JET 0815', 'Mobilität'], ['ACTION 1234', 'Shopping'], ['Le Crobag', 'Essen gehen'], ['DHL', 'Sonstige Ausgaben'], ['Premium plan fee', 'Sonstige Ausgaben'], ['Gebühr für Premium-Abo', 'Sonstige Ausgaben'],
    ['Exchanged to USD', 'Umbuchung'], ['An Tagesgeld', 'Umbuchung'], ['Flexible Cash Funds', 'Umbuchung']]) ok(kat(p) === soll, `${p} → ${soll} (${kat(p)})`);
  for (const p of ['Anna Müller', 'Jet Reisen Muster', 'Star Reisen Muster', 'Action Sport Verein', 'Hertz Beispiel', 'Thomann Beispiel', 'An Tageswohnung', 'Exchange Bar', 'Total Verrückt', 'To Erika Beispiel']) ok(kat(p) === 'Unkategorisiert', `${p} bleibt offen (${kat(p)})`);
  // Eine Umbuchung zählt nicht als Ausgabe: Der Verwendungszweck einer fremden Zahlung darf keine daraus machen
  for (const [p, z] of [['Handwerker Beispiel', 'vom Sparkonto Rechnung 12'], ['Muster Gewerbe', 'Von Tagesgeld bezahlt Anzahlung'], ['Oma Beispiel', 'Auf Sparkonto Enkel'], ['Muster Laden', 'Umtausch in rot'], ['Muster Laden', 'An Tagesgeld'], ['Exchanged to BTC', ''], ['Von Tagesgeld Zinsertrag', '']])
    ok(kat(p, z) !== 'Umbuchung', `${p} | ${z} ist keine Umbuchung (${kat(p, z)})`);
  ok(kat('Revolut', 'Exchanged to USD') === 'Umbuchung' && kat('', 'An Tagesgeld') === 'Umbuchung', 'Bank selbst oder kein Empfänger: Text im Zweck zählt');
  for (const [p, z] of [['Müller GmbH', 'Heizung Wartung'], ['Star', '25'], ['Max Mustermann', 'Nintendo Switch gebraucht'], ['Muster Tanzstudio', 'Standard Tarif Gebühr'], ['Strato Beispiel', '']]) ok(kat(p, z) === 'Unkategorisiert', `${p} | ${z} bleibt offen (${kat(p, z)})`);
  ok(kat('Exchanged to EUR', '', 5) === 'Umbuchung' && kat('Von Tagesgeld', '', 5) === 'Umbuchung', 'Geld zwischen eigenen Töpfen zählt auch beim Eingang nicht als Einnahme');
  { const x = MP.emptyState(); x.tx = [tx('Kartenprüfung Muster', '', 0), tx('Zauberbude')]; const c = MP.compute(x, '2026-12-20'); ok(c.uncategorized === 1 && MP.ohneKategorie(c).length === 1 && !c.tx.some(t => t.amount === 0 && t.hint), 'Prüf-Buchung über 0 € zählt nicht als offen'); }
  { const x = MP.emptyState(); x.tx = [tx('To Erika Beispiel'), tx('To Erika Muster'), tx('Überweisung an Erika Beispiel'), tx('To Erika Beispiel')]; const c = MP.compute(x, '2026-12-20'), g = MP.ohneKategorie(c);
    ok(g.map(y => y.n).join() === '3,1', 'Gleicher Vorname, andere Person: getrennte Gruppen'); const r = MP.gruppeEinsortieren(x, g[0].ids, 'Freizeit');
    ok(r.wort === 'erika beispiel' && MP.classify(x, tx('To Erika Muster')).cat === 'Unkategorisiert' && MP.classify(x, tx('To Erika Beispiel')).cat === 'Freizeit', 'Regel gilt nur für diese Person'); }
  { const x = MP.emptyState(); x.tx = [tx('Geld gesendet an Erika Beispiel'), tx('Geld gesendet an Max Beispiel'), tx('Geld gesendet an max muster')]; const g = MP.ohneKategorie(MP.compute(x, '2026-12-20'));
    ok(g.length === 3, 'Geld gesendet an …: je Person eine Gruppe (' + g.map(y => y.n + '× ' + y.name).join(' | ') + ')'); g.forEach(y => MP.gruppeEinsortieren(x, y.ids, 'Freizeit')); ok(MP.classify(x, tx('Geld gesendet an Tim Muster')).cat === 'Unkategorisiert', 'Regel gilt nicht für alle künftigen Empfänger'); }
  for (const [p, z] of [['Währungstausch', ''], ['To EUR Savings', ''], ['Exchanged to AED', '']]) ok(kat(p, z) === 'Umbuchung', `${p} → Umbuchung`);
  ok(kat('Star 80 Hits Party') === 'Unkategorisiert' && kat('STAR 1234 Musterstadt') === 'Mobilität', 'Kurzer Name mit Filialnummer ja, mit anderer Zahl nein');
  { const x = MP.emptyState(); x.rules.push({ id: 'alt', word: 'to erika beispiel', cat: 'Freizeit', ref: '', laden: true }); ok(MP.classify(x, tx('To Erika Beispiel')).cat === 'Freizeit', 'Regeln aus v0.40.0 gelten weiter');
    x.rules.push({ id: 'alt2', word: 'anna', cat: 'Shopping', ref: '', laden: true }); ok(MP.classify(x, tx('To Anna Muster')).cat === 'Unkategorisiert' && MP.classify(x, tx('Anna')).cat === 'Shopping', 'Regeln aus v0.40.0 treffen nicht mehr als vorher'); }
  { const x = MP.emptyState(); x.tx = [tx('', 'KRIMSKRAMS 12'), tx('', 'KRIMSKRAMS 77')]; const r = MP.gruppeEinsortieren(x, x.tx.map(t => t.id), 'Shopping'); ok(r.wort === 'krimskrams' && MP.classify(x, tx('', 'Krimskrams 5')).cat === 'Shopping', 'Bank nennt keinen Empfänger, aber den Laden im Text: Regel gilt für künftige');
    const y = MP.emptyState(); y.tx = [tx('', 'Danke für gestern'), tx('', 'Danke für gestern')]; ok(!MP.gruppeEinsortieren(y, y.tx.map(t => t.id), 'Shopping').wort, 'Freier Text ohne Empfänger: weiter keine Regel'); }
  // 8) Gründe und KI-Vorschläge: was gesendet wird und was angenommen wird
  { const x = MP.emptyState(), iban = 'DE89370400440532013000'; x.tx = [tx('Zauberbude ' + iban, 'Privater Text', -12.34), tx('Zauberbude ' + iban, 'Privater Text', -7.9), tx('Krimskrams', '', -3), tx('To Erika Beispiel', 'geheim', -50), tx('PayPal Europe S.a.r.l.', '55 PP', -5), tx('', 'Danke für gestern', -8), tx('', 'WUNDERLAND', -20.4)];
    const c = MP.compute(x, '2026-12-20'), w = MP.offenGruende(c), g = MP.kiGruppen(x, c), raus = JSON.stringify(g.map(y => y.senden));
    ok(w.laden === 3 && w.person === 1 && w.dienst === 1 && w.zweck === 2 && w.laden + w.person + w.dienst + w.zweck === c.uncategorized, 'Gründe zählen jede offene Buchung einmal ' + JSON.stringify(w));
    ok(g.length === 3 && !['Erika', 'geheim', 'Danke', 'Privater', 'PayPal', 'DE89', '3704', '12.34', '7.9', '2026'].some(y => raus.includes(y)) && raus.includes('"amounts":[10]'), 'An die KI gehen nur Name und gerundeter Betrag ' + raus);
    for (const y of ['An erika beispiel', 'An E. Beispiel', 'An: Erika Beispiel', 'An die Eheleute Beispiel', 'Geld gesendet an Erika Beispiel', 'to erika beispiel', 'Überweisung an Erika', 'Dauerauftrag an Erika Beispiel']) { const q = MP.emptyState(); q.tx = [tx(y), tx('Beispiel', y)]; ok(MP.kiGruppen(q, MP.compute(q, '2026-12-20')).length === 0, `Bleibt auf dem Gerät: ${y}`); }
    for (const y of ['NL91 ABNA 0417 1643 00', 'DE89\u00a03704\u00a00044\u00a00532\u00a00130\u00a000', 'DE89 3704 0044 0532 0130 00', 'de89370400440532013000']) { const q = MP.emptyState(); q.tx = [tx('Zauberbude ' + y + ' Muster')]; const w2 = MP.kiGruppen(q, MP.compute(q, '2026-12-20'))[0].senden.payee; ok(w2 === 'Zauberbude # Muster', `IBAN wird unkenntlich: ${w2}`); }
    const v = MP.kiVorschlaege(g, [{ id: 'g1', cat: 'Shopping', confidence: 90 }, { id: 'g2', cat: 'Erfunden', confidence: 99 }, { id: 'g3', cat: 'Freizeit', confidence: 40 }, { id: 'g9', cat: 'Shopping', confidence: 99 }, null], ['Shopping', 'Freizeit']);
    ok(v.length === 2 && v[0].cat === 'Shopping' && v[0].n === 2 && v[0].unsicher === false && MP.kiVorschlaege(g, 'kaputt', ['Shopping']).length === 0, 'Unbekannte Kategorien und fremde Antworten fallen weg');
    ok(v[1].cat === 'Freizeit' && v[1].unsicher === true && MP.kiVorschlaege(g, [{ id: 'g1', cat: 'Shopping' }], ['Shopping'])[0].unsicher === true, 'Unsichere Antworten (unter 60 % oder ohne Angabe) bleiben, sind aber gekennzeichnet');
    ok(MP.kiVorschlaege(g, [{ id: 'g1', cat: ' mobilitaet ', confidence: 90 }, { id: 'g2', cat: 'ESSEN GEHEN', confidence: 90 }, { id: 'g3', cat: '', confidence: 0 }], ['Mobilität', 'Essen gehen']).map(y => y.cat).join() === 'Mobilität,Essen gehen', 'Kategorie in anderer Schreibweise wird erkannt, leere fällt weg'); }

  // 9) v0.42.0: jede Gruppe kennt ihren Grund
  { const x = MP.emptyState(); x.tx = [tx('Zauberbude'), tx('To Erika Beispiel'), tx('PayPal Europe S.a.r.l.', '55 PP'), tx('', 'Danke für gestern')]; const g = MP.ohneKategorie(MP.compute(x, '2026-12-20'));
    ok(g.map(y => y.grund).sort().join() === 'dienst,laden,person,zweck', 'Gruppen nennen den Grund: ' + g.map(y => y.grund).join());
    const z = MP.emptyState(); z.tx = [tx('Kim Muster'), tx('To Kim Muster')]; ok(MP.ohneKategorie(MP.compute(z, '2026-12-20')).every(y => y.grund === 'person'), 'Eine Überweisung an jemanden zählt für die ganze Gruppe');
    const m = MP.gruppeEinsortieren(z, z.tx.map(t => t.id), 'Freizeit', 1, true); ok(!m.regel && z.rules.length === MP.emptyState().rules.length && m.einzeln.length === 2, 'Auf Wunsch ohne Regel'); }

  // 10) v0.45.0: Akzente, weitere Namen, Alter der offenen Buchungen
  for (const [p, soll] of [['Café Luna', 'Essen gehen'], ['CAFÉ LUNA', 'Essen gehen'], ['Cafe\u0301 Luna', 'Essen gehen'], ['Eiscafé Beispiel', 'Essen gehen'], ['Crêperie Beispiel', 'Essen gehen'], ['Ba\u0308ckerei Beispiel', 'Lebensmittel'], ['Bäckerei Beispiel', 'Lebensmittel'],
    ['Microsoft*Store', 'Streaming & Abos'], ['GOOGLE *YouTube', 'Streaming & Abos'], ['Asia Markt Beispiel', 'Lebensmittel'], ['Pizza Hut 12', 'Essen gehen'], ['Park & Ride Musterstadt', 'Mobilität'], ['Parking Musterstadt', 'Mobilität'], ['Galeria 0815', 'Shopping'], ['Hunkemöller', 'Kleidung'], ['MVZ Musterstadt', 'Gesundheit'], ['EWE Vertrieb GmbH', 'Energie'], ['Hair Studio Beispiel', 'Sonstige Ausgaben'], ['Landkreis Musterland', 'Sonstige Ausgaben']])
    ok(kat(p) === soll, `${p} → ${soll} (${kat(p)})`);
  for (const p of ['Grill, Peter', 'To Grill Peter', 'Kaffee, Tom', 'Nando S.', 'An Levi S.', 'Levis Müller', 'Hammer, Anna', 'Roller, Peter', 'Tom Kaffee', 'Peter Grill', 'Sabine Backhaus', 'Hamburger Sparkasse', 'Anna Hammer', 'Klaus Landkreis', 'Peter Roller', 'Max Levi', 'Max Labor', 'Peter Parking', 'Jan Hugo', 'Michael Eisenbahn', 'René Müller', 'An René Beispiel', 'Google Beispiel'])
    ok(kat(p) === 'Unkategorisiert', `${p} bleibt offen (${kat(p)})`);
  ok(kat('Max Mustermann', 'Microsoft Laptop gebraucht') === 'Unkategorisiert' && kat('Max Mustermann', 'Ferienwohnung Anteil') === 'Unkategorisiert', 'Neue Namen zählen nur im Empfänger, nicht im Zweck');
  ok(kat('Erika Beispiel', 'Café gestern') === 'Unkategorisiert', 'Akzente im Zweck einer Überweisung ändern nichts');
  for (const [p, soll] of [['DHL Paketshop Tabakwaren', 'Sonstige Ausgaben'], ['Friseur Galeria', 'Sonstige Ausgaben'], ['Tierarzt MVZ', 'Sonstige Ausgaben'], ['Museum Café', 'Freizeit'], ['IKEA Café', 'Shopping']]) ok(kat(p) === soll, `${p} behält seine Kategorie: ${soll} (${kat(p)})`);
  { const vertrag = name => { const x = MP.emptyState(); x.tx = ['2026-10-01', '2026-11-01', '2026-12-01'].map(d => tx(name, '', -45, { date: d })); return MP.detectRecurring(x, '2026-12-10').length; };
    ok(vertrag('Campingplatz Muster') === 1 && vertrag('Zauberbude Muster') === 1, 'Neu erkannte Namen werden weiter als Vertrag vorgeschlagen'); }
  { const x = MP.emptyState(); x.tx = [tx('Zauberbude', '', -5, { date: '2026-12-10' }), tx('Krimskrams', '', -5, { date: '2026-09-21' }), tx('Wunderland', '', -5, { date: '2026-09-20' }), tx('Wunderland', '', -5, { date: '2025-01-10' }), tx('REWE', '', -5, { date: '2026-12-10' })]; const c = MP.compute(x, '2026-12-20');
    ok(MP.offenSeit(c, 90) === 2 && MP.offenSeit(c, 5000) === c.uncategorized && c.uncategorized === 4, 'Neuere offene Buchungen werden getrennt gezählt (' + MP.offenSeit(c, 90) + ' von ' + c.uncategorized + ')'); }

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
    await p.click('#sheet .acts [data-close]'); await p.waitForTimeout(300);
    ok(/2 Buchungen ohne Kategorie/.test(await p.innerText('#eiKarte')), 'Karte zeigt den neuen Stand');
    // Vorschläge der KI (nachgestellte Antwort, es geht nichts nach außen)
    ok(!(await p.$('[data-act=eiKi]')), 'Ohne Gerätesync kein Knopf „Vorschläge holen“');
    let rufe = [], antwort = 'ok', pause = 0; const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, WAHL = ['Shopping', 'Freizeit', 'Essen gehen'];
    await ctx.route('**/functions/v1/**', async r => {
      const senden = (status, d) => r.fulfill({ status, contentType: 'application/json', headers: kopf, body: JSON.stringify(d) });
      if (r.request().method() === 'OPTIONS' || !r.request().url().includes('ki-erkennung')) return senden(200, { ok: true, version: 0, data: null, tx: [], banks: [], accounts: [] });
      const k = JSON.parse(r.request().postData()); rufe.push(k); if (pause) await new Promise(f => setTimeout(f, pause));
      return antwort === 'ok' || antwort === 'teil' && rufe.length < 3 ? senden(200, { ok: true, results: k.groups.map((g, i) => ({ id: g.id, recurring: false, type: 'Keins', name: g.payee, cat: WAHL[i % 3], interval: 0, confidence: /unklar/i.test(g.payee) ? 20 : 85, reason: 'Test' })) }) : senden(503, { ok: false, error: 'Die KI ist noch nicht eingerichtet.' });
    });
    const laeden = [...Array(45).keys()].map(i => 'Wunder' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + 'q'.repeat(1 + Math.floor(i / 26)) + ' Stube');
    await p.goto(url + 'wartung.html');
    st.tx = laeden.flatMap(l => [tx(l, 'Karte', -9.99, { date: heute }), tx(l, 'Karte', -5, { date: heute })]).concat(tx('Unklar Muster', '', -3, { date: heute }), tx('To Erika Beispiel', 'geheim', -20, { date: heute }));
    st.rules = MP.emptyState().rules; st.sync = { token: 'test-token', lastPull: Date.now() }; st.cloudVer = 1;
    await p.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, st]); await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450);
    const frage = await p.innerText('#eiKi');
    ok(/46 Empfänger mit 91 Buchungen/.test(frage) && /Anthropic/.test(frage) && /Kein Datum/.test(frage) && /Namen deiner Kategorien/.test(frage) && !rufe.length, 'Erst die Frage, was gesendet wird. Noch nichts gesendet');
    await p.click('.ei-ki-namen summary'); await p.click('.ei-ki-namen .ei-ki-z >> nth=0'); await p.waitForTimeout(100);
    ok(/45 Empfänger mit 89 Buchungen/.test(await p.innerText('#eiKi')), 'Einzelne Namen lassen sich vor dem Senden abwählen');
    const nicht = await p.innerText('.ei-ki-namen .ei-ki-z >> nth=0'); await p.waitForTimeout(350);
    await p.click('#eiKi [data-close]'); await p.waitForTimeout(250); await p.reload(); await p.waitForTimeout(700); await p.click('[data-act=eiKi]'); await p.waitForTimeout(450);
    ok(/45 Empfänger mit 89 Buchungen/.test(await p.innerText('#eiKi')), 'Abgewählt bleibt abgewählt, auch nach neuem Laden');
    antwort = 'aus'; await p.click('[data-kiholen]'); await p.waitForTimeout(500);
    ok(/noch nicht eingerichtet/.test(await p.innerText('#eiKi')) && await offen() === 92, 'KI nicht bereit: klare Meldung, nichts geändert');
    ok(rufe.length === 1 && !JSON.stringify(rufe).includes(nicht.split('\n')[0]), 'Abgewählter Name wird nicht gesendet'); await p.click('.ei-ki-namen summary'); await p.click('.ei-ki-namen .ei-ki-z >> nth=0');
    antwort = 'ok'; rufe = []; await p.click('[data-kiholen]'); await p.waitForTimeout(900);
    const text = JSON.stringify(rufe);
    ok(rufe.length === 2 && rufe.every(x => x.groups.length <= 60) && !['Erika', 'geheim', 'Karte', '9.99', 'Umbuchung', heute].some(x => text.includes(x)), 'Zwei Pakete, ohne Personen, Zweck, Datum und genaue Beträge');
    ok(rufe.every(x => x.art === 'kategorie'), 'Der Server wird nach der Kategorie gefragt, nicht nach Verträgen');
    ok((await p.$$('#eiKi [data-kig]')).length === 46 && (await p.$$('#eiKi [data-kig]:checked')).length === 45 && await offen() === 92, '45 sichere Vorschläge mit Häkchen, 1 unsicherer ohne, noch nichts übernommen');
    ok(/Einen unsicheren ansehen/.test(await p.innerText('#eiKi .ei-ki-uns summary')) && !(await p.isVisible('#eiKi .ei-ki-uns [data-kialle]')) && /^45 übernehmen/.test(await p.innerText('[data-kinehmen]')), 'Unsichere sind zugeklappt und zählen nicht mit');
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/1-liste.png' });
    await p.click('#eiKi .ei-ki-uns summary'); await p.waitForTimeout(150); await p.click('[data-kialle]'); await p.waitForTimeout(100);
    ok(/^46 übernehmen/.test(await p.innerText('[data-kinehmen]')) && /abwählen/.test(await p.innerText('[data-kialle]')), '„Alle unsicheren ankreuzen“ zählt mit');
    await p.click('[data-kialle]'); await p.waitForTimeout(100); ok(/^45 übernehmen/.test(await p.innerText('[data-kinehmen]')) && /ankreuzen/.test(await p.innerText('[data-kialle]')), 'und lässt sich wieder abwählen');
    ok(await p.$$eval('#eiKi .ei-ki-z, #eiKi button, #eiKi summary', l => l.every(x => x.getBoundingClientRect().height >= 44)) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Zeilen und Knöpfe groß genug, nichts ragt hinaus');
    ok(await p.$eval('[data-kinehmen]', n => { const r = n.getBoundingClientRect(); return r.bottom <= innerHeight && r.top > 0; }), 'Der Knopf zum Übernehmen ist ohne Scrollen da');
    await p.click('#eiKi .ei-ki-z >> nth=0'); ok(/^44 übernehmen/.test(await p.innerText('[data-kinehmen]')), 'Häkchen weg: der Knopf zählt mit');
    await p.mouse.click(160, 8); await p.waitForTimeout(300); ok(await p.$eval('#sheet', n => n.hidden), 'Tippen daneben schließt das Fenster');
    await p.goto(url + '#heute'); await p.waitForTimeout(300); await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(500);
    ok(/Vorschläge ansehen/.test(await p.innerText('[data-act=eiKi]')), 'Nach einem Seitenwechsel führt der Knopf zurück zu den Vorschlägen');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450);
    ok(/^44 übernehmen/.test(await p.innerText('[data-kinehmen]')) && rufe.length === 2, 'Fenster zu und wieder auf: Vorschläge und Häkchen sind noch da');
    await p.$eval('[data-kinehmen]', n => { const r = n.getBoundingClientRect(); window.__o = [r.left + r.width / 2, r.top + r.height / 2]; }); const o = await p.evaluate(() => window.__o);
    await p.mouse.click(...o); await p.waitForTimeout(130); await p.mouse.click(...o); await p.waitForTimeout(500);
    ok(await p.$eval('#sheet', n => !n.hidden) && !!(await p.$('[data-kizurueck]')), 'Doppeltipp: „Rückgängig“ bleibt erreichbar');
    ok(await offen() === 4 && /88 Buchungen einsortiert/.test(await p.innerText('#eiKi')) && /Noch 4 Buchungen/.test(await p.innerText('#eiKi')), 'Ein Tipp sortiert 88 Buchungen ein');
    await p.click('#eiKi [data-close]'); await p.waitForTimeout(300); ok(/88 Buchungen einsortiert/.test(await p.innerText('#eiKarte')), 'Auch nach dem Schließen steht „Rückgängig“ auf der Karte');
    await p.click('[data-act=eiKiZurueck]'); await p.waitForTimeout(400);
    ok(await offen() === 92 && (await lies()).rules.length === MP.emptyState().rules.length, 'Rückgängig: alles wie vorher');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450); await p.click('[data-kiweg]'); await p.waitForTimeout(400);
    ok(/Vorschläge holen/.test(await p.innerText('[data-act=eiKi]')) && await offen() === 92, 'Verwerfen: nichts geändert, neue Vorschläge sind möglich');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450); pause = 700; await p.click('[data-kiholen]'); await p.waitForTimeout(450); await p.click('#eiKi [data-close]'); await p.waitForTimeout(150);
    const feld = '#view input[type=search], #view input[placeholder^=Suchen]'; await p.click(feld); await p.keyboard.type('Wund'); await p.waitForTimeout(1500); pause = 0;
    ok(await p.$eval(feld, n => n.value === 'Wund' && document.activeElement === n) && /Vorschläge ansehen/.test(await p.innerText('[data-act=eiKi]')), 'Antwort kommt beim Tippen an: Text und Eingabe bleiben');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450);
    ok(/^45 übernehmen/.test(await p.innerText('[data-kinehmen]')), 'Neue Runde liefert wieder 45 Vorschläge');
    await p.click('[data-kinehmen]'); await p.waitForTimeout(450); await p.click('[data-kiselbst]'); await p.waitForTimeout(500);
    ok(/Mehrere auf einmal/.test(await p.innerText('#emForm')) && /2 Buchungen ohne Kategorie/.test(await p.innerText('#emForm')), 'Nach den Vorschlägen: „Rest auf einmal“ öffnet die Liste');
    await p.click('#emForm [data-close]'); await p.waitForTimeout(300);
    ok(!(await p.$('[data-act=eiKi]')), 'Schon gefragte Namen werden nicht noch einmal gesendet');
    // Unsichere, mehrere Durchgänge, mehr als 160 Empfänger (v0.45.0)
    await p.goto(url + 'wartung.html');
    const viele = [...Array(162).keys()].map(i => 'Wunder' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + 'q'.repeat(1 + Math.floor(i / 26)) + ' Stube');
    st.tx = ['A', 'B', 'C'].flatMap(x => [1, 2, 3].map(() => tx('Unklar ' + x + 'muster', '', -3, { date: heute }))).concat(viele.map(l => tx(l, '', -5, { date: heute })));
    await p.evaluate(([k, s]) => { localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.erkennung'); }, [KEY, st]); await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
    const ki = () => p.innerText('#eiKi'), regeln = async () => (await lies()).rules.length, regeln0 = MP.emptyState().rules.length, haken = () => p.$$eval('#eiKi [data-kig]:checked', l => l.length);
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450);
    ok(/160 Empfänger/.test(await ki()) && /die übrigen 5 danach/.test(await ki()), 'Mehr als 160 Empfänger: der Rest wird genannt');
    antwort = 'teil'; rufe = []; await p.click('[data-kiholen]'); await p.waitForTimeout(900);
    ok(/Nicht alle Namen wurden geprüft/.test(await ki()) && await haken() === 77, 'Bricht es nach dem zweiten Paket ab, bleiben die Vorschläge bis dahin');
    await p.click('[data-kinehmen]'); await p.waitForTimeout(500); const regeln1 = await regeln();
    ok(await offen() === 94 && regeln1 > regeln0 && /3 unsichere ansehen/.test(await p.innerText('[data-kirest]')), 'Nach dem Übernehmen: ein Tipp führt zu den unsicheren');
    await p.click('#eiKi [data-close]'); await p.waitForTimeout(300); ok(/Vorschläge ansehen/.test(await p.innerText('[data-act=eiKi]')) && /77 Buchungen einsortiert/.test(await p.innerText('#eiKarte')), 'Auch nach dem Schließen kommt man noch hin');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(60); await p.$eval('#eiKi .ei-ki-z', n => n.click()); await p.waitForTimeout(500);
    ok(/Stimmt davon etwas/.test(await ki()) && (await p.$$('#eiKi [data-kig]')).length === 3 && await haken() === 0 && await p.$eval('[data-kinehmen]', n => n.disabled), 'Nur noch die unsicheren, ein Doppeltipp kreuzt nichts an');
    ok(!!(await p.$('#eiKi [data-kimehr]')), 'Von hier geht es auch zu den Namen, die noch nicht gefragt sind');
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/2-unsicher.png' });
    await p.click('#eiKi .ei-ki-z >> nth=0'); await p.click('[data-kinehmen]'); await p.waitForTimeout(500);
    ok(await offen() === 91 && await regeln() === regeln1 && /2 unsichere ansehen/.test(await ki()), 'Unsicheres gilt nur für diese Buchungen, keine Regel für künftige');
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/3-fertig.png' });
    await p.click('[data-kizurueck]'); await p.waitForTimeout(500);
    ok(await offen() === 94 && await regeln() === regeln1 && (await p.$$('#eiKi [data-kig]')).length === 3 && await haken() === 1, 'Rückgängig: der unsichere Vorschlag ist wieder da, das Häkchen auch');
    await p.click('[data-kiweg]'); await p.waitForTimeout(400); await p.click('[data-act=eiKiZurueck]'); await p.waitForTimeout(400);
    ok(await offen() === 171 && await regeln() === regeln0, 'Noch einmal Rückgängig: auch der erste Durchgang ist zurück');
    await p.click('[data-act=eiKi]'); await p.waitForTimeout(450); ok(await haken() === 78 && (await p.$$('#eiKi [data-kig]')).length === 80, 'Seine Vorschläge sind wieder da, auch nach dem Verwerfen der unsicheren');
    await p.click('[data-kiweg]'); await p.waitForTimeout(400); await p.click('[data-act=eiKi]'); await p.waitForTimeout(450); antwort = 'ok'; rufe = []; await p.click('[data-kiholen]'); await p.waitForTimeout(1200);
    ok(rufe.length === 4 && !JSON.stringify(rufe).includes('Unklar') && await haken() === 160, 'Verworfene unsichere machen Platz für neue Namen');
    await p.click('[data-kinehmen]'); await p.waitForTimeout(500); ok(/Weitere Vorschläge/.test(await ki()), 'Danach geht es mit den übrigen weiter');
    await p.click('[data-kimehr]'); await p.waitForTimeout(500); ok(/2 Empfänger/.test(await ki()) && !/die übrigen/.test(await ki()), 'Erst wieder die Frage, was gesendet wird');
    await p.click('[data-kiholen]'); await p.waitForTimeout(600); await p.click('[data-kinehmen]'); await p.waitForTimeout(500);
    ok(await offen() === 9 && /Rest auf einmal/.test(await ki()), 'Alle gefragt: „Rest auf einmal“ bleibt');
    await p.click('#eiKi [data-close]'); await p.waitForTimeout(300);
    // Mehrere auf einmal: ankreuzen, eine Kategorie, Rückgängig
    await p.goto(url + 'wartung.html');
    st.tx = [...Array(5).keys()].flatMap(i => [tx('To Erika ' + 'ABCDE'[i] + 'muster', '', -10, { date: heute }), tx('To Erika ' + 'ABCDE'[i] + 'muster', '', -5, { date: heute })]).concat(tx('Zauberbude', '', -7, { date: heute }), tx('PayPal Europe S.a.r.l.', '55 PP', -3, { date: heute }));
    st.rules = MP.emptyState().rules; delete st.sync; delete st.cloudVer;
    await p.evaluate(([k, s]) => { localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.erkennung'); }, [KEY, st]); await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
    await p.click('[data-act=mehrfach]'); await p.waitForTimeout(500);
    const form = () => p.innerText('#emForm');
    ok(/12 Buchungen ohne Kategorie/.test(await form()) && (await p.$$('#emForm [data-emg]')).length === 7 && await p.$eval('#emForm [data-emweiter]', n => n.disabled), 'Liste mit allen Empfängern, ohne Häkchen kein Weiter');
    ok(await p.$$eval('#emForm .em-z, #emForm button', l => l.every(x => x.getBoundingClientRect().height >= 44)) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Zeilen und Knöpfe groß genug, nichts ragt hinaus');
    ok(await p.$eval('#emForm [data-emweiter]', n => n.getBoundingClientRect().bottom <= innerHeight), 'Der Knopf zum Weitermachen ist ohne Scrollen da');
    await p.click('#emForm [data-emwahl=person]'); await p.waitForTimeout(150);
    ok(/Weiter \(5\)/.test(await form()), 'Schnellwahl „Personen“ kreuzt genau die Personen an');
    await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500);
    ok(/Wohin mit 10 Buchungen/.test(await form()) && await offen() === 12, 'Vor der Kategorie ist noch nichts geändert');
    await p.click('#emForm [data-emkat="Freizeit"]'); await p.waitForTimeout(500);
    ok(await offen() === 2 && /10 Buchungen → Freizeit/.test(await form()), 'Ein Tipp ordnet alle angekreuzten zu');
    await p.click('#emForm [data-emundo]'); await p.waitForTimeout(500);
    ok(await offen() === 12 && (await lies()).rules.length === MP.emptyState().rules.length, 'Rückgängig: alles wie vorher');
    await p.click('#emForm [data-emwahl=alle]'); await p.click('#emForm .em-z >> nth=0'); await p.waitForTimeout(150);
    ok(/Weiter \(6\)/.test(await form()), 'Häkchen weg: der Knopf zählt mit');
    await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500); await p.click('#emForm [data-emliste]'); await p.waitForTimeout(500);
    ok(/Weiter \(6\)/.test(await form()), 'Zurück zur Liste behält die Häkchen');
    await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500); await p.click('#emForm [data-emkat="Sonstige Ausgaben"]'); await p.waitForTimeout(500);
    await p.click('#emForm [data-close]'); await p.waitForTimeout(300);
    ok(/→ Sonstige Ausgaben/.test(await p.innerText('#eiKarte')), 'Nach dem Schließen steht „Rückgängig“ auf der Karte');
    await p.click('[data-act=mehrZurueck]'); await p.waitForTimeout(400); ok(await offen() === 12, 'Rückgängig von der Karte');
    await p.click('[data-act=mehrfach]'); await p.waitForTimeout(500); await p.click('#emForm [data-emwahl=alle]'); await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500);
    await p.click('#emForm [data-emkat="Shopping"]'); await p.waitForTimeout(500);
    ok(await offen() === 0 && /Alles zugeordnet/.test(await form()), 'Alle auf einmal: nichts mehr offen');
    ok((await lies()).rules.length === MP.emptyState().rules.length, 'Mehrfach-Zuordnung legt keine Regeln an');
    // Zwei Schreibweisen derselben Gruppe, zwei Durchgänge, zweimal Rückgängig
    await p.goto(url + 'wartung.html');
    st.tx = [tx('To Lisa M.', '', -10, { date: heute }), tx('To Lisa K.', '', -12, { date: heute }), tx('PayPal Europe S.a.r.l.', 'Kauf 55 PP', -3, { date: heute })];
    await p.evaluate(([k, s]) => { localStorage.setItem(k, JSON.stringify(s)); }, [KEY, st]); await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
    await p.click('[data-act=mehrfach]'); await p.waitForTimeout(500);
    ok((await p.$$('#emForm [data-emg]')).length === 3 && /Lisa M/.test(await form()) && /Lisa K/.test(await form()), 'Jede Schreibweise hat ihre eigene Zeile');
    ok(/Kauf 55 PP/.test(await form()), 'Bei PayPal steht der Zweck dabei');
    for (const [wahl, kat] of [['person', 'Freizeit'], ['dienst', 'Shopping']]) {
      await p.click(`#emForm [data-emwahl=${wahl}]`); await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500);
      ok(await p.$eval('#emForm [data-emliste]', n => n.getBoundingClientRect().bottom <= innerHeight && n.getBoundingClientRect().height >= 44), 'Zurück steht oben');
      await p.click(`#emForm [data-emkat="${kat}"]`); await p.waitForTimeout(500);
    }
    ok(await offen() === 0, 'Beide Durchgänge zugeordnet');
    await p.click('#emForm [data-emundo]'); await p.waitForTimeout(500);
    ok(await offen() === 1 && /2 Buchungen → Freizeit/.test(await form()), 'Rückgängig nimmt den letzten, der frühere bleibt wählbar');
    await p.click('#emForm [data-emundo]'); await p.waitForTimeout(500);
    ok(await offen() === 3 && !(await p.$('#emForm [data-emundo]')), 'Zweites Rückgängig: alles wie vorher');
    // Testmodus (v0.45.6): Es steht dabei, dass Zuordnungen in der Kopie bleiben. In der echten App steht davon nichts.
    const test = KEY !== 'moneypilot.v1', hinweis = /bleibt in der Test-Kopie\. Deine echten Buchungen ändern sich nicht/;
    ok(hinweis.test(await p.innerText('#eiKarte')) === test, test ? 'Test-Kopie: Hinweis auf der Karte' : 'Echte App: kein Hinweis auf eine Test-Kopie');
    if (test) ok(await p.$eval('#eiKarte a.em-link', n => n.getAttribute('href')) === '../#umsaetze/hinweis', 'CP Dev: Weg zur Haupt-App');
    else {
      await p.goto(url + 'wartung.html'); st.tx = [...Array(4).keys()].map(i => tx('Zauberbude ' + 'ABCD'[i] + 'x', '', -7, { date: heute })); st.sync = { token: 'test-token', lastPull: Date.now() }; st.cloudVer = 1; antwort = 'ok'; pause = 0;
      await p.evaluate(s => { for (const k of ['moneypilot.v1', 'centpilot.dev.v1']) localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem('centpilot.testmodus', 'an'); }, st);
      await p.goto(url + '#umsaetze/hinweis'); await p.waitForTimeout(700);
      const echt = () => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('moneypilot.v1')); return s.tx.filter(t => t.ownCat).length + s.rules.length; }), vorher = await echt();
      ok(hinweis.test(await p.innerText('#eiKarte')), 'Testmodus: Hinweis auf der Karte');
      ok(await p.$eval('#eiKarte [data-act=testAus]', n => n.getBoundingClientRect().height >= 44) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Testmodus: Knopf groß genug, nichts ragt hinaus');
      // Alles von Hand zugeordnet: Schlussmeldung und Karte sagen, dass es nur die Kopie ist
      await p.click('[data-act=mehrfach]'); await p.waitForTimeout(500); await p.click('#emForm [data-emwahl=alle]'); await p.click('#emForm [data-emweiter]'); await p.waitForTimeout(500); await p.click('#emForm [data-emkat="Freizeit"]'); await p.waitForTimeout(500);
      ok(/Alles zugeordnet/.test(await form()) && hinweis.test(await form()) && !!await p.$('#emForm [data-act=testAus]'), 'Testmodus: „Alles zugeordnet“ mit Hinweis und Weg hinaus');
      await p.click('#emForm [data-close]'); await p.waitForTimeout(400); ok(hinweis.test(await p.innerText('#eiKarte')) && !!await p.$('#eiKarte [data-act=testAus]') && await echt() === vorher, 'Testmodus: Karte behält den Hinweis, auch wenn nichts mehr offen ist');
      await p.click('[data-act=mehrZurueck]'); await p.waitForTimeout(400); await p.click('[data-act=einsortieren]'); await p.waitForTimeout(450);
      for (let i = 0; i < 4; i++) { await p.click('#eiForm [data-ei="Shopping"]'); await p.waitForTimeout(450); }
      ok(/Fertig für jetzt/.test(await p.innerText('#eiForm')) && hinweis.test(await p.innerText('#eiForm')), 'Testmodus: „Einsortieren“ endet mit dem Hinweis');
      for (let i = 0; i < 4 && await p.$('#eiForm [data-eizurueck]'); i++) { await p.click('#eiForm [data-eizurueck]'); await p.waitForTimeout(450); }
      await p.evaluate(s => localStorage.setItem('centpilot.dev.v1', JSON.stringify(s)), st); await p.reload(); await p.waitForTimeout(700);
      await p.click('[data-act=eiKi]'); await p.waitForTimeout(450); ok(hinweis.test(await ki()), 'Testmodus: Hinweis, bevor die KI gefragt wird');
      await p.click('[data-kiholen]'); await p.waitForTimeout(600); await p.click('[data-kinehmen]'); await p.waitForTimeout(500);
      ok(/einsortiert/.test(await ki()) && hinweis.test(await ki()) && await echt() === vorher, 'Testmodus: Hinweis nach dem Übernehmen, echte Buchungen unverändert');
      await p.click('[data-kizurueck]'); await p.waitForTimeout(500); await p.click('[data-kiweg]'); await p.waitForTimeout(400);
      await p.click('#eiKarte [data-act=testAus]'); await p.waitForTimeout(1200);
      ok(await p.evaluate(() => location.hash === '#umsaetze/hinweis' && !localStorage.getItem('centpilot.testmodus')) && !hinweis.test(await p.innerText('#eiKarte')), 'Testmodus beenden führt zurück zu den echten Buchungen');
    }
    ok(!errs.length, 'Keine Skriptfehler ' + errs.join(' | ')); await b.close();
  }
  console.log(fails ? `${fails} FEHLER` : 'Kategorien ok'); process.exit(fails ? 1 : 0);
})();
