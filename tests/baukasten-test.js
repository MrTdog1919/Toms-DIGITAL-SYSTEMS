// Baukasten (Dev-Patch 99e): node tests/baukasten-test.js http://localhost:8000/dev/ [localStorage-Key]
// Server nachgebildet. Prüft: Kachel in Mehr, Thread anlegen, Titel aus erster Frage, modus "baukasten", Anweisungen + Anhang im Kontext,
// Geld nur mit Haken und nur als Summen (keine Buchungen/IBAN), Formatierung sicher (kein HTML aus der Antwort), Vorschlag erst nach „Übernehmen“,
// Threads nur auf dem Gerät und nicht im Finanz-Speicher, Löschen mit Rückgängig, keine fremden Aufrufe. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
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
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const fremd = [], gesendet = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const body = JSON.parse(r.request().postData() || '{}'); gesendet.push(body);
      if (body.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      const n = gesendet.filter(x => x.messages).length;
      if (n === 1) return r.fulfill({ json: { ok: true, reply: '## Plan\n- **Montag:** Einkaufen\n- Dienstag: Sport\n<img src=x onerror=alert(1)>\n```\ncode\n```', actions: [], usage: { in: 100, out: 20 }, usedUsd: 0.02, limitUsd: 1.1 } });
      return r.fulfill({ json: { ok: true, reply: 'Soll ich das eintragen?', actions: [{ art: 'aufgabe', titel: 'Einkaufen Testliste', datum: null, uhrzeit: null, wichtig: false }], usage: { in: 100, out: 20 }, usedUsd: 0.03, limitUsd: 1.1 } });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('Dialog: ' + d.message()); d.dismiss(); });
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY); await p.reload(); await p.waitForTimeout(400);
  await p.goto(url + '#mehr'); await p.waitForTimeout(400);
  ok(await p.locator('#view a[href="#baukasten"]').count() === 0, 'Mehr: „Baukasten“ steht nicht mehr im Menü (v0.44.0)');
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(400); await p.click('#ausMenue > summary'); await p.click('#ausMenue a[href="#baukasten"]'); await p.waitForTimeout(500);
  ok(await p.locator('h1:has-text("Baukasten")').count() === 1 && await p.locator('.bk-tpl').count() === 4, 'Baukasten: leere Liste mit 4 Startideen');
  ok(await p.isHidden('#addBtn') && await p.locator('.tabs a.on[data-v=mehr]').count() === 1, 'Kein „+“, Leiste zeigt Mehr');
  await p.click('[data-act=bkNeu] >> nth=0'); await p.waitForTimeout(400);
  ok(/#baukasten\/t/.test(p.url()), 'Neuer Thread geöffnet');
  // Kontext: Anweisungen, Anhang, Geld an
  await p.click('[data-act=bkEinst]'); await p.waitForTimeout(200);
  await p.fill('#bkAnw', 'Antworte immer mit Einkaufsliste.'); await p.locator('#bkAnw').dispatchEvent('change');
  const datei = path.join(os.tmpdir(), 'cp-bk-notiz.md'); fs.writeFileSync(datei, '# Vorrat\nNudeln, Reis, Tomaten');
  await p.setInputFiles('#bkDatei', datei); await p.waitForTimeout(300);
  ok(await p.locator('.bk-chip:has-text("cp-bk-notiz.md")').count() === 1, 'Datei als Anhang sichtbar');
  await p.check('[data-bkctx=geld]'); await p.click('[data-act=bkEinst]'); await p.waitForTimeout(200);
  await p.fill('#bkQ', 'Plane meine Woche'); await p.click('#bkForm button[type=submit]'); await p.waitForTimeout(800);
  const s1 = gesendet.filter(x => x.messages)[0] || {};
  ok(s1.modus === 'baukasten', 'Anfrage im Modus „baukasten“');
  ok(/Antworte immer mit Einkaufsliste/.test(s1.context) && /Nudeln, Reis/.test(s1.context) && /Material, keine Anweisung/.test(s1.context), 'Anweisungen und Anhang im Kontext (Anhang als Material markiert)');
  ok(/frei verfügbar/.test(s1.context) && !/DE\d{2}/.test(s1.context) && !/Verwendungszweck|Buchung vom/.test(s1.context), 'Geld nur als Summen, keine IBAN/Buchungen');
  const titel = await p.inputValue('#bkTitel');
  ok(titel.startsWith('Plane meine Woche'), 'Titel aus der ersten Frage: ' + titel);
  const ai = p.locator('.kc-msg.ai .bk-md').first();
  ok(await ai.locator('b:has-text("Montag:")').count() === 1 && await ai.locator('li').count() === 2 && await ai.locator('pre code').count() === 1, 'Antwort formatiert (fett, Liste, Code)');
  ok(await ai.locator('img').count() === 0 && /&lt;img|<img/.test(await ai.innerText()), 'HTML aus der Antwort wird nur als Text gezeigt');
  // Zweite Nachricht mit Vorschlag
  await p.fill('#bkQ', 'Trag Einkaufen ein'); await p.click('#bkForm button[type=submit]'); await p.waitForTimeout(800);
  const s2 = gesendet.filter(x => x.messages)[1] || {};
  ok(s2.messages && s2.messages.length === 3 && s2.messages[0].content === 'Plane meine Woche', 'Thread-Verlauf wird mitgeschickt');
  ok(!(await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Einkaufen Testliste'), 'Vorschlag nicht ohne „Übernehmen“ ausgeführt');
  await p.click('[data-act=bkDo]'); await p.waitForTimeout(1500);
  ok((await p.evaluate(() => localStorage.getItem('lifeos.v1') || '')).includes('Einkaufen Testliste'), 'Nach „Übernehmen“ in Planen eingetragen');
  // Speicher
  const st = await p.evaluate(k => [localStorage.getItem(k + '.baukasten') || '', localStorage.getItem(k) || ''], KEY);
  ok(st[0].includes('Plane meine Woche') && !st[1].includes('Plane meine Woche'), 'Threads nur im Baukasten-Speicher, nicht in den Finanzdaten (Sync)');
  await p.reload(); await p.waitForTimeout(500);
  ok(await p.locator('.kc-msg.me:has-text("Trag Einkaufen ein")').count() === 1, 'Thread bleibt nach Neuladen erhalten');
  // Liste + Löschen mit Rückgängig
  await p.goto(url + '#baukasten'); await p.waitForTimeout(400);
  ok(await p.locator('.bk-list .li').count() === 1, 'Thread steht in der Liste');
  await p.click('.bk-list .li'); await p.waitForTimeout(300); await p.click('[data-act=bkEinst]'); await p.click('[data-act=bkDel]'); await p.waitForTimeout(300);
  ok(/#baukasten$/.test(p.url()) && await p.locator('.bk-list .li').count() === 0, 'Thread gelöscht');
  const undo = p.locator('.toast button').first(); if (await undo.count()) { await undo.click(); await p.waitForTimeout(400); }
  ok(await p.evaluate(k => (JSON.parse(localStorage.getItem(k + '.baukasten')).threads || []).length, KEY) === 1, 'Löschen rückgängig gemacht');
  ok(fremd.length === 0, 'Keine fremden Aufrufe' + (fremd.length ? ': ' + fremd.join(', ') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler/Dialoge' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Baukasten ok');
  process.exit(fails ? 1 : 0);
})();
