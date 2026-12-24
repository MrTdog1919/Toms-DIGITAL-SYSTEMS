// Google-Konto in der App (Kalender + Postfach mit einer Anmeldung): node tests/google-ui-test.js http://localhost:8000/ [localStorage-Key]
// Server und Google sind nachgebildet (keine echten Konten, fiktive Daten). Prüft: Karte unter Verbindungen, Fenster mit Erklärung und Zustimmung,
// Rückkehr ohne und mit Erfolg, fehlendes Häkchen, Ablauf-Hinweise, Trennen, weitere Kalender nur lesen, Rückkehr-Seite google.html.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = ([k, profil]) => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.sync = { token: 'Beispiel-Passwort-123' };
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
  if (profil) CPP.create({ prefix: k }).anlegen({ name: 'Test', einwilligungen: { sync: true, ki: true } });
};
const T = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  const calls = [], fremd = [], ki = [];
  const aus = () => ({ verbunden: false, abgelaufen: false, bis: null, seit: null });
  const G = { kalender: aus(), postfach: aus() };
  const an = (t, tage = 7) => { G[t] = { verbunden: true, abgelaufen: false, bis: tage === null ? null : new Date(Date.now() + tage * 864e5).toISOString(), seit: new Date().toISOString() + Math.random() }; };
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url(), d = JSON.parse(r.request().postData() || '{}');
    if (/^https:\/\/accounts\.google\.com\//.test(u)) return r.fulfill({ contentType: 'text/html', body: '<p>Google-Anmeldung (nachgebildet)</p>' });
    if (/\/functions\/v1\/(gcal|gmail)$/.test(u)) {
      const f = u.split('/').pop(); calls.push({ f, ...d });
      if (d.op === 'status') return r.fulfill({ json: f === 'gcal' ? { ok: true, configured: true, connected: G.kalender.verbunden, abgelaufen: G.kalender.abgelaufen, bis: G.kalender.bis, konto: G, projekt: '123456789012' } : { ok: true, configured: true, connected: G.postfach.verbunden, abgelaufen: G.postfach.abgelaufen, bis: G.postfach.bis } });
      if (d.op === 'start') return r.fulfill({ json: { ok: true, url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=beispiel' } });
      if (d.op === 'events') return r.fulfill({ json: { ok: true, events: [{ id: 'g1', title: 'Zahnarzt (Beispiel)', date: T, start: '09:30', end: '10:00' }, { id: 'f1', title: 'Essen bei Oma', date: T, start: '12:00', end: '13:00', kalender: 'Familie' }] } });
      if (d.op === 'disconnect') { if (d.alles || f === 'gcal') G.kalender = aus(); if (d.alles || f === 'gmail') G.postfach = aus(); return r.fulfill({ json: { ok: true } }); }
    }
    if (/\/functions\/v1\/ki-chat$/.test(u)) { ki.push(d); return r.fulfill({ json: d.check ? { ok: true, ready: true, usedUsd: 0, limitUsd: 1.1 } : { ok: true, reply: 'Gut.', actions: [], usage: { in: 1, out: 1 }, usedUsd: 0, limitUsd: 1.1 } }); }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const laden = async h => { await p.goto(url + h); await p.reload(); await p.waitForTimeout(900); };
  const fokus = async () => { await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(700); };
  const karte = () => p.textContent('#gkKarte');
  const zuGoogle = async () => { const [w] = await Promise.all([ctx.waitForEvent('page'), p.click('#gkForm .btn:not(.sec)')]); await w.waitForLoadState().catch(() => {}); await p.waitForTimeout(300); const ziel = w.url(); await w.close(); return ziel; };
  await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, [KEY, true]);

  // Ohne Zustimmung im Profil: keine Anfrage, auch nicht „nur nachsehen“
  for (const h of ['#heute', '#ki', '#mehr/verbindungen']) await laden(h);
  ok(calls.length === 0, 'Ohne Zustimmung im Profil: keine Anfrage an Kalender und Postfach' + (calls.length ? ' ' + JSON.stringify(calls) : ''));
  ok(/noch nicht erlaubt/.test(await karte()), 'Karte nennt den Grund');
  // Verbinden
  await laden('#mehr/verbindungen');
  ok(/Kalender/.test(await karte()) && /Postfach/.test(await karte()) && (await p.textContent('#gkKarte .acts .btn')).trim() === 'Google-Konto verbinden', 'Verbindungen: eine Google-Karte mit einem Knopf');
  ok(await p.locator('#gkKarte .acts .btn').count() === 1, 'Nichts verbunden: kein „Trennen“');
  await p.click('#gkKarte [data-act=gkAuf]');
  const blatt = await p.textContent('#sheetBody');
  ok(await p.isChecked('#gkForm input[value=kalender]') && await p.isChecked('#gkForm input[value=postfach]') && /nicht überprüft/.test(blatt) && /Alle auswählen/.test(blatt), 'Fenster: beides vorgewählt, Google-Schritte erklärt');
  const breite = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(breite[0] <= breite[1], 'Fenster passt auf ein kleines iPhone');
  await p.click('#sheetBody [data-close]:not(.sheet-bg)'); ok(!calls.some(c => c.op === 'start') && !(await p.evaluate(k => CPP.create({ prefix: k }).erlaubt('postfach'), KEY)), 'Abbrechen: nichts gestartet, keine Zustimmung gespeichert');
  await p.click('#gkKarte [data-act=gkAuf]');
  ok(/^https:\/\/accounts\.google\.com\//.test(await zuGoogle()), 'Weiter öffnet die Google-Anmeldung');
  ok(calls.find(c => c.op === 'start').umfang.join() === 'kalender,postfach' && calls.filter(c => c.op === 'start').length === 1, 'Eine Anmeldung für beides');
  ok(await p.evaluate(k => { const x = CPP.create({ prefix: k }); return x.erlaubt('kalender') && x.erlaubt('postfach') && !x.erlaubt('bank'); }, KEY), 'Zustimmung gemerkt, nur für die angekreuzten Punkte');
  await fokus(); ok(/Was stand bei Google/.test(await karte()) && await p.evaluate(() => document.querySelector('.gk-hilfe').open), 'Zurück ohne Erfolg: Hilfe klappt auf');
  an('kalender'); await fokus();
  ok(/Postfach fehlt/.test(await p.textContent('#toast')) && (await p.textContent('#gkKarte .acts .btn')).includes('Postfach dazu verbinden'), 'Häkchen vergessen: App sagt es und bietet nur das Postfach an');
  await p.click('#gkKarte [data-act=gkAuf]'); ok(!(await p.isChecked('#gkForm input[value=kalender]')) && await p.isChecked('#gkForm input[value=postfach]'), 'Dazu verbinden: nur Postfach vorgewählt');
  await zuGoogle(); an('postfach'); await p.waitForTimeout(6000);
  ok(/Google verbunden: Postfach/.test(await p.textContent('#toast')) && /auswerten und aufräumen/.test(await karte()), 'App merkt es von selbst, auch ohne Fensterwechsel');
  ok(/neue Anmeldung/.test(await karte()) && (await p.getAttribute('#gkKarte a[target=_blank]', 'href')) === 'https://console.cloud.google.com/auth/audience?project=123456789012', 'Frist wird genannt, Weg zur dauerhaften Anmeldung verlinkt');
  const st = calls.filter(c => c.op === 'status').length; await p.waitForTimeout(5500); ok(calls.filter(c => c.op === 'status').length === st, 'Danach keine weiteren Nachfragen');

  // KI: weiterer Kalender nur lesen
  await laden('#ki'); await p.check('#kcCtx').catch(() => {}); await p.fill('#kcQ', 'Was steht an?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  const kx = (ki.filter(x => x.messages).pop() || {}).context || '';
  ok(/\[g1\] Zahnarzt/.test(kx) && /Essen bei Oma \([^)]*nur lesen\)/.test(kx) && !/\[g2\]/.test(kx), 'Termin aus weiterem Kalender: sichtbar, aber nicht änderbar');

  // Fristen in „Mein Tag“
  await laden('#heute'); ok(/Zahnarzt/.test(await p.textContent('#view .hb[data-hb=tag]')) && /Essen bei Oma/.test(await p.textContent('#view .hb[data-hb=tag]')), 'Heute: Google-Termine stehen in „Mein Tag“, auch aus weiteren Kalendern');
  ok(await p.locator('.gk-tag').count() === 0, 'Heute: kein Hinweis, solange nichts zu tun ist');
  an('kalender', 0.5); an('postfach', 0.5); await laden('#heute'); ok(await p.locator('.gk-tag').count() === 1 && /weniger als 24 Stunden/.test(await p.textContent('.gk-tag')), 'Heute: Hinweis am letzten Tag');
  await laden('#mehr/verbindungen'); ok(/Anmeldung erneuern/.test(await karte()), 'Verbindungen: „Anmeldung erneuern“');
  await p.click('#gkKarte [data-act=gkAuf]'); await zuGoogle(); await fokus(); ok(!/Google verbunden/.test(await p.textContent('#toast')), 'Erneuern: nicht vorschnell „verbunden“');
  an('kalender'); an('postfach'); await fokus(); ok(/Google verbunden: Kalender und Postfach/.test(await p.textContent('#toast')), 'Erneuern erkannt');
  G.kalender = { ...aus(), abgelaufen: true }; G.postfach = { ...aus(), abgelaufen: true };
  await laden('#heute'); ok(/Google neu anmelden/.test(await p.textContent('.gk-tag')), 'Abgelaufen: Hinweis auf Heute'); await p.click('.gk-tag'); ok(await p.isVisible('#gkForm'), 'Tippen öffnet die Anmeldung');
  await laden('#ki'); ok(/abgelaufen/.test(await p.textContent('#kcGoogle')), 'KI: „Google-Anmeldung abgelaufen“');
  an('kalender', null); an('postfach', null); await laden('#mehr/verbindungen'); ok(!/neue Anmeldung|alle 7 Tage/.test(await karte()), 'Dauerhafte Anmeldung: keine Frist, kein Hinweis');

  // Trennen
  await p.click('#gkKarte [data-act=gkOff]'); await p.waitForTimeout(500);
  ok(calls.some(c => c.op === 'disconnect' && c.alles === true) && (await p.textContent('#gkKarte .acts .btn')).includes('Google-Konto verbinden'), 'Trennen: beides aus');
  ok(calls.every(c => !JSON.stringify(c).includes('Beispiel-Passwort')) && !(await p.evaluate(() => JSON.stringify({ ...localStorage }))).includes('Oma'), 'Kein Sync-Passwort im Inhalt, keine Termine im Speicher');

  // Zustimmung zurückgenommen, auf dem Server aber noch verbunden: keine Anfrage, Löschen bleibt möglich
  an('kalender'); an('postfach'); await p.evaluate(k => { const x = CPP.create({ prefix: k }); x.setzeEinwilligung('kalender', false); x.setzeEinwilligung('postfach', false); }, KEY); calls.length = 0;
  for (const h of ['#heute', '#ki', '#mehr/verbindungen']) await laden(h);
  ok(calls.length === 0, 'Zustimmung zurückgenommen: keine Anfrage mehr');
  await p.click('#gkKarte summary'); await p.click('#gkKarte [data-act=gkOff]'); await p.waitForTimeout(400);
  ok(calls.some(c => c.op === 'disconnect' && c.alles === true) && !G.kalender.verbunden, 'Verbindung auf dem Server lässt sich trotzdem löschen');

  // iPhone, App vom Home-Bildschirm: echter Link statt leerem Fenster, und die Anmeldung übersteht ein Neuladen der App
  G.kalender = aus(); G.postfach = aus(); calls.length = 0;
  const h = await ctx.newPage(); h.on('pageerror', e => errs.push('Home: ' + e.message));
  await h.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  await h.goto(url); await h.evaluate(seed, [KEY, true]); await h.goto(url + '#mehr/verbindungen'); await h.reload(); await h.waitForTimeout(900);
  const warte = () => h.evaluate(k => localStorage.getItem(k + '.gkWarte'), KEY);
  const starten = async () => { await h.click('#gkKarte [data-act=gkAuf]'); await h.click('#gkForm .btn:not(.sec)'); await h.waitForSelector('#gkLink'); };
  const vorher = ctx.pages().length; await starten();
  ok(ctx.pages().length === vorher && /^https:\/\/accounts\.google\.com\//.test(await h.getAttribute('#gkLink', 'href')), 'Home-Bildschirm: kein leeres Fenster, sondern ein Link zu Google');
  const bh = await h.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.querySelector('#gkLink').getBoundingClientRect().height]); ok(bh[0] <= bh[1] && bh[2] >= 44, 'Home-Bildschirm: passt aufs iPhone, Knopf groß genug');
  if (process.env.BILD) await h.waitForTimeout(700), await h.screenshot({ path: process.env.BILD });
  const tippen = async () => { const [w] = await Promise.all([ctx.waitForEvent('page'), h.click('#gkLink')]); await w.waitForLoadState().catch(() => {}); const z = w.url(); await w.close(); return z; };
  ok(/^https:\/\/accounts\.google\.com\//.test(await tippen()) && await h.isVisible('#gkLink'), 'Home-Bildschirm: Link öffnet Google, die App bleibt stehen');
  ok(!/Beispiel-Passwort|accounts/.test(await warte()) && JSON.parse(await warte()).soll.length === 2, 'Gemerkt werden nur Teile und Uhrzeit');
  an('kalender'); await h.reload(); await h.waitForTimeout(2200);
  ok(/Kalender verbunden/.test(await h.textContent('#toast')) && (await warte()) === null, 'App neu geladen: Verbindung wird trotzdem erkannt');
  await starten(); await h.reload(); await h.waitForTimeout(2200);
  ok((await warte()) !== null && !/verbunden ✓/.test(await h.textContent('#toast')), 'Neu geladen ohne neue Verbindung: kein falsches „verbunden“');
  an('postfach'); await h.waitForTimeout(5600); ok(/Postfach/.test(await h.textContent('#toast')) && (await warte()) === null, 'Danach erkennt die App das Postfach');
  G.postfach = aus(); await h.reload(); await h.waitForTimeout(900); await starten(); an('postfach'); await h.evaluate(() => dispatchEvent(new Event('focus'))); await h.waitForTimeout(700);
  ok(!(await h.isVisible('#gkLink')), 'Nach der Verbindung schließt sich das Fenster von selbst');
  await h.goto(new URL(url).origin + '/google.html?st=ok&kalender=ja&postfach=ja'); await h.click('#zu'); await h.waitForTimeout(500);
  ok(/#mehr\/verbindungen$/.test(h.url()), 'Rückkehr-Seite in der App: Knopf führt direkt zurück'); await h.close();

  // Rückkehr-Seite
  const seite = new URL(url).origin + '/google.html';
  const lies = async q => { await p.goto(seite + q); return p.evaluate(() => document.querySelector('main').innerText); };
  ok(/Google-Konto verbunden ✓/.test(await lies('?st=ok&kalender=ja&postfach=ja')), 'Rückkehr-Seite: verbunden');
  ok(/Fast fertig/.test(await lies('?st=ok&kalender=ja&postfach=fehlt')) && /Alle auswählen/.test(await lies('?st=ok&kalender=ja&postfach=fehlt')), 'Rückkehr-Seite: Häkchen fehlt');
  await lies('?st=ok&postfach=api&projekt=123456789012'); ok(await p.getAttribute('li a', 'href') === 'https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=123456789012', 'Rückkehr-Seite: Gmail einschalten');
  const boese = await lies('?st=%3Cimg%20src=x%3E&kalender=%3Cb%3Ex&projekt=1%22'); ok(/Nur aus CentPilot heraus/.test(boese) && !/img|<b/.test(boese), 'Rückkehr-Seite: Unbekanntes wird nicht angezeigt');
  await p.click('#zu'); await p.waitForTimeout(500).catch(() => {}); ok(p.isClosed() || await p.isVisible('#hier'), 'Rückkehr-Seite: Fenster zu oder Hinweis mit Weg zurück');
  ok(fremd.length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Google-Konto (App) ok');
  process.exit(fails ? 1 : 0);
})();
