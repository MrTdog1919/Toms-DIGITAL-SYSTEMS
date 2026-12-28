// Google Kalender in der Entwickler-Version (Dev-Patch 99): node tests/gcal-ui-test.js http://localhost:8000/dev/ [localStorage-Key]
// Server und Google werden nachgebildet (keine echten Konten). Prüft: Zustände „nicht eingerichtet“ / „Verbinden“ / „verbunden“,
// Verbinden öffnet die Google-Seite, Termine im KI-Überblick (nur mit Haken), Termin mit Google erst nach „Übernehmen“,
// Google-Termine in Planen sichtbar (nur lesen), nichts davon im Speicher, Trennen.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  s.sync = { token: 'Beispiel-Passwort-123' };
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  const fremd = [], gcal = [], ki = []; let configured = false, connected = false;
  const T = heute();
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/^https:\/\/accounts\.google\.com\//.test(u)) return r.fulfill({ contentType: 'text/html', body: '<p>Google-Anmeldung (nachgebildet)</p>' });
    if (/\/functions\/v1\/gmail$/.test(u)) return r.fulfill({ json: { ok: true, configured, connected: false } });
    if (/\/functions\/v1\/gcal$/.test(u)) {
      const d = JSON.parse(r.request().postData() || '{}'); gcal.push(d);
      if (d.op === 'status') return r.fulfill({ json: { ok: true, configured, connected } });
      if (d.op === 'start') return r.fulfill({ json: { ok: true, url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=beispiel' } });
      if (d.op === 'events') return r.fulfill({ json: { ok: true, events: [{ id: 'g1', title: 'Zahnarzt (Beispiel)', date: T, start: '09:30', end: '10:00', allDay: false }] } });
      if (d.op === 'create') return r.fulfill({ json: { ok: true, event: { id: 'g2', title: d.title, date: d.date, start: d.start, end: null, allDay: !d.start } } });
      if (d.op === 'update' || d.op === 'delete') return r.fulfill({ json: { ok: true } });
      if (d.op === 'disconnect') { connected = false; return r.fulfill({ json: { ok: true } }); }
    }
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const d = JSON.parse(r.request().postData() || '{}'); ki.push(d);
      if (d.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      const last = (d.messages || []).slice(-1)[0] || {};
      if (/lösch/i.test(last.content || '')) return r.fulfill({ json: { ok: true, reply: 'Soll ich ihn löschen?', actions: [{ art: 'loeschen', ref: 'g1' }], usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
      if (/verschieb/i.test(last.content || '')) return r.fulfill({ json: { ok: true, reply: 'So?', actions: [{ art: 'aendern', ref: 'g1', titel: null, datum: null, beginn: '11:00', ende: null }], usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
      // KI setzt google=false: Termin muss trotzdem in Google, weil der Kalender verbunden ist (Fix 12.12.)
      return r.fulfill({ json: { ok: true, reply: 'Mein Vorschlag:', actions: [{ art: 'termin', titel: 'Friseur', datum: T, beginn: '15:00', ende: null, google: false }], usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(900);
  ok((await p.textContent('#kcGcal')).includes('Noch nicht eingerichtet'), 'Ohne Google-Zugang: „Noch nicht eingerichtet“');
  configured = true; await p.reload(); await p.waitForTimeout(900); await p.waitForSelector('#kcConnections summary'); if(await p.getAttribute('#kcConnections','open')===null)await p.click('#kcConnections summary');
  ok(await p.isVisible('#kcGoogle button[data-act=gkAuf]') && await p.locator('#kcGcal,#kcPf').count() === 0, 'Eingerichtet: ein Knopf „Verbinden“ für beides');
  await p.click('#kcGoogle button[data-act=gkAuf]'); await p.uncheck('#gkForm input[value=postfach]');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), p.click('#gkForm .btn:not(.sec)')]);
  await popup.waitForLoadState().catch(() => {}); await p.waitForTimeout(400);
  ok(/accounts\.google\.com/.test(popup.url()), 'Verbinden öffnet die Google-Anmeldung');
  ok(gcal.find(x => x.op === 'start').umfang.join() === 'kalender', 'Nur der angekreuzte Teil wird angefragt');
  await popup.close(); connected = true;
  await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(900);
  ok((await p.textContent('#kcGcal')).includes('verbunden') && (await p.textContent('#kcGcal')).includes('Zahnarzt'), 'Nach Rückkehr: verbunden, heutiger Termin sichtbar');
  ok(!(await p.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).join(' '))).includes('Zahnarzt'), 'Google-Termine werden nicht gespeichert');
  // KI: ohne Haken kein Kalender im Versand, mit Haken schon
  await p.uncheck('#kcCtx');
  await p.fill('#kcQ', 'Was steht an?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(700);
  ok(ki.filter(x => x.messages).pop().context === '', 'Ohne Haken: kein Kalender an die KI');
  await p.check('#kcCtx');
  await p.fill('#kcQ', 'Trag Friseur um 15 Uhr in Google ein'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  ok(/Google Kalender.*Zahnarzt/.test(ki.filter(x => x.messages).pop().context), 'Mit Haken: Google-Termine im Überblick');
  ok(!gcal.some(x => x.op === 'create'), 'Vor „Übernehmen“ nichts im Google Kalender');
  const card = p.locator('.kc-acts').last().locator('.kc-act').first();
  ok((await card.textContent()).includes('Google Kalender'), 'Vorschlag zeigt „Google Kalender“');
  await card.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(900);
  const cr = gcal.find(x => x.op === 'create');
  ok(cr && cr.title === 'Friseur' && cr.date === T && cr.start === '15:00', 'Übernehmen trägt in Google ein (Titel, Datum, Uhrzeit)');
  ok(await card.locator('.kc-st.ok').count() === 1, 'Karte zeigt „Erledigt“');
  ok(!(await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Friseur'), 'Google-Termin nicht doppelt in Planen');
  // Ändern und Löschen über die KI (12.12.): erst nach Tippen, mit der echten Google-ID
  await p.fill('#kcQ', 'Verschieb den Zahnarzt auf 11 Uhr'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  ok(/\[g1\] Zahnarzt/.test(ki.filter(x => x.messages).pop().context), 'Überblick: Google-Termine mit Kürzel [g1]');
  const ch = p.locator('.kc-acts').last().locator('.kc-act').first();
  ok((await ch.textContent()).includes('11:00') && (await ch.textContent()).includes('vorher'), 'Änderungs-Karte zeigt neu und vorher');
  ok(!gcal.some(x => x.op === 'update'), 'Vor „Übernehmen“ nichts geändert');
  await ch.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(900);
  const up = gcal.find(x => x.op === 'update');
  ok(up && up.id === 'g1' && up.start === '11:00' && up.end === '11:30' && up.title === 'Zahnarzt (Beispiel)', 'Verschieben: gleiche Dauer, Titel bleibt');
  await p.fill('#kcQ', 'Lösch den Zahnarzt-Termin'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  const del = p.locator('.kc-acts').last().locator('.kc-act').first();
  ok((await del.textContent()).includes('Löschen: Zahnarzt') && await del.locator('button:has-text("Löschen")').count() === 1, 'Lösch-Karte mit Knopf „Löschen“');
  ok(!gcal.some(x => x.op === 'delete'), 'Vor „Löschen“ nichts gelöscht');
  await del.locator('button:has-text("Löschen")').click(); await p.waitForTimeout(900);
  ok(gcal.some(x => x.op === 'delete' && x.id === 'g1') && await del.locator('.kc-st.ok').count() === 1, 'Löschen im Google Kalender ausgeführt');
  // Planen zeigt Google-Termine (nur lesen)
  await p.click('.tabs a[data-v=planen]'); await p.waitForTimeout(1800);
  const fr = p.frameLocator('.lo-frame');
  ok(await fr.locator('.gcal-i:has-text("Zahnarzt")').count() === 1, 'Planen zeigt Google-Termin von heute');
  // Trennen
  await p.click('.tabs a[data-v=ki]'); await p.waitForTimeout(700);
  await p.click('#kcGcal button[data-act=gcOff]'); await p.waitForTimeout(700);
  ok(gcal.some(x => x.op === 'disconnect') && await p.isVisible('#kcGoogle button[data-act=gkAuf]'), 'Trennen: wieder „Verbinden“');
  ok(gcal.every(x => !JSON.stringify(x).includes('Beispiel-Passwort')), 'Sync-Passwort nicht im Inhalt');
  ok(fremd.length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Google Kalender (App) ok');
  process.exit(fails ? 1 : 0);
})();
