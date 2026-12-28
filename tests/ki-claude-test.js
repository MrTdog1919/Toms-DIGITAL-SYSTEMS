// KI wie Claude/ChatGPT (Dev-Patch 99g): node tests/ki-claude-test.js http://localhost:8000/dev/ [localStorage-Key]
// Server nachgebildet (Live-Antwort als NDJSON, älterer Server als JSON). Spracherkennung und Sprachausgabe nachgebildet.
// Prüft: Live-Antwort + Formatierung, Stopp, Kopieren/Vorlesen/Neu/Bearbeiten, Verlauf bleibt nur auf dem Gerät, kein Weg mehr in den Baukasten,
// Aktivierungswort „Hey CentPilot“, Vorlesen, „Ja“ übernimmt Vorschläge (nie Löschen), keine fremden Aufrufe. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const morgen = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  s.sync = { token: 'Beispiel-Passwort-123' };
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.__srs = 0;
    class FSR { start() { this.on = true; window.__sr = this; window.__srs++; } stop() { this.on = false; if (this.onend) this.onend(); } abort() { this.on = false; if (this.onend) this.onend(); } }
    window.SpeechRecognition = window.webkitSpeechRecognition = FSR;
    window.__say = t => { const r = window.__sr; if (!r || !r.on || !r.continuous) return false; const res = [{ transcript: t }]; res.isFinal = true; r.onresult({ resultIndex: 0, results: [res] }); return true; };
    window.__spoken = [];
    try { speechSynthesis.speak = u => { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 20); }; speechSynthesis.cancel = () => { }; } catch (e) { }
  });
  const fremd = [], gesendet = []; let modus = 'stream', antwort = null;
  await ctx.route(/^https?:\/\/(?!localhost)/, async r => {
    const u = r.request().url();
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const body = JSON.parse(r.request().postData() || '{}'); gesendet.push(body);
      if (body.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      const a = antwort || { reply: '**Wichtig:** Heute zwei Dinge.\n- Einkaufen\n- Sport', actions: [] };
      if (modus === 'langsam') { await new Promise(res => setTimeout(res, 2500)); try { return await r.fulfill({ json: { ok: true, ...a, usedUsd: 0.02, limitUsd: 1.1 } }); } catch (e) { return; } }
      if (modus === 'json') return r.fulfill({ json: { ok: true, ...a, usage: { in: 1, out: 1 }, usedUsd: 0.02, limitUsd: 1.1 } });
      const teile = [a.reply.slice(0, 12), a.reply.slice(12)].filter(Boolean);
      const nd = teile.map(x => JSON.stringify({ t: 'd', x })).join('\n') + '\n' + JSON.stringify({ t: 'end', ok: true, ...a, usage: { in: 1, out: 1 }, usedUsd: 0.03, limitUsd: 1.1 }) + '\n';
      return r.fulfill({ status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'access-control-allow-origin': '*' }, body: nd });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('Dialog: ' + d.message()); d.dismiss(); });
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(800);
  const frage = async t => { await p.fill('#kcQ', t); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(700); };
  // Live-Antwort + Formatierung
  await frage('Was steht heute an?');
  const last = gesendet.filter(x => x.messages).pop();
  ok(last && last.stream === true, 'Frage wird als Live-Antwort (stream) angefragt');
  ok(await p.locator('.kc-msg.ai b:has-text("Wichtig:")').count() === 1 && await p.locator('.kc-msg.ai li').count() === 2, 'Antwort formatiert (fett, Liste)');
  ok(await p.locator('.kc-tools [data-act=kiCopy]').count() === 1 && await p.locator('.kc-tools [data-act=kiSpeak]').count() === 1 && await p.locator('.kc-tools [data-act=kiRegen]').count() === 1, 'Unter der Antwort: Kopieren, Vorlesen, Neu');
  ok(await p.locator('.kc-tools.me [data-act=kiEdit]').count() === 1, 'Letzte Frage: Bearbeiten');
  // Vorlesen
  await p.click('[data-act=kiSpeak]'); await p.waitForTimeout(200);
  ok((await p.evaluate(() => window.__spoken.join(' '))).includes('Wichtig: Heute zwei Dinge'), 'Vorlesen liest die Antwort ohne Formatzeichen');
  // Verlauf bleibt
  await p.reload(); await p.waitForTimeout(800);
  ok(await p.locator('.kc-msg.ai').count() === 1 && await p.locator('.kc-msg.me').count() === 1, 'Verlauf bleibt nach Neuladen');
  ok(await p.evaluate(k => !localStorage.getItem(k).includes('Einkaufen') && localStorage.getItem(k + '.kichat').includes('Einkaufen'), KEY), 'Verlauf nur im Geräte-Speicher, nicht in den Finanzdaten (Sync)');
  // Neu erzeugen
  const vorher = gesendet.filter(x => x.messages).length;
  await p.click('[data-act=kiRegen]'); await p.waitForTimeout(700);
  ok(gesendet.filter(x => x.messages).length === vorher + 1 && await p.locator('.kc-msg').count() === 2, 'Neu erzeugen ersetzt die Antwort');
  // Baukasten ist seit v0.44.0 nicht mehr im Menü, der Knopf dorthin auch nicht
  ok(!(await p.$('[data-act=kiSave]')) && await p.isVisible('[data-act=kiClear]'), 'KI: ohne „Im Baukasten speichern“, „Neu anfangen“ bleibt');
  // Bearbeiten
  await p.click('[data-act=kiEdit]'); await p.waitForTimeout(300);
  ok(await p.inputValue('#kcQ') === 'Was steht heute an?' && await p.locator('.kc-msg').count() === 0, 'Bearbeiten holt die Frage zurück ins Eingabefeld');
  // Stopp
  modus = 'langsam';
  await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(400);
  ok(await p.locator('.kc-stop').count() === 1 && await p.locator('.kc-dots').count() === 1, 'Während der Antwort: Stopp-Taste und Punkte');
  await p.click('.kc-stop'); await p.waitForTimeout(400);
  ok(await p.locator('.kc-stop').count() === 0 && await p.locator('.kc-err').count() === 0 && await p.inputValue('#kcQ') === 'Was steht heute an?', 'Stopp bricht ab, Frage bleibt im Feld, kein Fehler');
  await p.waitForTimeout(2300);
  // Älterer Server (normale JSON-Antwort)
  modus = 'json'; await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(700);
  ok(await p.locator('.kc-msg.ai li:has-text("Sport")').count() === 1, 'Älterer Server ohne Stream geht weiter');
  // Aktivierungswort
  modus = 'stream';
  await p.waitForSelector('#kcPrefsToggle'); if(await p.getAttribute('#kcPrefsToggle','aria-expanded')!=='true')await p.click('#kcPrefsToggle'); if(await p.getAttribute('#kcVoice','open')===null)await p.click('#kcVoice summary'); await p.check('#kwAn'); await p.waitForTimeout(300);
  ok(await p.isVisible('#kwPill.warte'), 'Aktivierungswort an: Hinweis „Hey CentPilot“ sichtbar');
  ok(await p.evaluate(k => localStorage.getItem(k + '.kiwort'), KEY) === 'an', 'Einstellung je Gerät gespeichert');
  await p.goto(url + '#heute'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.__say('Das ist nur ein Gespräch')), 'Hört im Hintergrund der App zu');
  await p.waitForTimeout(300);
  const n0 = gesendet.filter(x => x.messages).length;
  ok(n0 === gesendet.filter(x => x.messages).length && /#heute/.test(p.url()), 'Ohne Aktivierungswort passiert nichts');
  antwort = { reply: 'Ich trage dir das ein.', actions: [{ art: 'aufgabe', titel: 'Zahnarzt anrufen', datum: morgen, uhrzeit: null, wichtig: false }] };
  await p.evaluate(() => window.__say('Hey CentPilot erinnere mich morgen an Zahnarzt anrufen'));
  await p.waitForTimeout(1500);
  const sprach = gesendet.filter(x => x.messages).pop();
  ok(/#ki/.test(p.url()) && sprach.messages.at(-1).content === 'erinnere mich morgen an Zahnarzt anrufen', 'Hey CentPilot + Satz: KI öffnet und fragt');
  ok((await p.evaluate(() => window.__spoken.join(' | '))).includes('Ich trage dir das ein. Ein Vorschlag. Sag „Ja“ zum Übernehmen.'), 'Antwort wird vorgelesen, mit Hinweis auf „Ja“');
  await p.waitForTimeout(300);
  ok(await p.isVisible('#kwPill.bestaetigen'), 'Wartet auf „Ja“');
  await p.evaluate(() => window.__say('ja'));
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => (JSON.parse(localStorage.getItem('lifeos.v1') || '{"tasks":[]}').tasks || []).some(t => t.title === 'Zahnarzt anrufen')), '„Ja“ übernimmt den Vorschlag in Planen');
  // Nur Aktivierungswort, dann Frage; Löschen nie per Stimme
  antwort = { reply: 'Soll ich das löschen?', actions: [{ art: 'loeschen', ref: 'a1' }] };
  await p.evaluate(() => window.__say('Hey CentPilot')); await p.waitForTimeout(200);
  ok(await p.isVisible('#kwPill.hoert'), 'Nur „Hey CentPilot“: Ton, dann hört zu');
  await p.evaluate(() => window.__say('lösch meine Aufgabe')); await p.waitForTimeout(1500);
  ok((await p.evaluate(() => window.__spoken.at(-1))).includes('Bitte in der App bestätigen'), 'Löschen: Hinweis, in der App zu bestätigen');
  ok(await p.isVisible('#kwPill.warte'), 'Danach wieder bereit für „Hey CentPilot“');
  // Pause per Tipp
  await p.click('#kwPill'); await p.waitForTimeout(200);
  ok(await p.isVisible('#kwPill.pause') && !(await p.evaluate(() => window.__say('Hey CentPilot test'))), 'Tippen pausiert das Zuhören');
  await p.waitForSelector('#kcPrefsToggle'); if(await p.getAttribute('#kcPrefsToggle','aria-expanded')!=='true')await p.click('#kcPrefsToggle'); if(await p.getAttribute('#kcVoice','open')===null)await p.click('#kcVoice summary'); await p.uncheck('#kwAn'); await p.waitForTimeout(200);
  ok(await p.locator('#kwPill').count() === 0, 'Ausschalten entfernt den Hinweis');
  ok(!fremd.length, 'Keine fremden Aufrufe ' + fremd.join(' '));
  ok(!errs.length, 'Keine JS-Fehler/Dialoge ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `KI wie Claude: ${fails} Fehler` : 'KI wie Claude ok');
  process.exit(fails ? 1 : 0);
})();
