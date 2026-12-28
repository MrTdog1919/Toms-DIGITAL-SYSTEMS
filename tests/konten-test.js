// Konten-Übersicht (Dev-Patch 99w): node tests/konten-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Server-Antwort wird nachgestellt (fiktive Konten), es gibt keinen Zugriff auf eine echte Bank.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const konto = (bank, name, amount, vorStd = 0, currency = 'EUR') => ({ bank, name, amount, currency, type: 'CLBD', asOf: new Date(Date.now() - vorStd * 3600e3).toISOString(), cached: false });
  let antwort = { accounts: [konto('Musterbank', 'Girokonto', 1234.5), konto('Musterbank', 'Tagesgeld', 800)], errors: [] }, umsaetze = [], abrufe = [];
  await ctx.route('**/*supabase.co/**', r => {
    const u = r.request().url(), json = o => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, ...o }) });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (u.includes('/mp-balances')) { abrufe.push(JSON.parse(r.request().postData() || '{}')); return antwort ? json(antwort) : r.abort(); }
    if (/\/mp-sync\/tx$/.test(u)) return json({ tx: umsaetze });
    if (/\/mp-sync\/status$/.test(u)) return json({ banks: [{ bank: 'Musterbank', last_sync: new Date().toISOString() }] });
    return r.abort();
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  const seed = sync => p.evaluate(([k, sync]) => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); if (sync) s.sync = { token: 'test-passwort' }; localStorage.removeItem(k + '.salden'); localStorage.setItem(k, JSON.stringify(s)); }, [KEY, sync]);
  await seed(false);
  await p.goto(url + '#konten'); await p.reload(); await p.waitForTimeout(600);
  ok(/Noch keine Bank verbunden/.test(await p.innerText('#view')) && await p.isVisible('#view a[href="#mehr/bank"]'), 'Ohne Sync: Leerzustand mit Knopf „Bank verbinden“');
  await seed(true);
  await p.goto(url + '#konten'); await p.reload(); await p.waitForTimeout(1200);
  const t = await p.innerText('#view');
  ok(/Girokonto/.test(t) && /Tagesgeld/.test(t) && /Musterbank/.test(t), 'Konten mit Namen und Bank sichtbar');
  ok(/2\.03[45]/.test(t), 'Gesamtsumme (rund 2.035 €) gerechnet');
  ok(/Stand/.test(t) && await p.isVisible('[data-act=saldenHolen]'), 'Stand und Knopf „Aktualisieren“');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung');
  ok(await p.evaluate(k => !!localStorage.getItem(k + '.salden'), KEY), 'Salden liegen nur auf diesem Gerät');
  await p.goto(url + '#heute'); await p.waitForTimeout(500);
  ok(await p.isVisible('a.hero-konto[href="#konten"]') || !(await p.$('a.hero-konto')), 'Heute: Kontostand verlinkt auf Konten (sofern Umsätze da sind)');
  // Kontostand auf „Heute“ = Summe der Konten (v0.38.3)
  const basis = await p.evaluate(() => { // Umsätze und absichtlich falscher Startkontostand
    const s = MP.demoState(), n = MP.localToday(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
    s.settings.testDate = ''; s.settings.startDate = MP.monthStart(n); s.settings.startBalance = 5000; s.syncStatus = [{ bank: 'Musterbank' }];
    s.tx = [{ id: 'b_a', bankId: 'a', date: n, payee: 'Laden', purpose: '', amount: -20 }]; return s;
  });
  const heute = async (vorher = {}, warte = 1500) => { // genau ein frischer Start auf „Heute“. Vorbereitet auf einer Seite ohne App, damit nichts dazwischenschreibt.
    await p.goto(url + 'wartung.html');
    await p.evaluate(([k, s, salden]) => {
      if (salden) localStorage.setItem(k + '.salden', JSON.stringify(salden)); else localStorage.removeItem(k + '.salden');
      localStorage.setItem(k, JSON.stringify(s));
    }, [KEY, { ...basis, sync: { token: 'test-passwort', ...(vorher.sync || {}) } }, vorher.salden || null]);
    abrufe = []; await p.goto(url + '#heute'); await p.waitForTimeout(warte);
  };
  const stand = () => p.innerText('a.hero-konto b'), glatt = x => x.replace(/\s/g, '');
  const gesamt = async () => { await p.evaluate(() => { location.hash = '#konten'; }); await p.waitForTimeout(300); return p.innerText('.ko-sum .big'); };
  await heute();
  const h1 = await stand(), rest = await p.evaluate(k => { const c = MP.compute(JSON.parse(localStorage.getItem(k)), undefined, { summe: 2034.5, tag: MP.localToday() }); return Math.round(c.rest); }, KEY), uebrig = await p.innerText('.hero .sub b');
  ok(/2\.03[45]/.test(h1), 'Heute zeigt die Summe der Konten, nicht die gerechneten 4.980 € (' + h1 + ')');
  ok(Math.abs(rest - parseFloat(glatt(uebrig).replace(/\./g, '').replace(',', '.'))) <= 1, 'Tagesbudget rechnet mit derselben Summe (' + uebrig + ' übrig)');
  ok(!/geschätzt|Stand/.test(await p.innerText('a.hero-konto .lbl')), 'frischer Stand: kein Zusatz');
  await p.evaluate(() => { location.hash = '#ausblick'; }); await p.waitForTimeout(300);
  ok(glatt(await p.innerText('.sumrow b')) === glatt(h1), 'Ausblick „Heute“ = Kontostand');
  ok(glatt(await gesamt()) === glatt(h1), 'Konten „Gesamt“ = Heute');
  await p.evaluate(() => { location.hash = '#mehr/einstellungen/@geld'; }); await p.waitForTimeout(300);
  ok(!(await p.$('#corrForm')) && /direkt von der Bank/.test(await p.evaluate(() => document.querySelector('#view').textContent)), 'Einstellungen: keine Korrektur von Hand, Verweis auf die Bank');
  // Minus, Fremdwährung
  antwort = { accounts: [konto('Musterbank', 'Girokonto', 1000), konto('Kartenbank', 'Kreditkarte', -300.25), konto('Musterbank', 'Reise', 50, 0, 'USD')], errors: [] };
  await heute(); const h2 = await stand();
  ok(/^(699,75|700)/.test(glatt(h2)), 'Konto im Minus wird abgezogen, Fremdwährung nicht mitgezählt (' + h2 + ')');
  ok(glatt(await gesamt()) === glatt(h2) && /1 in anderer Währung/.test(await p.innerText('.ko-sum')), 'Konten nennt das Konto in anderer Währung');
  // Eine Bank antwortet nicht: letzter Stand bleibt in der Summe
  const alt = { t: Date.now() - 7 * 3600e3, accounts: [konto('Kartenbank', 'Karte', 200, 72), konto('Musterbank', 'Girokonto', 900, 7)], errors: [] };
  antwort = { accounts: [konto('Musterbank', 'Girokonto', 1000)], errors: ['Kartenbank: Freigabe abgelaufen'] };
  await heute({ salden: alt }); const h3 = await stand();
  ok(/^1\.200/.test(glatt(h3)) && /Stand vor 3 Tagen/.test(await p.innerText('a.hero-konto .lbl')), 'Bank mit Fehler: letzter Stand zählt weiter und das Alter steht dabei (' + h3 + ')');
  ok(glatt(await gesamt()) === glatt(h3), 'auch dann Heute = Konten');
  // Erster Abruf unvollständig: keine halbe Summe als Kontostand ausgeben
  await heute();
  ok(/geschätzt/.test(await p.innerText('a.hero-konto .lbl')) && /unvollständig/.test(await gesamt().then(() => p.innerText('.ko-sum'))), 'unvollständige Summe: Heute „geschätzt“, Konten „unvollständig“');
  // Abruf-Limit: frischer Stand löst keinen Abruf aus, neue Umsätze nach dem Stand genau einen
  antwort = { accounts: [konto('Musterbank', 'Girokonto', 777)], errors: [] };
  const vor2 = () => ({ t: Date.now() - 2 * 3600e3, accounts: [konto('Musterbank', 'Girokonto', 900, 2)], errors: [] });
  await heute({ salden: vor2(), sync: { since: new Date(Date.now() - 5 * 3600e3).toISOString() } });
  ok(abrufe.length === 0 && /^900/.test(glatt(await stand())), 'Stand 2 Std alt, nichts Neues: kein Abruf');
  umsaetze = [{ id: 'neu1', booking_date: await p.evaluate(() => MP.localToday()), amount: -123, payee: 'Vermieter', purpose: '', account_uid: 'x', created_at: new Date(Date.now() - 3600e3).toISOString() }];
  await heute({ salden: vor2(), sync: { since: new Date(Date.now() - 5 * 3600e3).toISOString() } }, 2500);
  ok(abrufe.length === 1 && !abrufe[0].force && /^777/.test(glatt(await stand())), 'neue Umsätze, Server hat schon einen frischeren Stand (anderes Gerät): kein erzwungener Bankabruf');
  antwort = { accounts: [konto('Musterbank', 'Girokonto', 900, 2)], errors: [] };
  await heute({ salden: vor2(), sync: { since: new Date(Date.now() - 5 * 3600e3).toISOString() } }, 2500);
  ok(abrufe.length === 2 && !abrufe[0].force && abrufe[1].force === true && abrufe[1].neu === true, 'neue Umsätze, Server hat nur den alten Stand: genau ein erzwungener Abruf (' + abrufe.length + ')');
  // Ein Konto einer Bank liefert nie einen Stand: bleibt „unvollständig“, friert nicht ein, das gesunde Konto läuft weiter
  umsaetze = []; const halb = (n, vorStd = 0) => ({ accounts: [konto('Musterbank', 'Girokonto', n, vorStd)], errors: ['Musterbank: Die Bank liefert keinen Saldo.'] });
  antwort = halb(400);
  await heute({ salden: { t: Date.now() - 7 * 3600e3, ...halb(700, 7), ohne: ['Musterbank'] } });
  ok(/geschätzt/.test(await p.innerText('a.hero-konto .lbl')) && /^400/.test(glatt(await gesamt())) && /unvollständig/.test(await p.innerText('.ko-sum')), 'Konto ohne Saldo: weiter „unvollständig“, anderes Konto aktuell');
  await heute({ salden: { t: Date.now() - 7 * 3600e3, accounts: [konto('Musterbank', 'Girokonto', 700, 7), konto('Musterbank', 'Tagesgeld', 50, 7)], errors: [], ohne: [] } });
  ok(/^450/.test(glatt(await stand())), 'war die Bank schon vollständig: fehlendes Konto mit letztem Stand, das andere frisch');
  // Abruf-Limit der Bank erreicht (v0.43.1): Grund in Worten, letzter Stand zählt weiter, zwei Stunden kein neuer Versuch
  for (const [server, a] of [['alter Server', { accounts: [konto('Musterbank', 'Girokonto', 700)], errors: ['Kartenbank: Enable Banking 429: ASPSP_RATE_LIMIT_EXCEEDED'] }], ['neuer Server', { accounts: [konto('Musterbank', 'Girokonto', 700), konto('Kartenbank', 'Karte', 200, 8)], errors: [], hinweise: [{ bank: 'Kartenbank', grund: 'limit' }] }]]) {
    antwort = a; await heute({ salden: { t: Date.now() - 7 * 3600e3, accounts: [konto('Kartenbank', 'Karte', 200, 8), konto('Musterbank', 'Girokonto', 900, 7)], errors: [] } });
    ok(/^900/.test(glatt(await stand())) && !/geschätzt/.test(await p.innerText('a.hero-konto .lbl')), 'Limit erreicht, ' + server + ': letzter Stand der Bank zählt weiter mit');
    await gesamt(); const kt = await p.innerText('.ko-seite');
    ok(/Kartenbank: Das Abruf-Limit der Bank ist erreicht\. Es gilt der Stand von vor 8 Std\. CentPilot fragt später von selbst noch einmal\./.test(kt) && !/429|RATE_LIMIT/.test(kt), 'Limit erreicht, ' + server + ': Konten nennt Bank und Grund ohne Fachwörter');
    const s90 = await p.evaluate(k => { const d = JSON.parse(localStorage.getItem(k + '.salden')); d.t -= 90 * 60e3; d.accounts.forEach(a => { a.asOf = new Date(Date.parse(a.asOf) - 7 * 36e5).toISOString(); }); return d; }, KEY);
    await heute({ salden: s90 }); ok(abrufe.length === 0, 'Limit erreicht, ' + server + ': nach 90 Minuten noch kein neuer Versuch');
  }
  umsaetze = []; antwort = null;
  await heute({ salden: { ...vor2(), t: Date.now() - 7 * 3600e3, accounts: [konto('Musterbank', 'Girokonto', 900, 7)] } });
  ok(/^900/.test(glatt(await stand())), 'Server nicht erreichbar: letzter Stand bleibt');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Heute: keine waagerechte Verschiebung');
  // Klarer Kurs (v0.39.0): Kommt der Bankstand erst nach dem Laden, sieht die Seite trotzdem fertig aus
  antwort = { accounts: [konto('Musterbank', 'Girokonto', 1234.5)], errors: [] };
  await p.goto(url + 'wartung.html');
  await p.evaluate(k => { localStorage.removeItem(k + '.salden'); const g = JSON.parse(localStorage.getItem(k + '.geraet') || '{}'); localStorage.setItem(k + '.geraet', JSON.stringify({ ...g, verbergen: true })); }, KEY);
  await p.goto(url + '#konten'); await p.waitForTimeout(1500);
  ok(await p.isVisible('.ko-sum') && await p.evaluate(() => document.documentElement.classList.contains('cockpit')), 'Konten: dunkle Fläche oben auch nach dem Nachladen');
  ok(await p.evaluate(() => [...document.querySelectorAll('#view .ko-seite *')].filter(e => !e.children.length && /\d\s?€/.test(e.textContent)).every(e => e.closest('.eur'))), 'Beträge verbergen gilt auch nach dem Nachladen');
  await p.evaluate(() => { location.hash = '#heute'; }); await p.waitForTimeout(400); await p.evaluate(() => hbNeu('tag')); await p.waitForTimeout(100);
  ok(await p.evaluate(() => { const w = document.querySelector('.tg-wetter'); return !w || !!w.querySelector('.sym svg'); }), 'Mein Tag neu gezeichnet: Linien-Symbol bleibt');
  ok(errs.length === 0, 'keine Skriptfehler ' + errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
