// Dev: KI steuert Planen (abhaken, ändern, löschen), Spracheingabe, Direkt-Link für Siri/Gemini (Playwright, Server nachgebildet)
// node tests/ki-steuerung-test.js http://localhost:8000/dev/ centpilot.dev.v1
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const ki = [], T = heute();
  const antwort = (reply, actions) => ({ json: { ok: true, reply, actions, usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/\/functions\/v1\/gcal$/.test(u)) return r.fulfill({ json: { ok: true, configured: true, connected: false } });
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const d = JSON.parse(r.request().postData() || '{}'); ki.push(d);
      if (d.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      const q = ((d.messages || []).slice(-1)[0] || {}).content || '';
      if (/^Aufgabe/.test(q)) return r.fulfill(antwort('Lege ich an:', [{ art: 'aufgabe', titel: 'Müll rausbringen', datum: T, uhrzeit: '18:00', wichtig: false }]));
      if (/^Termin/.test(q)) return r.fulfill(antwort('Lege ich an:', [{ art: 'termin', titel: 'Yoga', datum: T, beginn: '19:00', ende: '20:00', google: false }]));
      if (/erledigt/.test(q)) return r.fulfill(antwort('Abhaken?', [{ art: 'erledigen', ref: 'a1' }]));
      if (/später/.test(q)) return r.fulfill(antwort('Verschieben?', [{ art: 'aendern', ref: 'p1', titel: null, datum: null, beginn: '20:00', ende: null }]));
      if (/Schulden brauche/.test(q)) return r.fulfill(antwort('Verstanden:', [{ art: 'anpassen', aenderung: 'kachel_ausblenden', ziel: 'debts' }, { art: 'anpassen', aenderung: 'dunkel', ziel: null }]));
      if (/lösch/.test(q)) return r.fulfill(antwort('Löschen?', [{ art: 'loeschen', ref: 'p1' }, { art: 'loeschen', ref: 'g7' }]));
      return r.fulfill(antwort('Antwort auf: ' + q, []));
    }
    r.abort();
  });
  // Spracheingabe nachbilden (kein echtes Mikrofon im Test)
  await ctx.addInitScript(() => {
    window.SpeechRecognition = class { start() { setTimeout(() => { this.onresult && this.onresult({ results: [[{ transcript: 'Morgen 9 Uhr Bäcker' }]] }); this.onend && this.onend(); }, 150); } stop() { this.onend && this.onend(); } };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.sync = { token: 'beispiel-sync-passwort' }; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(1200);
  const frag = async q => { await p.fill('#kcQ', q); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900); return p.locator('.kc-acts').last().locator('.kc-act').first(); };
  const planen = () => p.evaluate(() => JSON.parse(localStorage.getItem('lifeos.v1') || '{"tasks":[],"events":[]}'));

  let c = await frag('Aufgabe: heute 18 Uhr Müll'); await c.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(700);
  c = await frag('Termin: heute 19 Uhr Yoga'); await c.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(700);
  let s = await planen();
  ok(s.tasks.some(t => t.title === 'Müll rausbringen') && s.events.some(e => e.title === 'Yoga'), 'Aufgabe und Termin in Planen angelegt');

  c = await frag('Müll ist erledigt');
  ok(/\[a1\] Müll rausbringen/.test(ki[ki.length - 1].context), 'Überblick enthält Aufgaben mit Kürzel');
  ok((await c.textContent()).includes('Abhaken: Müll rausbringen'), 'Karte: Abhaken mit Titel');
  await c.locator('button:has-text("Abhaken")').click(); await p.waitForTimeout(700);
  s = await planen(); ok(s.tasks.find(t => t.title === 'Müll rausbringen').done, 'Aufgabe abgehakt');

  c = await frag('Yoga eine Stunde später');
  ok((await c.textContent()).includes('20:00'), 'Karte: neuer Beginn 20:00');
  await c.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(700);
  s = await planen(); const y = s.events.find(e => e.title === 'Yoga');
  ok(y && y.start === '20:00' && y.end === '21:00', 'Termin verschoben, Dauer bleibt');

  c = await frag('Yoga bitte löschen');
  const zweite = p.locator('.kc-acts').last().locator('.kc-act').nth(1);
  ok((await zweite.textContent()).includes('Nicht gefunden') && await zweite.locator('button').count() === 0, 'Unbekanntes Kürzel: kein Knopf, Hinweis');
  ok((await planen()).events.some(e => e.title === 'Yoga'), 'Vor „Löschen“ noch da');
  await c.locator('button:has-text("Löschen")').click(); await p.waitForTimeout(700);
  ok(!(await planen()).events.some(e => e.title === 'Yoga'), 'Termin in Planen gelöscht');

  // App lernt und passt sich an (12.12.)
  c = await frag('Schulden brauche ich nicht, und mach es dunkel');
  const kx = ki[ki.length - 1].context;
  ok(/Ausgaben diesen Monat nach Kategorie/.test(kx) && /Nutzung der App/.test(kx), 'Überblick: Ausgaben je Kategorie + Nutzung');
  ok(!/DE\d{2}|IBAN/.test(kx), 'Keine Kontonummern im Überblick');
  ok((await c.textContent()).includes('App anpassen: Kachel ausblenden') && (await c.textContent()).includes('Schulden'), 'Karte: App anpassen mit Kachelname');
  await c.locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(300);
  await p.locator('.kc-acts').last().locator('.kc-act').nth(1).locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'Dunkles Design übernommen');
  await p.evaluate(() => { location.hash = '#mehr'; }); await p.waitForTimeout(500);
  ok(!(await p.$('#view a.mkt[href="#mehr/debts"]')), 'Kachel Schulden ausgeblendet');
  // Vorschlag für nie genutzte Kacheln (Nutzung seit 30 Tagen)
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k + '.nutzung')); o.seit = MP.addDays(o.seit, -30); localStorage.setItem(k + '.nutzung', JSON.stringify(o)); }, KEY);
  await p.evaluate(() => { location.hash = '#heute'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#mehr'; }); await p.waitForTimeout(500);
  if (await p.evaluate(() => document.documentElement.dataset.kernstamm === '1')) ok(!(await p.$('.mk-tipp')), 'Mehr schlägt nichts mehr vor: Plätze sind fest (Dev-Patch 99zh)');
  else {
  ok(await p.isVisible('.mk-tipp'), 'Mehr schlägt vor, nie Genutztes auszublenden');
  await p.click('[data-act=mkNieWeg]'); await p.waitForTimeout(300);
  ok(!(await p.isVisible('.mk-tipp')), '„Behalten“ blendet den Vorschlag aus');
  }
  await p.evaluate(() => { location.hash = '#ki'; }); await p.waitForTimeout(600);
  // Spracheingabe
  ok(await p.isVisible('[data-act=kiMic]'), 'Knopf „Sprechen“ sichtbar');
  await p.click('[data-act=kiMic]'); await p.waitForTimeout(500);
  ok((await p.inputValue('#kcQ')) === 'Morgen 9 Uhr Bäcker', 'Gesprochenes steht im Eingabefeld');

  // Direkt-Link (Siri-Kurzbefehl / Gemini / Lesezeichen)
  const n = ki.filter(x => x.messages).length;
  await p.goto(url + '#ki?frage=Was%20steht%20heute%20an%3F'); await p.waitForTimeout(2200);
  const last = ki.filter(x => x.messages).slice(n).pop();
  ok(last && last.messages.slice(-1)[0].content === 'Was steht heute an?', 'Direkt-Link fragt die KI automatisch');
  ok(p.url().endsWith('#ki'), 'Frage verschwindet aus der Adresse');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'KI-Steuerung ok'); process.exit(fails ? 1 : 0);
})();
