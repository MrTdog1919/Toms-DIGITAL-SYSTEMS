// Google Tasks und Google Drive in der App: node tests/google-dienste-test.js http://localhost:8000/ [localStorage-Key]
// Server und Google sind nachgebildet (keine echten Konten, fiktive Daten). Prüft: Karte und Verbinden, Einkaufsliste ↔ Google Tasks
// in beide Richtungen (nie löschen), Fristen als Aufgaben, Drive-Sicherung verschlüsselt, Laden mit Rückgängig, Umsätze als Google Tabelle,
// Hinweis bei ausgeschalteter Schnittstelle, ohne Zustimmung keine Anfrage, alter Server ohne Tasks/Drive.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = ([k, profil]) => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.sync = { token: 'Beispiel-Passwort-123' };
  s.recurring.push({ id: 'vt1', name: 'Handyvertrag (Beispiel)', type: 'Vertrag', amount: 19.99, interval: 1, first: '2026-01-05', cat: 'Handy & Internet', endDate: MP.addMonths(MP.localToday(), 3), notice: 1 });
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
  localStorage.setItem(k + '.kochen', JSON.stringify({ liste: [{ id: 'e1', t: 'Milch', ok: false }, { id: 'e2', t: 'Brot', ok: false }] }));
  if (profil) CPP.create({ prefix: k }).anlegen({ name: 'Test', einwilligungen: { sync: true } });
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  const calls = [], fremd = [];
  const an = () => ({ verbunden: true, abgelaufen: false, bis: null, seit: '2026-12-24T20:00:00Z' }), aus = () => ({ verbunden: false, abgelaufen: false, bis: null, seit: null });
  const G = { kalender: an(), postfach: an(), aufgaben: aus(), drive: aus(), alt: false, apiAus: '', drive_daten: [] };
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url(), d = JSON.parse(r.request().postData() || '{}');
    if (/^https:\/\/(accounts|docs)\.google\.com\//.test(u)) return r.fulfill({ contentType: 'text/html', body: '<p>Google (nachgebildet)</p>' });
    if (/\/functions\/v1\/(gcal|gmail)$/.test(u)) {
      const f = u.split('/').pop(); calls.push({ f, ...d });
      if (d.op === 'status') { const konto = G.alt ? { kalender: G.kalender, postfach: G.postfach } : { kalender: G.kalender, postfach: G.postfach, aufgaben: G.aufgaben, drive: G.drive }; return r.fulfill({ json: { ok: true, configured: true, connected: G.kalender.verbunden, abgelaufen: false, bis: null, konto, projekt: '123456789012' } }); }
      if (d.op === 'start') return r.fulfill({ json: { ok: true, url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=beispiel' } });
      if (d.op === 'events') return r.fulfill({ json: { ok: true, events: [] } });
      if (G.apiAus && d.op.startsWith(G.apiAus === 'tasks' ? 'aufgaben' : 'drive')) return r.fulfill({ status: 412, json: { ok: false, error: 'aus', api: G.apiAus, projekt: '123456789012' } });
      if (d.op === 'aufgaben_abgleich') return r.fulfill({ json: { ok: true, liste: d.liste, neu: ['Butter', 'milch'], erledigt: d.offen.some(o => o.g && o.t === 'Brot') ? ['Brot'] : [], gesendet: d.offen.filter(o => !o.g).length, abgehakt: 0 } });
      if (d.op === 'aufgaben_senden') return r.fulfill({ json: { ok: true, liste: d.liste, neu: d.items.length, schon: 0 } });
      if (d.op === 'drive_sichern') { G.drive_daten.push(d.daten); return r.fulfill({ json: { ok: true, datei: { id: 'D000000000001', name: d.name, zeit: '2026-12-24T21:00:00Z', groesse: d.daten.length } } }); }
      if (d.op === 'drive_liste') return r.fulfill({ json: { ok: true, dateien: G.drive_daten.map((x, i) => ({ id: 'D00000000000' + (i + 1), name: 'CentPilot-Sicherung.json', zeit: '2026-12-24T21:00:00Z', groesse: x.length })) } });
      if (d.op === 'drive_holen') return r.fulfill({ json: { ok: true, daten: G.drive_daten[0] } });
      if (d.op === 'drive_tabelle') { G.tsv = d.tsv; return r.fulfill({ json: { ok: true, link: 'https://docs.google.com/spreadsheets/d/beispiel/edit' } }); }
      return r.fulfill({ json: { ok: true } });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  p.setDefaultTimeout(6000);
  const laden = async h => { await p.goto(url + h); await p.reload(); await p.waitForTimeout(1000); };
  const ops = () => calls.map(c => c.op);
  const koch = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.kochen') || '{}'), KEY);
  await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, [KEY, true]);

  // Ohne Zustimmung im Profil: nichts
  for (const h of ['#mehr/kochen', '#mehr/daten', '#vertraege', '#mehr/verbindungen']) await laden(h);
  ok(calls.length === 0, 'Ohne Zustimmung: keine Anfrage an Google');
  ok(await p.locator('[data-act=ekGoogle]').count() === 0, 'Ohne Verbindung: kein Abgleich-Knopf');

  // Mit Zustimmung für Kalender: Karte zeigt Tasks und Drive als „dazu verbinden“
  await p.evaluate(k => { const P = CPP.create({ prefix: k }); P.setzeEinwilligung('kalender', true); P.setzeEinwilligung('postfach', true); }, KEY);
  await laden('#mehr/verbindungen');
  const karte = await p.textContent('#gkKarte');
  ok(/Google Tasks/.test(karte) && /Google Drive/.test(karte) && /Google Tasks und Google Drive dazu verbinden/.test(karte), 'Karte: Tasks und Drive mit einem Knopf „dazu verbinden“');
  await p.click('#gkKarte [data-arg=mehr]');
  ok(await p.isChecked('#gkForm input[value=aufgaben]') && await p.isChecked('#gkForm input[value=drive]') && !(await p.isChecked('#gkForm input[value=kalender]')), 'Fenster: nur Tasks und Drive vorgewählt');
  ok(/nie etwas gelöscht/.test(await p.textContent('#gkForm')) && /nur Dateien, die sie selbst angelegt hat/.test(await p.textContent('#gkForm')), 'Fenster erklärt: nie löschen, nur eigene Dateien');
  const [w] = await Promise.all([ctx.waitForEvent('page'), p.click('#gkForm .btn:not(.sec)')]); await w.close();
  const st = calls.find(c => c.op === 'start');
  ok(st && st.umfang.join() === 'aufgaben,drive', 'Verbinden fragt nur Tasks und Drive an');
  ok(await p.evaluate(k => { const P = CPP.create({ prefix: k }); return P.erlaubt('aufgaben') && P.erlaubt('drive'); }, KEY), 'Zustimmung im Profil gespeichert');
  G.aufgaben = an(); G.drive = an(); G.aufgaben.seit = G.drive.seit = '2026-12-24T21:30:00Z';
  await p.evaluate(() => dispatchEvent(new Event('focus')));
  // Läuft gerade eine Prüfung, kommt der Stand erst mit der nächsten (alle 5 s): warten statt fester Pause (auf langsamen Rechnern sonst zu kurz)
  await p.waitForFunction(() => { const t = (document.querySelector('#gkKarte') || {}).textContent || ''; return /verbunden · Einkaufsliste und Fristen/.test(t) && /verbunden · Sicherung und Tabellen/.test(t); }, null, { timeout: 12000 }).catch(() => {});
  ok(/verbunden · Einkaufsliste und Fristen/.test(await p.textContent('#gkKarte')) && /verbunden · Sicherung und Tabellen/.test(await p.textContent('#gkKarte')), 'Nach der Anmeldung: beide verbunden');

  // Einkaufsliste ↔ Google Tasks
  await laden('#mehr/kochen');
  ok(await p.locator('[data-act=ekGoogle]').count() === 1, 'Kochen & Einkauf: Knopf „Mit Google Tasks abgleichen“');
  calls.length = 0; await p.click('[data-act=ekGoogle]'); await p.waitForTimeout(800);
  const a1 = calls.find(c => c.op === 'aufgaben_abgleich');
  ok(a1 && a1.liste === 'Einkaufsliste' && a1.offen.map(o => o.t).join() === 'Milch,Brot' && a1.offen.every(o => !o.g), 'Abgleich schickt die offenen Einträge');
  let k = await koch();
  ok(k.liste.some(x => x.t === 'Butter' && x.g) && k.liste.filter(x => x.t.toLowerCase() === 'milch').length === 1 && k.liste.every(x => x.g), 'Neues aus Google kommt dazu, nichts doppelt, alles als „in Google“ gemerkt');
  calls.length = 0; await p.click('[data-act=ekGoogle]'); await p.waitForTimeout(800);
  k = await koch(); ok(k.liste.find(x => x.t === 'Brot').ok === true, 'In Google abgehakt → hier abgehakt');
  await p.click(`[data-act=ekWeg][data-arg="${k.liste.find(x => x.t === 'Milch').id}"]`); await p.waitForTimeout(300);
  k = await koch(); ok(k.weg && k.weg.includes('Milch'), 'Gelöscht, aber schon in Google: wird gemerkt, damit es dort abgehakt wird');
  calls.length = 0; await p.click('[data-act=ekGoogle]'); await p.waitForTimeout(800);
  const a3 = calls.find(c => c.op === 'aufgaben_abgleich');
  ok(a3.weg.includes('Milch') && a3.erledigt.includes('Brot') && (await koch()).weg.length === 0, 'Nächster Abgleich: Gelöschtes und Erledigtes gehen als „abhaken“ mit, Merkliste danach leer');

  // Fristen
  await laden('#vertraege');
  calls.length = 0; await p.click('[data-act=fristGoogle]'); await p.waitForTimeout(600);
  const f1 = calls.find(c => c.op === 'aufgaben_senden');
  ok(f1 && f1.liste === 'CentPilot' && f1.items.length >= 1 && f1.items[0].title === 'Kündigen: Handyvertrag (Beispiel)' && /^\d{4}-\d{2}-\d{2}$/.test(f1.items[0].due), 'Fristen: als Aufgabe mit Datum in die Liste „CentPilot“');
  ok(!JSON.stringify(f1).includes('19,99') && !JSON.stringify(f1).includes('19.99'), 'Fristen: keine Beträge an Google');

  // Drive: Sicherung verschlüsselt
  await laden('#mehr/daten');
  ok(await p.locator('.dr-karte [data-act=drSichern]').count() === 1, 'Daten: Karte Google Drive');
  await p.click('[data-act=drSichern]'); await p.waitForTimeout(1500);
  const roh = G.drive_daten[0] || '', obj = JSON.parse(roh || '{}');
  ok(obj.enc && obj.ct && obj.iv && !/Handyvertrag|Beispiel-Passwort|payee/.test(roh), 'Sicherung verschlüsselt, kein Klartext, kein Passwort');
  ok(/Zuletzt gesichert/.test(await p.textContent('.dr-karte')), 'Karte zeigt „zuletzt gesichert“');
  // Laden mit Rückgängig
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.recurring = s.recurring.filter(r => r.id !== 'vt1'); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await laden('#mehr/daten');
  await p.click('[data-act=drListe]'); await p.waitForTimeout(500);
  ok(/Rückgängig|rückgängig/.test(await p.textContent('#sheetBody')) && await p.locator('#sheetBody [data-act=drHolen]').count() === 1, 'Laden: Liste der Sicherungen, Hinweis auf Rückgängig');
  await p.click('#sheetBody [data-act=drHolen]'); await p.waitForTimeout(1500);
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).recurring.some(r => r.id === 'vt1'), KEY), 'Sicherung geladen: Daten wieder da');
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).sync.token === 'Beispiel-Passwort-123', KEY), 'Sync-Passwort bleibt das vom Gerät');

  // Tabelle
  await laden('#mehr/daten');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), p.click('[data-act=drTabelle]')]);
  await p.waitForTimeout(800);
  ok(/docs\.google\.com\/spreadsheets/.test(tab.url()) || /docs\.google\.com/.test(await tab.evaluate(() => location.href).catch(() => '')), 'Tabelle: öffnet Google Tabellen');
  await tab.close();
  ok(/^Datum\tBetrag\tEmpfänger/.test(G.tsv || '') && /\d+,\d{2}\t/.test(G.tsv || '') && /\d{2}\.\d{2}\.\d{4}\t/.test(G.tsv || ''), 'Tabelle: Tabulator, deutsches Datum und Komma');

  // Schnittstelle aus
  G.apiAus = 'tasks'; await laden('#mehr/kochen'); await p.click('[data-act=ekGoogle]'); await p.waitForTimeout(600);
  const link = await p.getAttribute('#gkApiLink', 'href').catch(() => '');
  ok(/console\.cloud\.google\.com\/apis\/library\/tasks\.googleapis\.com\?project=123456789012/.test(link || ''), 'Tasks im Google-Projekt aus: Link zum Einschalten');
  await p.click('#sheetBody [data-close]'); G.apiAus = '';

  // Alter Server ohne Tasks und Drive: nichts davon sichtbar
  G.alt = true; G.aufgaben = aus(); G.drive = aus();
  await laden('#mehr/verbindungen'); await p.waitForTimeout(400);
  ok(!/Google Tasks|Google Drive/.test(await p.textContent('#gkKarte')), 'Alter Server: Karte wie bisher');
  await laden('#mehr/kochen'); ok(await p.locator('[data-act=ekGoogle]').count() === 0, 'Alter Server: kein Abgleich-Knopf');

  // Rückkehr-Seite
  await p.goto(new URL('/google.html', url).href + '?st=ok&kalender=ja&aufgaben=ja&drive=api&projekt=123456789012'); // die Rückkehr-Seite gibt es nur einmal, im Hauptordner
  const rs = await p.textContent('main');
  ok(/Google Tasks ✓/.test(rs) && /Google Drive einschalten/.test(rs) && /drive\.googleapis\.com\?project=123456789012/.test(await p.getAttribute('#liste a', 'href')), 'Rückkehr-Seite: Tasks verbunden, Drive mit Link zum Einschalten');

  ok(!fremd.length, 'Keine Anfragen an fremde Server' + (fremd.length ? ' ' + fremd.join(' ') : ''));
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Google Tasks und Drive (App) ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
