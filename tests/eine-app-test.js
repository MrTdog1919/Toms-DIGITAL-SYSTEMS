// Eine App (v0.39.0): Testmodus und Umzug aus CP Dev. node tests/eine-app-test.js http://localhost:8000/
// Prüft: Testmodus arbeitet mit einer Kopie und schreibt nie zurück, Umzug schlägt nur Fehlendes vor, überschreibt nichts ungefragt, ist rückgängig zu machen, löscht in CP Dev nichts.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const url = process.argv[2] || 'http://localhost:8000/';
const H = 'moneypilot.v1', D = 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const neu = async () => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true });
    const calls = []; const st = { remote: null, ver: 1 };
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.route('**/*supabase.co/**', async r => {
      const route = r.request().url().split('/').pop(); calls.push(route);
      if (route === 'state-put') { st.ver++; }
      const body = route === 'state-get' ? { version: st.ver, data: st.remote } : route === 'tx' ? { tx: [], since: null } : route === 'status' ? { banks: [] } : { ok: true, version: st.ver };
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    return { ctx, p, calls, errs };
  };
  const stand = (p, key, o = {}) => p.evaluate(([k, o]) => {
    const s = MP.emptyState(); s.welcome = false; s.betaOk = true; s.settings.viewChosen = true; s.settings.startBalance = 100; s.settings.startDate = MP.localToday();
    if (o.token) s.sync = { token: o.token }; Object.assign(s, o.s || {}); localStorage.setItem(k, JSON.stringify(s));
  }, [key, o]);
  const lies = (p, k) => p.evaluate(k => localStorage.getItem(k), k);

  // ---------- 1. Testmodus ----------
  {
    const { ctx, p, calls, errs } = await neu();
    await p.goto(url); await p.waitForTimeout(300);
    await stand(p, H, { token: 'test-token', s: { goals: [{ id: 'g1', name: 'Echtes Ziel', target: 100, saved: 0 }] } });
    await p.evaluate(k => localStorage.setItem(k + '.kochen', '{"rezepte":[{"n":"Pasta"}]}'), H);
    await p.goto(url + '#mehr/daten'); await p.reload(); await p.waitForTimeout(700);
    ok(await p.isVisible('#testKarte') && !(await p.isVisible('.tag.dev')), 'Daten zeigt den Testmodus, er ist anfangs aus');
    await p.click('[data-act=testAn]'); await p.waitForTimeout(1500);
    ok(await p.isVisible('.tag.dev') && (await p.innerText('.tag.dev')) === 'TEST', 'Testmodus an: Zeichen „TEST“ im Kopf');
    ok((await lies(p, D + '.kochen')) === '{"rezepte":[{"n":"Pasta"}]}' && JSON.parse(await lies(p, D)).goals.length === 1, 'Testmodus startet mit einer Kopie der Daten');
    const vorher = await lies(p, H); calls.length = 0;
    await p.click('#addBtn'); await p.waitForTimeout(300);
    await p.fill('input[name=amount]', '3'); await p.fill('input[name=payee]', 'Nurtest');
    await p.click('#txForm .acts button.btn:not(.dang)'); await p.waitForTimeout(2200);
    ok((await lies(p, D)).includes('Nurtest') && (await lies(p, H)) === vorher, 'Buchung im Testmodus landet nur in der Kopie');
    ok(!calls.includes('state-put'), 'Testmodus schreibt nie zum Server zurück');
    await p.evaluate(() => { location.hash = '#mehr/bank'; }); await p.waitForTimeout(400);
    ok(!(await p.isVisible('#bankBox')) && (await p.innerText('#view')).includes('Im Testmodus gesperrt'), 'Bank verbinden ist im Testmodus gesperrt');
    await p.click('.tag.dev'); await p.waitForTimeout(400); await p.click('[data-act=testAus]'); await p.waitForTimeout(1200);
    ok(!(await p.isVisible('.tag.dev')) && !(await lies(p, H)).includes('Nurtest'), 'Testmodus aus: echte Daten ohne Test-Buchung');
    ok(!(await p.isVisible('[data-act=umzugHier]')), 'Die eigene Test-Kopie wird nicht als CP Dev angeboten');
    await p.click('[data-act=testAn]'); await p.waitForTimeout(1200);
    ok((await lies(p, D)).includes('Nurtest'), 'Erneut an: vorhandene Testdaten bleiben, nichts wird überschrieben');
    ok(errs.length === 0, 'Testmodus ohne JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : '')); await ctx.close();
  }

  // ---------- 2. Umzug per Datei: CP Dev auf dem iPhone hat einen eigenen Speicher ----------
  const dev = await neu(); let datei;
  {
    const { p, errs } = dev;
    await p.goto(url + 'dev/'); await p.waitForTimeout(300);
    await stand(p, D, { token: 'geheimes-passwort', s: { goals: [{ id: 'g1', name: 'Echtes Ziel', target: 100 }, { id: 'g9', name: 'Nur in Dev', target: 50, saved: 0 }], tx: [{ id: 'b_1', bankId: '1', date: '2026-12-01', amount: -5, payee: 'Bankumsatz' }] } });
    await p.evaluate(k => {
      localStorage.setItem(k + '.kochen', '{"rezepte":[{"n":"Curry"}]}'); localStorage.setItem(k + '.gewohnheiten', '{"liste":[{"id":"h1","n":"Wasser"}]}');
      localStorage.setItem(k + '.geraet', '{"akzent":"violett"}'); localStorage.setItem(k + '.assistent', '{"gate":{"salt":"x","hash":"y"}}'); localStorage.setItem('lifeos.sync', '{"pass":"lifeos-geheim"}');
    }, D);
    await p.goto(url + 'dev/#mehr'); await p.reload(); await p.waitForTimeout(700);
    ok(await p.isVisible('#umzugHinweis'), 'CP Dev weist auf „Mehr“ ruhig auf den Umzug hin');
    await p.click('#umzugHinweis a.btn'); await p.waitForTimeout(400);
    ok(!(await p.isVisible('#testKarte')), 'CP Dev bietet keinen Testmodus im Testmodus an');
    const vor = await p.evaluate(() => JSON.stringify(localStorage));
    await p.evaluate(() => { navigator.canShare = undefined; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=umzugSpeichern]')]);
    datei = await dl.path(); const text = fs.readFileSync(datei, 'utf8');
    ok(JSON.parse(text).enc === 'cp1' && !/Curry|geheim|Nur in Dev/.test(text), 'Umzugsdatei ist mit dem Sync-Passwort verschlüsselt');
    const offen = await p.evaluate(async t => JSON.stringify(await MP.unseal(JSON.parse(t), 'geheimes-passwort')), text);
    ok(/Curry/.test(offen) && !/geheim|"gate"|Bankumsatz/.test(offen), 'Datei enthält keine Passwörter, keine App-Sperre und keine Bankumsätze');
    const nach = await p.evaluate(k => { localStorage.removeItem(k + '.umzug'); return JSON.stringify(localStorage); }, D);
    ok(Object.keys(JSON.parse(vor)).every(k => k === D || JSON.parse(vor)[k] === JSON.parse(nach)[k]), 'In CP Dev wird nichts gelöscht oder geändert');
    ok(errs.length === 0, 'CP Dev ohne JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  }
  {
    const { ctx, p, calls, errs } = await neu();
    await p.goto(url); await p.waitForTimeout(300);
    await stand(p, H, { token: 'geheimes-passwort', s: { goals: [{ id: 'g1', name: 'Echtes Ziel', target: 100 }] } });
    await p.evaluate(k => { localStorage.setItem(k + '.kochen', '{"rezepte":[{"n":"Suppe"}]}'); }, H);
    await p.goto(url + '#mehr/daten'); await p.reload(); await p.waitForTimeout(700);
    await p.click('#umzugKarte summary'); await p.setInputFiles('#umzugFile', datei); await p.waitForSelector('#uzForm');
    const an = n => p.isChecked(`#uzForm input[name=${n}]`);
    ok(await an('alltag') && !(await an('kochen')) && !(await an('geld')), 'Vorgeschlagen wird nur, was hier fehlt. Vorhandenes und Geld-Einträge sind nicht angehakt');
    ok((await p.innerText('#uzForm')).includes('Nur in Dev') && (await p.innerText('#uzForm')).includes('1 Geld-Eintrag'), 'Geld-Einträge werden mit Namen genannt, Doppelte nicht');
    await p.check('#uzForm input[name=geld]'); await p.click('#uzForm .btn:not(.sec)'); await p.waitForTimeout(1500);
    ok((await lies(p, H + '.gewohnheiten') || '').includes('Wasser') && (await lies(p, H + '.kochen')).includes('Suppe'), 'Übernommen: Gewohnheiten. Eigene Rezepte unverändert');
    ok(JSON.parse(await lies(p, H)).goals.map(g => g.id).join() === 'g1,g9', 'Geld-Eintrag erst nach Häkchen übernommen');
    ok(await p.isVisible('#umzugVor') && await p.isVisible('#toast .undo'), 'Rückgängig ist sofort und als Karte da');
    await p.waitForTimeout(1500); ok(calls.includes('state-put'), 'Übernommene Geld-Einträge gehen in den normalen Gerätesync');
    await p.click('[data-act=umzugZurueck]'); await p.waitForTimeout(1200);
    ok((await lies(p, H + '.gewohnheiten')) === null && JSON.parse(await lies(p, H)).goals.map(g => g.id).join() === 'g1', 'Rückgängig stellt den alten Stand wieder her');
    // falsches Passwort, falsche Datei
    await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.sync = { token: 'anderes' }; localStorage.setItem(k, JSON.stringify(s)); }, H); await p.reload(); await p.waitForTimeout(700);
    await p.click('#umzugKarte summary'); await p.setInputFiles('#umzugFile', datei); await p.waitForFunction(() => /passt nicht/.test(document.querySelector('#toast').textContent), null, { timeout: 8000 }).catch(() => { });
    ok((await p.innerText('#toast')).includes('passt nicht') && !(await p.isVisible('#uzForm')), 'Falsches Sync-Passwort: klare Meldung, nichts passiert');
    await p.setInputFiles('#umzugFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"tx":[]}') }); await p.waitForTimeout(300);
    ok((await p.innerText('#toast')).includes('keine CentPilot-Umzugsdatei'), 'Fremde Datei wird abgelehnt');
    ok(errs.length === 0, 'Umzug ohne JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : '')); await ctx.close();
  }
  await dev.ctx.close();

  // ---------- 3. Safari/PC: CP Dev liegt im selben Browser-Speicher ----------
  {
    const { ctx, p, errs } = await neu();
    await p.goto(url); await p.waitForTimeout(300);
    await stand(p, H); await stand(p, D);
    await p.evaluate(k => localStorage.setItem(k + '.wissen', '{"notes":[{"id":"n1","t":"Notiz aus Dev"}]}'), D);
    await p.goto(url + '#mehr/daten'); await p.reload(); await p.waitForTimeout(700);
    await p.click('#umzugKarte summary'); await p.click('[data-act=umzugHier]'); await p.waitForSelector('#uzForm');
    await p.click('#uzForm .btn:not(.sec)'); await p.waitForTimeout(1300);
    ok((await lies(p, H + '.wissen') || '').includes('Notiz aus Dev') && (await lies(p, D + '.wissen')).includes('Notiz aus Dev'), 'Gleicher Browser: direkt übernommen, CP Dev behält seine Daten');
    ok(errs.length === 0, 'Gleicher Browser ohne JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : '')); await ctx.close();
  }

  // ---------- 4. Gleiche App: Dev-Ordner und Haupt-App haben dasselbe Design und dieselbe Version ----------
  {
    const { ctx, p } = await neu();
    const hol = f => p.request.get(url + f).then(r => r.text());
    ok(await hol('app.css') === await hol('dev/app.css'), 'dev/ und Haupt-App benutzen dasselbe Design (app.css gleich)');
    const v = t => (t.match(/v(\d+\.\d+\.\d+)\)? ·/) || [])[1];
    ok(v(await hol('app.js')) === v(await hol('dev/app.js')), 'dev/ und Haupt-App haben dieselbe Version');
    ok((await p.request.get(url + 'fonts/b612-700.woff2')).ok() && (await p.request.get(url + 'dev/fonts/b612-700.woff2')).ok(), 'Titelschrift liegt in beiden Ordnern');
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Eine App ok');
  process.exit(fails ? 1 : 0);
})();
