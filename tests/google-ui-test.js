// Google-Dienste in der Oberfläche (Dev-Patch 99zn): node tests/google-ui-test.js http://localhost:8000/dev/ [localStorage-Key]
// Google wird komplett nachgebildet (fiktive Mails/Termine, keine echten Konten). Prüft: alles anfangs aus, Einwilligung nötig,
// Client-ID, Anmeldung je Dienst mit nur einem Bereich, Rückkehr mit Token, Inhalte nur im Arbeitsspeicher, nichts an die KI,
// Drive-Backup erst nach Bestätigung + Rückgängig, Trennen widerruft, Mehr → Daten erklärt, Tastatur/ARIA, keine Fehler.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const CID = '123456789012-abcdefghij0123456789.apps.googleusercontent.com';
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  localStorage.clear(); sessionStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  const auth = [], api = [], revoke = [], fremd = [], ki = []; let upload = null, geloescht = '';
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const req = r.request(), u = req.url(), h = req.headers();
    if (/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/.test(u)) { auth.push(u); return r.fulfill({ contentType: 'text/html', body: '<p>Google-Anmeldung (nachgebildet)</p>' }); }
    if (u === 'https://oauth2.googleapis.com/revoke') { revoke.push(req.postData()); return r.fulfill({ status: 200, body: '' }); }
    if (/^https:\/\/(gmail|www)\.googleapis\.com\//.test(u)) {
      api.push({ u, auth: h.authorization || '', m: req.method() });
      if (/labels\/INBOX$/.test(u)) return r.fulfill({ json: { id: 'INBOX', messagesUnread: 7, messagesTotal: 120 } });
      if (/messages\?/.test(u)) return r.fulfill({ json: { messages: [{ id: 'a1' }, { id: 'a2' }] } });
      if (/messages\/a1\?/.test(u)) return r.fulfill({ json: { id: 'a1', labelIds: ['INBOX', 'UNREAD'], payload: { headers: [{ name: 'From', value: 'Beispiel-Shop <info@shop.example>' }, { name: 'Subject', value: 'Versandbestätigung 4711' }] } } });
      if (/messages\/a2\?/.test(u)) return r.fulfill({ json: { id: 'a2', labelIds: ['INBOX'], payload: { headers: [{ name: 'From', value: 'Oma <oma@gmx.example>' }, { name: 'Subject', value: 'Kuchen am Sonntag' }] } } });
      if (/calendar\/v3\/calendars\/primary\/events/.test(u)) return r.fulfill({ json: { items: [{ summary: 'Zahnarzt Beispiel', start: { dateTime: '2026-12-16T10:00:00+01:00' }, end: { dateTime: '2026-12-16T10:30:00+01:00' } }] } });
      if (/upload\/drive\/v3\/files/.test(u)) { upload = { body: req.postData() || '', typ: h['content-type'] }; return r.fulfill({ json: { id: 'f123', name: 'CentPilot-Backup.json', createdTime: '2026-12-15T12:00:00Z' } }); }
      if (/drive\/v3\/files\/f123$/.test(u) && req.method() === 'DELETE') { geloescht = 'f123'; return r.fulfill({ status: 204, body: '' }); }
      if (/drive\/v3\/files\?/.test(u)) return r.fulfill({ json: { files: upload && !geloescht ? [{ id: 'f123', name: 'CentPilot-Backup.json', createdTime: '2026-12-15T12:00:00Z', size: '2048', webViewLink: 'https://drive.google.com/file/d/f123/view' }] : [] } });
      return r.fulfill({ status: 404, json: {} });
    }
    if (/\/functions\/v1\/ki-chat$/.test(u)) { ki.push(req.postData() || ''); return r.fulfill({ json: { ok: true, ready: true } }); }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#mehr/verbindungen'); await p.reload(); await p.waitForTimeout(600);
  ok((await p.textContent('#view')).includes('Google-Dienste') && (await p.textContent('#view')).includes('alle aus'), 'Verbindungen: Zeile „Google-Dienste“, alle aus');
  await p.click('a[href="#mehr/google"]'); await p.waitForTimeout(500);
  ok(await p.isVisible('h1:has-text("Google-Dienste")'), 'Seite Google-Dienste öffnet');
  ok((await p.$$('.gg-d')).length === 3 && (await p.$$('.gg-d input[name=ggOk]:checked')).length === 0 && (await p.$$('[data-act=ggVerb]')).length === 0, 'Drei getrennte Dienste, alle aus, keine Anmeldung möglich');
  const t0 = await p.textContent('#view');
  ok(t0.includes('gmail.metadata') && t0.includes('calendar.events.readonly') && t0.includes('drive.file'), 'Bereiche je Dienst sichtbar');
  ok(t0.includes('nie an die KI'), 'Hinweis: nichts an die KI');
  // Einschalten ohne Häkchen
  await p.click('#gg-gmail [data-act=ggAn]'); await p.waitForTimeout(300);
  ok((await p.textContent('#ggMsg')).includes('Häkchen') && !(await p.evaluate(k => localStorage.getItem(k + '.google') || '', KEY)).includes('"ja":true'), 'Ohne Häkchen: bleibt aus, verständlicher Hinweis');
  // Mit Häkchen (per Tastatur)
  await p.focus('#gg-gmail input[name=ggOk]'); await p.keyboard.press('Space');
  await p.click('#gg-gmail [data-act=ggAn]'); await p.waitForTimeout(300);
  ok(await p.isVisible('#gg-gmail [data-act=ggVerb][disabled]'), 'Eingeschaltet; Anmelden gesperrt, solange Client-ID fehlt');
  ok(!(await p.isVisible('#gg-kalender [data-act=ggVerb]')) && !(await p.isVisible('#gg-drive [data-act=ggVerb]')), 'Kalender und Drive bleiben aus');
  // Client-ID
  await p.fill('#ggCid input[name=cid]', 'GOCSPX-geheim'); await p.click('#ggCid button'); await p.waitForTimeout(300);
  ok((await p.textContent('#ggMsg')).includes('Client-ID'), 'Secret statt Client-ID wird abgelehnt');
  await p.fill('#ggCid input[name=cid]', CID); await p.click('#ggCid button'); await p.waitForTimeout(300);
  ok(await p.isEnabled('#gg-gmail [data-act=ggVerb]'), 'Mit Client-ID: „Bei Google anmelden“ aktiv');
  // Anmelden → Google (nachgebildet)
  await Promise.all([p.waitForURL(/accounts\.google\.com/), p.click('#gg-gmail [data-act=ggVerb]')]);
  const au = new URL(auth[auth.length - 1]);
  ok(au.searchParams.get('scope') === 'https://www.googleapis.com/auth/gmail.metadata' && au.searchParams.get('response_type') === 'token' && au.searchParams.get('include_granted_scopes') === 'false', 'Anmeldung fragt nur gmail.metadata an, ohne Refresh-Token');
  ok(au.searchParams.get('redirect_uri') === url, 'Weiterleitung zurück zur App: ' + au.searchParams.get('redirect_uri'));
  const state = au.searchParams.get('state');
  // Rückkehr mit Token
  await p.goto(url + '#access_token=ya29.test-gmail&token_type=Bearer&expires_in=3599&scope=' + encodeURIComponent('https://www.googleapis.com/auth/gmail.metadata') + '&state=' + encodeURIComponent(state)); await p.waitForTimeout(1200);
  ok(!/access_token/.test(p.url()) && p.url().endsWith('#mehr/google'), 'Token sofort aus der Adresse entfernt');
  const t1 = await p.textContent('#view');
  ok(t1.includes('Gmail verbunden') && t1.includes('7') && t1.includes('Beispiel-Shop') && t1.includes('Kuchen am Sonntag'), 'Gmail: ungelesen + letzte Mails');
  ok(api.every(x => x.auth === 'Bearer ya29.test-gmail') && api.every(x => /^https:\/\/gmail\.googleapis\.com\//.test(x.u)) && api.every(x => x.m === 'GET'), 'Nur lesende Gmail-Aufrufe, nur mit dem Gmail-Token');
  ok(api.filter(x => /messages\/a/.test(x.u)).every(x => /format=metadata/.test(x.u)), 'Mails nur als Kopfzeilen (format=metadata)');
  const store = await p.evaluate(() => JSON.stringify(localStorage));
  ok(!store.includes('ya29') && !store.includes('Kuchen') && !store.includes('Beispiel-Shop'), 'Weder Token noch Mail-Inhalte im dauerhaften Speicher');
  // Kalender getrennt
  await p.check('#gg-kalender input[name=ggOk]'); await p.click('#gg-kalender [data-act=ggAn]'); await p.waitForTimeout(200);
  await Promise.all([p.waitForURL(/accounts\.google\.com/), p.click('#gg-kalender [data-act=ggVerb]')]);
  const ak = new URL(auth[auth.length - 1]);
  ok(ak.searchParams.get('scope') === 'https://www.googleapis.com/auth/calendar.events.readonly', 'Kalender: eigene Anmeldung, nur calendar.events.readonly');
  // Antwort mit zu vielen Bereichen → abgelehnt und widerrufen
  await p.goto(url + '#access_token=ya29.zuviel&expires_in=3599&scope=' + encodeURIComponent('https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/drive') + '&state=' + encodeURIComponent(ak.searchParams.get('state'))); await p.waitForTimeout(800);
  ok((await p.textContent('#ggMsg')).includes('nicht genau') && revoke.some(x => x.includes('ya29.zuviel')), 'Zu viele Bereiche: nicht verbunden, Freigabe widerrufen');
  ok((await p.textContent('#gg-gmail')).includes('verbunden'), 'Gmail bleibt verbunden (Sitzung)');
  // Drive
  await p.check('#gg-drive input[name=ggOk]'); await p.click('#gg-drive [data-act=ggAn]'); await p.waitForTimeout(200);
  await Promise.all([p.waitForURL(/accounts\.google\.com/), p.click('#gg-drive [data-act=ggVerb]')]);
  const ad = new URL(auth[auth.length - 1]);
  await p.goto(url + '#access_token=ya29.test-drive&expires_in=3599&scope=' + encodeURIComponent('https://www.googleapis.com/auth/drive.file') + '&state=' + encodeURIComponent(ad.searchParams.get('state'))); await p.waitForTimeout(1000);
  ok((await p.textContent('#gg-drive')).includes('Noch kein Backup'), 'Drive verbunden, noch kein Backup');
  await p.click('[data-act=ggDriveFrage]'); await p.waitForTimeout(200);
  ok(upload === null && await p.isVisible('[data-act=ggDriveJa]'), 'Backup erst nach Bestätigung (Rückfrage sichtbar, nichts hochgeladen)');
  await p.click('[data-act=ggDriveJa]'); await p.waitForTimeout(900);
  ok(upload && /multipart\/related/.test(upload.typ) && upload.body.includes('"tx"') && !upload.body.includes('"sync"'), 'Backup hochgeladen, ohne Sync-Daten');
  ok(api.filter(x => /drive\/v3/.test(x.u)).every(x => x.auth === 'Bearer ya29.test-drive'), 'Drive-Aufrufe nur mit dem Drive-Token');
  ok((await p.textContent('#gg-drive')).includes('CentPilot-Backup.json') && await p.isVisible('[data-act=ggUndo]'), 'Backup in der Liste, „Rückgängig“ sichtbar');
  await p.click('[data-act=ggUndo]'); await p.waitForTimeout(800);
  ok(geloescht === 'f123' && (await p.textContent('#gg-drive')).includes('Noch kein Backup'), 'Rückgängig löscht das gerade gespeicherte Backup');
  // Mehr → Daten
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(500);
  await p.click('#ggDaten summary'); const td = await p.textContent('#ggDaten');
  ok(td.includes('Datenfluss') && td.includes('Getrennt') && td.includes('gmail.metadata') && td.includes('drive.file') && td.includes('Keine KI') && td.includes('Widerrufen'), 'Mehr → Daten erklärt Datenfluss, Zweck, Umfang, Trennung, Widerruf');
  // Nichts an die KI
  ok(!ki.some(x => /Kuchen|Beispiel-Shop|Zahnarzt Beispiel|ya29/.test(x)), 'Keine Google-Inhalte an die KI');
  // Trennen
  await p.goto(url + '#mehr/google'); await p.waitForTimeout(500);
  await p.click('#gg-gmail [data-act=ggTrenn]'); await p.waitForTimeout(500);
  ok(revoke.some(x => x === 'token=ya29.test-gmail') && (await p.textContent('#gg-gmail')).includes('aus') && !(await p.textContent('#gg-gmail')).includes('Kuchen'), 'Trennen: Freigabe widerrufen, Inhalte weg, Gmail aus');
  ok((await p.textContent('#gg-drive')).includes('verbunden'), 'Drive bleibt davon unberührt');
  // Alles vergessen
  await p.click('[data-act=ggAlleFrage]'); await p.click('[data-act=ggAlle]'); await p.waitForTimeout(500);
  const g2 = await p.evaluate(k => [localStorage.getItem(k + '.google'), JSON.stringify(sessionStorage)], KEY);
  ok(g2[0] === null && !g2[1].includes('ya29') && revoke.some(x => x === 'token=ya29.test-drive'), 'Alles vergessen: Client-ID, Zustimmungen, Token weg, Drive widerrufen');
  // Barrierefreiheit: Bedienelemente mindestens 44 px hoch
  const klein = await p.$$eval('#view .gg-d button, #view .gg-d label.ck, #ggCid button', els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent.trim()));
  ok(!klein.length, 'Tippflächen mind. 44 px' + (klein.length ? ': ' + klein.join(', ') : ''));
  ok(!fremd.length, 'Keine anderen fremden Adressen' + (fremd.length ? ': ' + fremd.join(', ') : ''));
  ok(!errs.length, 'Keine Konsolenfehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} FEHLER` : '\nAlle Google-Oberflächen-Prüfungen ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
