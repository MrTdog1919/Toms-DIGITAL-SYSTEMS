// Dev-Patch 99s (Playwright): node tests/freund-test.js http://localhost:8000/freund/ [localStorage-Key]
// Freunde-Beta: Willkommen, Einrichtungs-Assistent für den EIGENEN Server, Feedback an Tom, und vor allem:
// die App spricht nie mit Toms Bankabruf-Server (nur das Feedback darf zu Tom).
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/freund/';
const KEY = process.argv[3] || 'centpilot.freund.v1';
const TOM = 'hcmuusxtdonazyrupgui.supabase.co';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const reqs = [], fbBodies = []; let fbStatus = 200, healthMode = 'ok';
  await ctx.route('**/*supabase.co/**', async r => {
    const q = r.request(), u = q.url();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.includes(TOM) && u.includes('/beta-feedback')) { fbBodies.push(JSON.parse(q.postData() || '{}')); return r.fulfill({ status: fbStatus, headers: cors, contentType: 'application/json', body: JSON.stringify(fbStatus === 200 ? { ok: true } : { ok: false, error: 'zu viele' }) }); }
    if (u.includes('abcdefghij.supabase.co') && u.endsWith('/mp-sync/health')) {
      if (healthMode === '404') return r.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
      return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, secrets: { EB_APP_ID: true, EB_PRIVATE_KEY: healthMode !== 'keyfehlt', MP_TOKEN: true }, enable_banking: 120 }) });
    }
    return r.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
  });
  await ctx.route('**/api.open-meteo.com/**', r => r.abort());
  await ctx.route('**/icons.duckduckgo.com/**', r => r.abort());
  await ctx.route('**/*', r => { // zuletzt registriert = läuft zuerst: protokolliert alles Fremde
    const u = r.request().url(); if (!/^https?:\/\/(localhost|127\.0\.0\.1)/.test(u)) reqs.push(r.request().method() + ' ' + u);
    r.fallback();
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const klick = sel => p.$eval(sel, e => e.click());
  await p.goto(url); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !!window.CP_FREUND), 'Freunde-Beta-Schalter gesetzt');
  ok((await p.title()).includes('Beta'), 'Titel „CentPilot Beta“');
  // Willkommen
  await p.waitForTimeout(400);
  ok(await p.isVisible('#sheetBody >> text=Willkommen zur CentPilot Beta') && !(await p.isVisible('[data-w=link]')), 'Willkommen: Beta-Text, kein „anderes Gerät“');
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.server'); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(700);
  ok(await p.isVisible('a.mkt[href="#mehr/feedback"]'), 'Mehr: Kachel „Feedback“');
  ok(!(await p.$('a.mkt[href="#baukasten"]')) && !(await p.$('a.mkt[href="#mehr/verbindungen"]')), 'Kein Baukasten und keine Verbindungen (brauchen Toms Schlüssel)');
  ok(!(await p.isVisible('.tabs a[data-v=ki]')), 'KI-Tab ist aus');

  // Einrichtungs-Assistent
  await p.goto(url + '#mehr/bank'); await p.waitForTimeout(500);
  ok(await p.isVisible('h1 >> text=Eigenen Bankabruf einrichten') && (await p.innerText('.fr-step h2')).includes('Supabase'), 'Bank-Seite startet den Assistenten (Schritt 1)');
  await klick('[data-act=frWeiter]'); await p.waitForTimeout(250);
  ok(await p.isVisible('[data-act=frKopie][data-arg=sql]'), 'Schritt 2: „SQL kopieren“');
  await klick('[data-act=frKopie][data-arg=sql]'); await p.waitForTimeout(400);
  ok(await p.isVisible('.fr-ta') ? (await p.inputValue('.fr-ta')).includes('create table if not exists public.mp_bank_tx') : true, 'SQL enthält die Tabellen (Zwischenablage oder Textfeld)');
  await klick('[data-act=frWeiter]'); await p.waitForTimeout(250);
  ok(await p.isVisible('[data-act=frKopie][data-arg=code]') && (await p.innerText('.fr-step')).includes('mp-sync'), 'Schritt 3: Funktion mp-sync, „Code kopieren“');
  await klick('[data-act=frWeiter]'); await p.waitForTimeout(250);
  ok((await p.innerText('.fr-code')).startsWith('http') && (await p.innerText('.fr-code')).includes('/freund/'), 'Schritt 4: Weiterleitungs-Adresse = diese Beta-Adresse');
  await klick('[data-act=frWeiter]'); await p.waitForTimeout(250);
  ok((await p.innerText('.fr-step')).includes('EB_PRIVATE_KEY'), 'Schritt 5: die drei Schlüssel');
  await klick('[data-act=frWeiter]'); await p.waitForTimeout(250);
  ok(await p.isVisible('#frForm') && !(await p.isVisible('[data-act=frWeiter]')), 'Schritt 6: Verbindungsformular');
  await p.fill('#frForm [name=url]', 'https://meine-seite.de'); await p.fill('#frForm [name=token]', 'geheim123'); await p.click('#frForm button'); await p.waitForTimeout(300);
  ok((await p.innerText('#frErg')).includes('.supabase.co'), 'Falsche Adresse: verständliche Meldung');
  healthMode = '404';
  await p.fill('#frForm [name=url]', 'abcdefghij'); await p.click('#frForm button'); await p.waitForTimeout(500);
  ok((await p.innerText('#frErg')).includes('mp-sync') && !(await p.evaluate(k => localStorage.getItem(k + '.server'), KEY)), 'Funktion fehlt: Hinweis, Server wird nicht gespeichert');
  healthMode = 'keyfehlt';
  await p.click('#frForm button'); await p.waitForTimeout(500);
  ok((await p.innerText('#frErg')).includes('EB_PRIVATE_KEY'), 'Fehlender Schlüssel wird genannt');
  healthMode = 'ok';
  await p.fill('#frForm [name=url]', 'https://abcdefghij.supabase.co/functions/v1/mp-sync'); await p.fill('#frForm [name=token]', 'geheim123'); await p.click('#frForm button'); await p.waitForTimeout(600);
  ok(await p.evaluate(k => (JSON.parse(localStorage.getItem(k + '.server') || '{}')).url, KEY) === 'https://abcdefghij.supabase.co', 'Verbunden: Server gespeichert (Adresse bereinigt)');
  ok(await p.isVisible('h1 >> text=Sync & Bankabruf') && (await p.innerText('.fr-srv')).includes('abcdefghij.supabase.co'), 'Danach: normale Bank-Seite mit eigenem Server');

  // Automatischer Abruf (optional): SQL mit der eigenen Projekt-Adresse
  await klick('[data-act=frAbruf]'); await p.waitForTimeout(300);
  ok(await p.isVisible('[data-act=frKopie][data-arg=zeit]'), 'Automatischer Abruf: Fenster mit „SQL kopieren“');
  await p.evaluate(() => {
    window.__kopie = null; window.ClipboardItem = class { constructor(o) { this.o = o; } };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async items => { const t = await items[0].o['text/plain']; window.__kopie = await t.text(); }, writeText: async t => { window.__kopie = t; } } });
  });
  await klick('[data-act=frKopie][data-arg=zeit]'); await p.waitForTimeout(500);
  const zeitSql = await p.evaluate(() => window.__kopie) || '';
  ok(!!zeitSql && zeitSql.includes("https://abcdefghij.supabase.co/functions/v1/mp-sync/run") && zeitSql.includes("'0 5 * * *'") && zeitSql.includes("'0 17 * * *'") && zeitSql.includes('x-cron-key') && !zeitSql.includes('hcmuusxtdonazyrupgui'), 'Zeitplan-SQL: eigener Server, 5 und 17 Uhr UTC, nie Toms Adresse');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);

  // Feedback
  // Vorher eine Seite mit Suchtext in der Adresse öffnen: Der Seitenname geht mit, der Suchtext nie
  await p.goto(url + '#mehr/einstellungen/Geheimwort'); await p.waitForTimeout(300);
  await p.goto(url + '#mehr'); await p.waitForTimeout(200);
  await p.goto(url + '#mehr/feedback'); await p.waitForTimeout(500);
  ok(await p.isVisible('h1 >> text=Feedback an Tom'), 'Feedback-Seite');
  await p.check('#fbForm [value=fehler]'); await p.fill('#fbForm [name=text]', 'Umsätze lassen sich nicht öffnen'); await p.fill('#fbForm [name=name]', 'Max');
  await p.click('#fbForm button'); await p.waitForTimeout(600);
  ok(fbBodies.length === 1 && fbBodies[0].art === 'fehler' && fbBodies[0].text.includes('Umsätze') && fbBodies[0].name === 'Max', 'Feedback geht an Toms Feedback-Funktion');
  ok(Object.keys(fbBodies[0]).sort().join() === 'art,geraet,name,seite,text,version' && !/\d+[,.]\d\d\s*€/.test(JSON.stringify(fbBodies[0])), 'Nur Text, Art, Seite, Version, Gerät, Name – keine Beträge');
  ok(await p.isVisible('#toast') && (await p.innerText('#toast')).includes('Danke'), 'Bestätigung „Danke“');
  // Echte Version statt fester Nummer: Versionszeile der App und Stempel des Offline-Speichers müssen dazu passen
  const quelle = async f => (await ctx.request.get(url + f)).text();
  const [, live] = (await quelle('app.js')).match(/CentPilot Beta \(Stand v([\d.]+)\)/) || [], [, st] = (await quelle('sw.js')).match(/cp-freund-[\d.]+-freund\.(\d{12})'/) || [];
  const soll = live && st ? `Beta v${live} (${st.slice(6, 8)}.${st.slice(4, 6)}.${st.slice(0, 4)} ${st.slice(8, 10)}:${st.slice(10)} UTC)` : '?';
  ok(fbBodies[0].version === soll && soll.length <= 40, 'Feedback nennt den echten Stand: ' + fbBodies[0].version);
  ok(fbBodies[0].seite === '#mehr/einstellungen' && !JSON.stringify(fbBodies[0]).includes('Geheimwort'), 'Feedback nennt die Seite davor, ohne Suchtext: ' + fbBodies[0].seite);
  ok((await p.innerText('#fbForm .note')).includes('Prüfwert deiner Internetadresse'), 'Formular nennt den Prüfwert gegen Spam');
  ok((await p.innerText('#fbForm .note')).includes(soll) && (await p.innerText('#fbForm .note')).includes('#mehr/einstellungen'), 'Formular zeigt vorher, was mitgeschickt wird');
  fbStatus = 429;
  await p.fill('#fbForm [name=text]', 'noch eins'); await p.click('#fbForm button'); await p.waitForTimeout(600);
  ok((await p.innerText('#fbErg')).includes('zu viele') && await p.isVisible('#fbKopie'), 'Fehler: Meldung und „Text kopieren“, nichts geht verloren');
  await p.click('#fbKopie'); await p.waitForTimeout(200);
  ok((await p.evaluate(() => window.__kopie)) === `Feedback (💡 Idee): noch eins\nVersion: ${soll}, Seite: #mehr/einstellungen`, 'Kopierter Text enthält Version und Seite');

  // Nur der Seitenname, nie Kennung oder Text aus der Adresse. Nach dem Neuladen ehrlich „unbekannt“
  const gemerkt = async () => ((await p.innerText('#fbForm .note')).match(/geöffnete Seite \(([^)]*)\)/) || [])[1];
  for (const [adr, soll2] of [['#umsaetze', '#umsaetze'], ['#baukasten/a1b2c3', '#baukasten'], ['#mehr/pilot?frage=Geheim', '#mehr/pilot']]) {
    await p.goto(url + adr); await p.waitForTimeout(200); await p.goto(url + '#mehr/feedback'); await p.waitForTimeout(250);
    ok(await gemerkt() === soll2, `Seite davor: ${adr} → ${await gemerkt()}`);
  }
  await p.reload(); await p.waitForTimeout(500);
  ok(await gemerkt() === 'unbekannt', 'Nach dem Neuladen: Seite „unbekannt“ statt falsch');

  // Firmenlogos: ohne Zustimmung keine Anfrage, auch wenn das Profil übersprungen wurde (kein Eintrag gespeichert)
  const logo = () => reqs.filter(r => r.includes('duckduckgo'));
  await p.goto(url + '#mehr/recurring'); await p.reload(); await p.waitForTimeout(500);
  ok(await p.evaluate(k => localStorage.getItem(k + '.logos') === null && localStorage.getItem(k + '.profil') === null, KEY) && await p.isVisible('.av.brand') && logo().length === 0, 'Firmenlogos: anfangs aus, keine Anfrage an DuckDuckGo');
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(300);
  ok((await p.innerText('.card.ds')).startsWith('Alles bleibt auf deinem Gerät') === !(await p.evaluate(k => (JSON.parse(localStorage.getItem(k)).sync || {}).token, KEY)) && !(await p.$$eval('.card.ds .ds-z', z => z.some(x => x.textContent.includes('Firmenlogos')))), 'Datenschutz-Karte: Firmenlogos nicht bei „verlässt dein Gerät“');
  await p.evaluate(k => localStorage.setItem(k + '.logos', 'an'), KEY); await p.goto(url + '#mehr/recurring'); await p.reload(); await p.waitForTimeout(500);
  ok(logo().length > 0, 'Firmenlogos: nach dem Einschalten werden sie geladen');
  await p.evaluate(k => localStorage.removeItem(k + '.logos'), KEY);

  // Planen: kein Geräte-Abgleich über Toms Server, auch nicht mit einem alten Eintrag im Speicher
  await p.evaluate(() => localStorage.setItem('lifeos.sync', JSON.stringify({ code: 'x'.repeat(43), pass: 'geheim-geheim', remember: true, rev: 1, fp: 'alt', at: 1 })));
  const vorPlanen = reqs.length;
  await p.goto(url + 'lifeos/index.html?embed=1#mehr'); await p.waitForTimeout(800);
  const opt = await p.innerText('body');
  ok(opt.includes('Gibt es in der Beta nicht') && !(await p.$('input[type=password]')) && opt.includes('Alles liegt nur auf diesem Gerät'), 'Planen → Optionen: kein Sync-Formular, Hinweis auf Export');
  await p.click('text=was passiert mit meinen Daten'); await p.waitForTimeout(200);
  const ds = await p.innerText('.sheet');
  ok(ds.includes('GitHub') && !/Cloudflare|Sync|unseren Server/.test(ds), 'Planen → Datenschutz: nennt GitHub, keinen Sync');
  ok(reqs.length === vorPlanen, 'Planen: keine einzige Anfrage nach außen' + (reqs.length > vorPlanen ? ': ' + reqs.slice(vorPlanen).join(', ') : ''));
  await p.evaluate(() => localStorage.removeItem('lifeos.sync'));

  // Datenschutz: nie zu Toms Bankabruf
  await p.goto(url + '#heute'); await p.waitForTimeout(500);
  const zuTom = reqs.filter(r => r.includes(TOM) && !r.startsWith('OPTIONS'));
  ok(zuTom.length === 2 && zuTom.every(r => r.includes('/beta-feedback')), 'Zu Toms Server gingen nur die beiden Feedback-Nachrichten (' + zuTom.length + ')');
  ok(!reqs.some(r => /\/(mp-sync|ki-chat|gcal|ki-erkennung)/.test(r) && r.includes(TOM)), 'Nie Bankabruf, KI oder Kalender von Tom');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Freunde-Beta ok');
  process.exit(fails ? 1 : 0);
})();
