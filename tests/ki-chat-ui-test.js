// KI-Zentrale in der Entwickler-Version (Dev-Patch 97/98, Tab „KI“): node tests/ki-chat-ui-test.js http://localhost:8000/dev/ [localStorage-Key]
// Server wird nachgebildet (kein Schlüssel, kein echter Aufruf). Prüft: Zustand „nicht eingerichtet“, Senden/Antwort,
// Überblick nur mit Haken, keine Umsätze/IBAN im Versand, nichts im Speicher, Vorschläge (Aufgabe/Termin/Ausgabe/Seite)
// erst nach „Übernehmen“, Aufgabe landet in Planen (lifeos.v1), Budget-Fehler, keine fremden Aufrufe.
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
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const fremd = [], gesendet = []; let ready = false, budgetLeer = false;
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const body = JSON.parse(r.request().postData() || '{}'); gesendet.push(body);
      if (body.check) return r.fulfill({ json: { ok: true, ready, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      if (budgetLeer) return r.fulfill({ status: 402, json: { ok: false, error: 'Das Monatsbudget der KI ist aufgebraucht. Ab dem nächsten Monat geht es weiter.', usedUsd: 1.1, limitUsd: 1.1 } });
      const n = gesendet.filter(x => x.messages).length;
      const actions = n === 1 ? [] : [
        { art: 'aufgabe', titel: 'Müll rausbringen', datum: '2026-12-12', uhrzeit: '18:00', wichtig: false },
        { art: 'termin', titel: 'Friseur', datum: '2026-12-18', beginn: '15:00', ende: null, google: false },
        { art: 'geld', betrag: 12, wofuer: 'Döner', einnahme: false },
        { art: 'seite', seite: 'ausblick' },
      ];
      return r.fulfill({ json: { ok: true, reply: n === 1 ? 'Antwort 1: Erst die Fixkosten prüfen.' : 'Mein Vorschlag:', actions, usage: { in: 100, out: 20 }, usedUsd: 0.02, limitUsd: 1.1 } });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(500);
  ok(await p.isVisible('.tabs a.ki[data-v=ki]'), 'Tab „KI“ in der Mitte der Leiste');
  await p.click('.tabs a[data-v=ki]'); await p.waitForTimeout(600);
  ok(await p.isHidden('#addBtn'), 'KI-Zentrale ohne „+“');
  ok((await p.textContent('#kiState')).includes('noch nicht eingerichtet'), 'Ohne Schlüssel: „noch nicht eingerichtet“');
  ok(await p.isDisabled('#kcForm button[type=submit]'), 'Ohne Schlüssel: Senden gesperrt');
  ready = true; await p.reload(); await p.waitForTimeout(800); // wie nach dem Einrichten: Seite neu, Zustand neu geprüft
  ok((await p.textContent('#kiState')).includes('von 1,10 $'), 'Eingerichtet: Budget-Zeile sichtbar');
  ok(await p.isChecked('#kcCtx'), 'Überblick ist standardmäßig an (für Ändern/Löschen)');
  await p.uncheck('#kcCtx');
  await p.fill('#kcQ', 'Wie komme ich bis Monatsende hin? Meine IBAN ist DE89 3704 0044 0532 0130 00');
  await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(600);
  ok(await p.isVisible('.kc-msg.ai:has-text("Antwort 1")'), 'Antwort erscheint im Chat');
  const erste = gesendet.find(x => x.messages);
  ok(erste && erste.context === '', 'Ohne Haken: kein Finanz-Überblick gesendet');
  const alles = JSON.stringify(gesendet);
  ok(!/"tx"|"amount"|Netflix|REWE/i.test(alles), 'Keine Umsätze im Versand');
  await p.check('#kcCtx');
  await p.fill('#kcQ', 'Und pro Tag?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(600);
  const zweite = gesendet.filter(x => x.messages).pop();
  ok(zweite && /pro Tag/.test(zweite.context) && zweite.messages.length === 3, 'Mit Haken: kurzer Überblick + Verlauf gesendet');
  // Dev-Patch 99g: Verlauf bleibt wie bei Claude/ChatGPT auf dem Gerät, aber nur im eigenen Eintrag (<KEY>.kichat), nie in den synchronisierten Finanzdaten
  ok(await p.evaluate(() => Object.keys(localStorage).filter(k => (localStorage.getItem(k) || '').includes('Antwort 1')).every(k => /\.kichat$/.test(k))), 'Chat nur im Geräte-Verlauf, nicht in den Finanzdaten (Sync)');
  budgetLeer = true;
  await p.fill('#kcQ', 'Noch eine Frage'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(600);
  ok((await p.textContent('.kc-err')).includes('Monatsbudget'), 'Budget aufgebraucht: klare Meldung');
  ok(await p.locator('.kc-msg.me').count() === 2, 'Abgelehnte Frage bleibt nicht im Verlauf');
  // Vorschläge: erst nach Tippen ausführen
  budgetLeer = false;
  await p.fill('#kcQ', 'Morgen Müll, Freitag Friseur, 12 € Döner'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  ok((await p.textContent('.kb-work')).includes((await p.locator('#kcList [data-act=kiDo]').count())+' zu prüfen') && (await p.locator('#kcList [data-act=kiDo]').count())===8, 'Auftragsübersicht zählt alle acht offenen Vorschläge aus zwei Antworten');
  await p.click('#kbReview');
  ok(await p.evaluate(()=>document.activeElement?.dataset.act==='kiDo'), 'Prüfen fokussiert ersten offenen Auftrag');
  const act = i => p.locator('.kc-acts').last().locator('.kc-act').nth(i);
  ok(await p.locator('.kc-acts').last().locator('.kc-act').count() === 4, 'Vier Vorschläge als Karten');
  ok(!(await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Müll rausbringen'), 'Vor „Übernehmen“ wird nichts angelegt');
  await act(0).locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(1500);
  ok((await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Müll rausbringen'), 'Aufgabe landet in Planen (lifeos.v1)');
  ok(await act(0).locator('.kc-st.ok').count() === 1, 'Karte zeigt „Erledigt“');
  ok((await p.textContent('.kb-work')).includes('1 übernommen'), 'Auftragsübersicht zeigt übernommene Aufgabe');
  await act(1).locator('button:has-text("Nein")').click(); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Friseur'), '„Nein“ legt nichts an');
  const txVorher = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length, KEY);
  await act(2).locator('button:has-text("Prüfen")').click(); await p.waitForTimeout(500);
  ok(await p.isVisible('#sheet:not([hidden]) #txForm') && (await p.inputValue('#txForm [name=payee]')) === 'Döner' && /12/.test(await p.inputValue('#txForm [name=amount]')), 'Ausgabe öffnet vorbefülltes Eintragen-Fenster');
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).tx.length, KEY) === txVorher, 'Ausgabe wird erst beim Speichern eingetragen');
  ok((await p.textContent('.kb-work')).includes('1 geöffnet'), 'Ausgabe als geöffnet, nicht erledigt markiert');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  if (await p.isVisible('#sheet:not([hidden])')) { await p.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(300); }
  await act(3).locator('button:has-text("Öffnen")').click(); await p.waitForTimeout(500);
  ok(p.url().endsWith('#ausblick'), 'Seite öffnen: Ausblick');
  ok(!(await p.$('#kiBridge')), 'Planen-Hintergrundrahmen weg, sobald die KI-Zentrale zu ist');
  ok(fremd.length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'KI-Chat (App) ok');
  process.exit(fails ? 1 : 0);
})();
