// Selbsttest-Seite (26.12.2026): node tests/selbsttest-test.js http://localhost:8000/
// Der Server wird nachgestellt (fiktive Konten), es gibt keinen Zugriff auf eine echte Bank. Prüft Haupt-App, Testmodus und /dev/.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const lauf = async (name, { app = 'live', key = 'moneypilot.v1', daten = true, vorher = () => {}, server = {}, patch = '', gross = false, gespeichert = null } = {}) => {
    const ctx = await b.newContext({ ...(gross ? { viewport: { width: 1200, height: 900 } } : devices['iPhone SE']), serviceWorkers: 'block' });
    const std = n => new Date(Date.now() - n * 3600e3).toISOString(), tag = n => new Date(Date.now() + n * 864e5).toISOString(), auf = [];
    const S = { salden: { accounts: [{ bank: 'Musterbank', name: 'Girokonto', amount: 1234.5, currency: 'EUR', asOf: std(0) }, { bank: 'Musterbank', name: 'Tagesgeld', amount: 800, currency: 'EUR', asOf: std(0) }], errors: [] }, banken: [{ bank: 'Musterbank', last_sync: std(4), valid_until: tag(90) }], google: { connected: true, konto: { kalender: { verbunden: true, bis: tag(6) }, postfach: { verbunden: true, bis: tag(6) } } }, ki: { ready: true, free: true }, ...server };
    await ctx.route('**/*supabase.co/**', r => {
      const q = r.request(), u = q.url(), h = { 'access-control-allow-origin': '*' }, body = (() => { try { return JSON.parse(q.postData() || '{}'); } catch (e) { return {}; } })(); auf.push([u.split('/v1/')[1], body, q.method()]);
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*' } });
      const json = o => o ? r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify({ ok: true, ...o }) }) : r.fulfill({ status: 500, headers: h, body: '{}' });
      if (u.includes('/mp-balances')) return json(S.salden); if (/mp-sync\/tx$/.test(u)) return json({ tx: [] }); if (/mp-sync\/status$/.test(u)) return json(S.banken && { banks: S.banken });
      if (/mp-sync\/state-(get|set|put)/.test(u)) return json({ version: 5, data: null }); /* nichts Neues auf dem Server */ if (u.includes('/gcal')) return json(S.google); if (u.includes('/ki-chat')) return json(S.ki); return json({});
    });
    if (patch) await ctx.route('**/core.js*', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()) + '\n' + patch }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); const orte = new Set(); p.on('framenavigated', f => { if (f !== p.mainFrame()) orte.add(f.url()); });
    await p.goto(url); await p.waitForTimeout(300);
    const seed = daten && await p.evaluate(() => { const s = MP.demoState(), n = MP.localToday(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; s.settings.startDate = MP.monthStart(n); s.sync = { token: 'test-passwort' }; s.cloudVer = 5; s.tx = (s.tx || []).concat([{ id: 'b_a', bankId: 'a', date: n, payee: 'Geheimer Laden', purpose: '', amount: -20 }]); return s; });
    await p.goto(url + 'wartung.html'); // Seite ohne App, damit nichts dazwischenschreibt
    await p.evaluate(([k, s, salden]) => { localStorage.clear(); if (s) localStorage.setItem(k, JSON.stringify(s)); if (salden) localStorage.setItem(k + '.salden', JSON.stringify(salden)); }, [key, seed && (vorher(seed) || seed), gespeichert]);
    if (key !== 'moneypilot.v1' && app === 'live') await p.evaluate(() => localStorage.setItem('centpilot.testmodus', 'an'));
    auf.length = 0; await p.goto(url + 'selbsttest.html' + (app === 'dev' ? '?app=dev' : ''));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': Seite passt auf den Bildschirm');
    await p.click('#los'); await p.waitForSelector('#fertig:not([hidden])', { timeout: 60000 }).catch(async e => { console.log('hängt bei: ' + await p.innerText('#schritt') + ' / ' + (await p.evaluate(() => CP_SELBSTTEST.punkte().map(x => x.id).join(' '))) + ' / ' + errs.join('|')); throw e; });
    const punkte = await p.evaluate(() => CP_SELBSTTEST.punkte()), st = id => (punkte.find(x => x.id === id) || {}).status;
    const code = await p.evaluate(() => CP_SELBSTTEST.ergebnis()), erg = await p.innerText('#erg');
    return { p, ctx, orte: [...orte].filter(x => x.includes('#')), punkte, st, code, erg, errs, auf, key };
  };
  const zeig = R => R.punkte.filter(x => x.status !== 'ok').map(x => x.id + '=' + x.status + ' (' + x.text + ')').join(', ');
  const nur = process.argv[3];
  const faelle = {
    async link() { // Mehr → Daten: Karte nur mit Gerätesync, Link stimmt in Haupt-App und dev/
      const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }); await ctx.route('**/*supabase.co/**', r => r.abort()); const p = await ctx.newPage();
      for (const [name, pfad, key, soll] of [['CentPilot', '', 'moneypilot.v1', url + 'selbsttest.html'], ['CP Dev', 'dev/', 'centpilot.dev.v1', url + 'selbsttest.html?app=dev']]) for (const sync of [true, false]) {
        await p.goto(url + pfad); await p.waitForTimeout(300); const s = await p.evaluate(sync => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; if (sync) s.sync = { token: 'test-passwort' }; return s; }, sync);
        await p.goto(url + 'wartung.html'); await p.evaluate(([k, s]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); }, [key, s]); await p.goto(url + pfad + '#mehr/daten'); await p.waitForTimeout(500);
        const a = await p.$('#selbstKarte a'); if (!sync) { ok(!a && !!(await p.$('#testKarte, #umzugKarte')), name + ' ohne Sync: keine Karte'); continue; }
        ok(!!a && await a.evaluate(x => x.href) === soll, name + ': Karte „Selbsttest“ mit richtigem Ziel'); if (a) { await a.click(); await p.waitForSelector('#los'); await p.waitForSelector('[data-app][aria-pressed]'); ok(await p.getAttribute('[data-app=' + (pfad ? 'dev' : 'live') + ']', 'aria-pressed') === 'true', name + ': richtige App vorgewählt'); }
      }
      await ctx.close();
    },
    async gut() {
      for (const [name, o] of [['CentPilot', {}], ['Testmodus', { key: 'centpilot.dev.v1' }], ['CP Dev', { app: 'dev', key: 'centpilot.dev.v1', gross: true }]]) {
        const R = await lauf(name, o);
        ok(!R.punkte.some(x => x.status === 'fehler'), name + ': kein Fehler bei gesunden Daten, ' + R.punkte.length + ' Punkte ' + zeig(R));
        ok(['sync', 'bank-musterbank', 'guthaben', 'kalender', 'postfach', 'ki', 'kontostand', 'kaufcheck', 'ausgabe', 'verschluesselung', 'seiten', 'unveraendert'].every(id => R.st(id) === 'ok'), name + ': alle wichtigen Punkte „ok“');
        const j = JSON.parse(Buffer.from(R.code.slice(5), 'base64').toString('utf8'));
        ok(R.code.startsWith('CPT1.') && j.p.length === R.punkte.length && j.a === (o.app || 'live') && /^\d+\.\d+\.\d+/.test(j.v), name + ': Code lesbar (' + j.v + ', ' + j.g + ', ' + R.code.length + ' Zeichen)');
        // Versionsstempel und ISO-Testzeit sind öffentliche Metadaten, keine Beträge.
        // Ein DEV-Build um 12:34 UTC enthält z. B. „1234“ im Versionsstempel.
        const html = await (await R.ctx.request.get(url + (o.app === 'dev' ? 'dev/' : ''))).text();
        const erwarteteVersion = (html.match(/src="[^"]*app\.js\?v=([^"]+)"/) || [])[1];
        const { v, z, ...inhalt } = j;
        const metaOK = v === erwarteteVersion && /^\d+\.\d+\.\d+(?:-dev\.\d{12})?$/.test(v)
          && typeof z === 'string' && !Number.isNaN(Date.parse(z)) && new Date(z).toISOString() === z && Math.abs(Date.now() - Date.parse(z)) < 60000;
        // Auch die Prüfzeile „Version …“ darf genau diesen verifizierten Stempel enthalten.
        const pruefinhalt = { ...inhalt, p: inhalt.p.map(zeile => zeile[0] === 'version' && zeile[4] === 'Version ' + v + '.' ? [...zeile.slice(0, 4), 'Version bestätigt.', ...zeile.slice(5)] : zeile) };
        const ohneBetrag = o => !/1\.?234|2\.?03[45]/.test(JSON.stringify(o));
        ok(metaOK && !/€|EUR|Laden|test-passwort/.test(JSON.stringify(j)) && ohneBetrag(pruefinhalt), name + ': Code ohne Beträge, Empfänger und Passwort');
        ok(!ohneBetrag({ ...pruefinhalt, p: [...pruefinhalt.p, ['probe', 'Betrag', '1234.5']] }), name + ': Datenschutzprüfung erkennt auch weiterhin einen eingefügten Betrag');
        ok(R.auf.filter(([u, , m]) => m !== 'OPTIONS').every(([u, body]) => !/state-set|start|finish|disconnect|delete/.test(u) && (!u.startsWith('gcal') || ['status', 'events'].includes(body.op)) && (!u.startsWith('ki-chat') || body.check)), name + ': keine KI-Frage, kein Bank-Eingriff, nur der normale Abgleich beim Öffnen ' + [...new Set(R.auf.map(x => x[0] + (x[1].op ? ':' + x[1].op : '')))].join(' '));
        ok(R.orte.length >= 30 && R.orte.every(x => !x.includes('selbsttest')), name + ': Rundgang war wirklich in CentPilot (' + R.orte.length + ' Seiten)');
        ok(await R.p.evaluate(k => !Object.keys((JSON.parse(localStorage.getItem(k + '.nutzung') || '{}').seiten) || {}).some(x => x !== 'heute'), R.key), name + ': Rundgang zählt nicht als deine Nutzung');
        ok(await R.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('app').src === 'about:blank'), name + ': Ergebnis passt, App-Rahmen geschlossen');
        ok(!R.errs.length, name + ': keine Skriptfehler ' + R.errs.join('|')); await R.ctx.close();
      }
    },
    async fehler() {
      let R = await lauf('Leer', { daten: false }); ok(R.st('daten') === 'fehler' && R.punkte.length === 1, 'Ohne Daten: klarer Hinweis statt Test'); await R.ctx.close();
      R = await lauf('Beispieldaten', { vorher: s => { s.demo = true; } }); ok(R.st('daten') === 'fehler', 'Beispieldaten zählen nicht als echte Daten'); await R.ctx.close();
      R = await lauf('Bank abgelaufen', { server: { banken: [{ bank: 'Musterbank', last_sync: new Date(Date.now() - 4 * 864e5).toISOString(), valid_until: new Date(Date.now() - 864e5).toISOString() }, { bank: 'Zweitbank', last_sync: new Date(Date.now() - 3 * 864e5).toISOString(), valid_until: new Date(Date.now() + 9 * 864e5).toISOString() }], google: { connected: false, konto: { kalender: { verbunden: false, abgelaufen: true }, postfach: { verbunden: true, bis: new Date(Date.now() + 864e5).toISOString() } } }, ki: null } });
      ok(R.st('bank-musterbank') === 'fehler' && R.st('bank-zweitbank') === 'warn', 'Bank: abgelaufene Freigabe = Fehler, alter Abruf = ansehen'); ok(R.st('kalender') === 'fehler' && R.st('postfach') === 'warn' && R.st('ki') === 'fehler', 'Google abgelaufen, Postfach läuft bald ab, KI-Server aus: erkannt');
      ok(/Fehler/.test(R.erg), 'Ergebnis nennt die Fehler: ' + R.erg); await R.ctx.close();
    },
    async guthaben() { // Bank lehnt den Kontostand ab: Name und Grund nennen, bei erreichtem Limit und frischem Stand kein Alarm
      const vor = n => new Date(Date.now() - n * 3600e3).toISOString(), kto = (bank, name, n) => ({ bank, name, amount: 100, currency: 'EUR', asOf: vor(n) });
      const alles = n => ({ t: Date.now() - 36e5, accounts: [kto('Musterbank', 'Girokonto', 0), kto('Zweitbank', 'Karte', n)], errors: [] });
      const fall = async (name, salden, gespeichert, since) => { const R = await lauf(name, { server: { salden }, gespeichert, vorher: s => { if (since) s.sync.since = since; } }), x = R.punkte.find(y => y.id === 'guthaben'); await R.ctx.close(); return x; };
      let x = await fall('Limit, alter Server', { accounts: [kto('Musterbank', 'Girokonto', 0)], errors: ['Zweitbank: Enable Banking 429: ASPSP_RATE_LIMIT_EXCEEDED'] }, { ...alles(1), t: Date.now() - 3 * 36e5, accounts: alles(1).accounts.map(a => ({ ...a, asOf: vor(7) })) });
      ok(x.status === 'ok' && /^Zweitbank: Das Abruf-Limit der Bank ist erreicht\. Es gilt der Stand von vor 7 Std\.$/.test(x.text), 'Limit erreicht (alter Server), Stand 7 Std alt: in Ordnung, mit Name und Grund (' + x.status + ': ' + x.text + ')');
      x = await fall('Limit, neuer Server', { ...alles(2), hinweise: [{ bank: 'Zweitbank', grund: 'limit' }] });
      ok(x.status === 'ok' && /^Zweitbank: .*Limit.*vor 2 Std\.$/.test(x.text) && x.text.length <= 160, 'Limit erreicht (neuer Server): in Ordnung, mit Name und Grund (' + x.text + ')');
      x = await fall('Limit, neue Umsätze', { ...alles(2), hinweise: [{ bank: 'Zweitbank', grund: 'limit', offen: true }] });
      ok(x.status === 'warn' && /Seitdem kamen neue Umsätze dazu\.$/.test(x.text) && x.text.length <= 160, 'Limit erreicht und seitdem neue Umsätze: ansehen (' + x.text + ')');
      x = await fall('Limit, neue Umsätze, alter Server', { accounts: [kto('Musterbank', 'Girokonto', 0)], errors: ['Zweitbank: Enable Banking 429: Limit'] }, { ...alles(7), t: Date.now() - 3 * 36e5, accounts: alles(7).accounts.map(a => ({ ...a, asOf: vor(7) })) }, vor(2));
      ok(x.status === 'warn' && /Seitdem kamen neue Umsätze dazu\.$/.test(x.text), 'dasselbe mit altem Server: ansehen (' + x.text + ')');
      x = await fall('Limit, Stand alt', { ...alles(50), hinweise: [{ bank: 'Zweitbank', grund: 'limit' }] });
      ok(x.status === 'warn' && /^Zweitbank: .*Limit.*vor 2 Tagen\.$/.test(x.text), 'Limit erreicht, aber Stand über einen Tag alt: ansehen (' + x.text + ')');
      x = await fall('Bank antwortet nicht', { ...alles(2), hinweise: [{ bank: 'Zweitbank', grund: 'fehler' }] });
      ok(x.status === 'warn' && /^Zweitbank: Die Bank hat gerade keinen neuen Stand geliefert\./.test(x.text), 'Anderer Fehler: ansehen, mit Name (' + x.text + ')');
      x = await fall('Nie ein Stand', { accounts: [kto('Musterbank', 'Girokonto', 0)], errors: ['Zweitbank: Enable Banking 429: Limit'] });
      ok(x.status === 'warn' && /^Zweitbank: Das Abruf-Limit der Bank ist erreicht\.$/.test(x.text), 'Limit erreicht und noch nie ein Stand: ansehen (' + x.text + ')');
      x = await fall('Freigabe weg', { accounts: [kto('Musterbank', 'Girokonto', 0)], errors: ['Zweitbank: Freigabe abgelaufen'] });
      ok(x.status === 'warn' && /Freigabe ist abgelaufen/.test(x.text), 'Freigabe abgelaufen: ansehen (' + x.text + ')');
    },
    async kaputt() {
      let R = await lauf('Daten kaputt', { vorher: s => { s.tx.push({ ...s.tx[s.tx.length - 1], id: 'b_b' }, { id: 'x', date: 'kaputt', amount: -5, payee: 'X' }); s.recurring = []; const n = s.settings.startDate; for (let i = 0; i < 1200; i++) s.tx.push({ id: 'o' + i, date: n, amount: -1 - i / 100, payee: ['Zauberbude Muster', 'To Erika Beispiel', 'PayPal Europe', ''][i % 4], purpose: i % 4 === 3 ? 'Danke fuer gestern' : '' }); } });
      const kat = R.punkte.find(x => x.id === 'kategorien'); ok(kat.status === 'warn' && /30\d unbekannte Namen, 300 an Personen, 300 PayPal & Co\., 300 ohne Empfänger/.test(kat.text) && /ohne Kategorie, 120\d jünger als 90 Tage/.test(kat.text) && kat.text.length <= 160 && !/Erika|Zauberbude/.test(kat.text), 'Offene Kategorien: Gründe als Anzahl, ohne Namen, passt ins Ergebnis (' + kat.text.length + ' Zeichen: ' + kat.text + ')');
      ok(R.st('doppelt') === 'fehler' && R.st('lesbar') === 'fehler' && R.st('fixkosten') === 'warn', 'Doppelte Buchung, ungültiges Datum und fehlende Fixkosten erkannt'); await R.ctx.close();
      R = await lauf('Seite kaputt', { patch: '{ const g = MP.stats; MP.stats = (...a) => { if (/statistik/.test(location.hash)) throw new Error("Probe"); return g(...a); }; }' });
      ok(R.st('seiten') === 'fehler' && /^Probleme bei: Statistik\.$/.test((R.punkte.find(x => x.id === 'seiten') || {}).text), 'Kaputte Seite wird erkannt und benannt: ' + ((R.punkte.find(x => x.id === 'seiten') || {}).text)); await R.ctx.close();
      R = await lauf('Rechnung kaputt', { patch: '{ const alt = MP.buyCheck; MP.buyCheck = (c, p) => ({ ...alt(c, p), verdict: "ja" }); const cs = MP.compute; MP.compute = (...a) => { const c = cs(...a); if (c.konto) c.konto.stand += 7; return c; }; }' });
      ok(R.st('kaufcheck') === 'fehler' && R.st('kontostand') === 'fehler', 'Falscher Kaufcheck und falscher Kontostand erkannt ' + zeig(R)); await R.ctx.close();
    },
  };
  await Promise.all(Object.entries(faelle).filter(([k]) => !nur || k === nur).map(([, f]) => f()));
  await b.close(); console.log(fails ? fails + ' Fehler' : 'alles gut'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
