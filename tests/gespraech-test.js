// Gesprächsmodus (24.12.2026): node tests/gespraech-test.js http://localhost:8000/ [localStorage-Key]
// Mikrofon, Stimme und KI sind nachgebildet. Echte Spracherkennung auf dem iPhone prüft dieser Test NICHT.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/', KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const start = async (geraet, init) => {
    const ctx = await b.newContext({ ...devices[geraet], serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      window.__rec = []; window.__sag = []; window.__abbruch = 0; window.__still = false;
      class SR {
        start() { this.on = true; window.__rec.push(this); window.__r = this; }
        zu() { if (!this.on) return; this.on = false; setTimeout(() => this.onend && this.onend(), 0); }
        stop() { window.__abbruch++; this.zu(); } abort() { window.__abbruch++; this.zu(); }
      }
      window.SpeechRecognition = window.webkitSpeechRecognition = SR;
      window.__hoer = (t, final = true) => { const r = window.__r; if (!r || !r.on || !r.onresult) return false; const res = [{ transcript: t }]; res.isFinal = final; r.onresult({ resultIndex: 0, results: [res] }); if (final) r.zu(); return true; };
      window.__fehler = e => { const r = window.__r; if (r.onerror) r.onerror({ error: e }); r.zu(); };
      const st = [{ name: 'Eddy', lang: 'de-DE', localService: true, voiceURI: 'eddy' }, { name: 'Netz', lang: 'de-DE', localService: false }, { name: 'Anna (Premium)', lang: 'de-DE', localService: true }];
      window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
      let lauf = null; speechSynthesis.getVoices = () => st;
      speechSynthesis.speak = u => { window.__sag.push(u.text); window.__stimme = u.voice && u.voice.name; if (window.__still) return; lauf = u; setTimeout(() => { if (lauf === u) { lauf = null; u.onend && u.onend(); } }, window.__dauer || 15); };
      speechSynthesis.cancel = () => { const u = lauf; lauf = null; if (u && u.onerror) u.onerror({ error: 'canceled' }); };
    });
    if (init) await ctx.addInitScript(init);
    const s = { fragen: [], antwort: { reply: 'Ok.', actions: [] }, warten: 0, status: 200 };
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await ctx.route(/^https?:\/\/(?!localhost)/, async r => {
      const q = r.request(); if (!/ki-chat$/.test(q.url())) return r.abort();
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      const d = q.postDataJSON(); if (d.check) return r.fulfill({ headers: h, json: { ok: true, ready: true, usedUsd: 0, limitUsd: 1 } });
      s.fragen.push(d); if (s.warten) await new Promise(f => setTimeout(f, s.warten));
      if (s.status !== 200) return r.fulfill({ status: s.status, headers: h, json: { ok: false, error: 'KI gerade nicht erreichbar.' } }).catch(() => { });
      const a = s.antwort, m = Math.ceil(a.reply.length / 2);
      return r.fulfill({ status: 200, headers: { ...h, 'content-type': 'application/x-ndjson; charset=utf-8' }, body: [{ t: 'd', x: a.reply.slice(0, m) }, { t: 'd', x: a.reply.slice(m) }, { t: 'end', ok: true, ...a, usedUsd: 0, limitUsd: 1 }].map(x => JSON.stringify(x)).join('\n') + '\n' }).catch(() => { });
    });
    const p = await ctx.newPage(); s.errs = []; p.on('pageerror', e => s.errs.push(e.message));
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.settings.viewChosen = true; s.sync = { ...(s.sync || {}), token: 'test-passwort' }; localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
    await p.goto(url + '#ki'); await p.reload(); await p.waitForSelector('.kc-gs:not([disabled])');
    s.p = p; s.ph = async (ph, t = 6000) => { try { await p.waitForFunction(x => (document.querySelector('#gsDlg') || { dataset: {} }).dataset.ph === x, ph, { timeout: t }); return true; } catch (e) { return false; } };
    s.hoer = t => p.evaluate(x => window.__hoer(x), t); s.sag = () => p.evaluate(() => window.__sag); s.leer = () => p.evaluate(() => { window.__sag.length = 0; }); s.ctx = ctx; return s;
  };

  let s = await start('iPhone 13'), p = s.p;
  ok(await p.isVisible('.kc-gs') && !(await p.isVisible('.kc-send')), 'Leeres Feld: Wellen-Knopf statt Senden');
  await p.fill('#kcQ', 'x');
  await p.evaluate(() => kiChatRender()); // e.g. calendar or mailbox connection check completes
  ok(await p.inputValue('#kcQ') === 'x' && await p.isVisible('.kc-send') && !(await p.isVisible('.kc-gs')), 'Mit Text: Senden statt Wellen, auch nach Hintergrund-Aktualisierung');
  await p.fill('#kcQ', '');
  await p.click('.kc-gs');
  ok(await s.ph('hoert') && (await s.sag())[0] === 'Ich höre.', 'Start: erst sprechen, dann zuhören');
  ok(await p.evaluate(() => window.__r.continuous === false && window.__stimme === 'Anna (Premium)'), 'Aufnahme endet von selbst, beste Stimme vom Gerät');
  await p.evaluate(() => window.__hoer('Was steht', false)); ok((await p.innerText('#gsText')) === 'Was steht', 'Gehörtes erscheint sofort');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  s.antwort = { reply: 'Morgen um 10 Uhr ist der **Zahnarzt**. Danach hast du frei.', actions: [] }; await s.leer();
  await s.hoer('Was steht morgen an?'); await p.waitForFunction(() => window.__sag.length >= 2); ok(await s.ph('hoert'), 'Frage → Antwort → hört wieder zu, ohne Tippen');
  ok((await s.sag()).join('|') === 'Morgen um 10 Uhr ist der Zahnarzt.|Danach hast du frei.', 'Antwort satzweise, ohne Sternchen, nichts doppelt');
  ok(/^Gesprächsmodus: /.test(s.fragen[0].context) && s.fragen[0].messages.pop().content === 'Was steht morgen an?', 'KI wird um eine kurze Antwort zum Vorlesen gebeten');
  await s.leer(); await s.hoer('Noch einmal'); await s.ph('spricht'); await s.ph('hoert'); ok(/Zahnarzt/.test((await s.sag()).join()) && s.fragen.length === 1, '„Noch einmal“ wiederholt ohne neue KI-Frage');
  ok(await p.evaluate(() => window.__abbruch) === 0, 'iPhone: keine Aufnahme wird abgeschnitten');

  // Vorschlag per Stimme
  await p.evaluate(() => { window.__sag.length = 0; }); s.antwort = { reply: 'Ich setze das auf die Liste.', actions: [{ art: 'anpassen', was: 'x' }, { art: 'geld', betrag: 12, wofuer: 'Kino', einnahme: false }] };
  await s.hoer('Mach was'); await p.waitForFunction(() => window.__sag.length >= 3); await s.ph('hoert');
  let t = (await s.sag()).join('|'); ok(/Soll ich das übernehmen\?/.test(t) && /tippe dafür/.test(t) && await p.locator('#gsVor .kc-act').count() === 2, 'Vorschläge sichtbar, Geld nur per Tippen');
  await s.leer(); await s.hoer('Nein'); await p.waitForFunction(() => window.__sag.length); await s.ph('hoert');
  ok(/nicht übernommen/.test((await s.sag()).join()) && s.fragen.length === 2 && await p.locator('#gsVor .kc-act').count() === 1, '„Nein“ verwirft, ohne die KI zu fragen');
  await s.hoer('Ja'); await p.waitForTimeout(500); ok(s.fragen.length === 3 && await p.isHidden('#sheet'), '„Ja“ trägt nie Geld ein');
  await s.ph('hoert');

  // Stille, Pause, Ende
  await s.leer(); await p.evaluate(() => window.__r.zu()); await p.waitForFunction(() => window.__sag.length); await s.ph('hoert'); ok((await s.sag()).join() === 'Ich höre noch.', 'Stille: einmal nachfragen');
  await p.evaluate(() => window.__r.zu()); ok(await s.ph('pause'), 'Wieder Stille: Pause statt Dauerlauschen');
  await p.click('#gsOrb'); ok(await s.ph('hoert'), 'Tippen: weiter');
  await p.click('#gsOrb'); ok(await s.ph('pause') && await p.evaluate(() => window.__r.onresult === null), 'Tippen beim Zuhören: Pause, Gehörtes wird verworfen');
  await p.click('#gsOrb'); await s.ph('hoert'); await s.hoer('Tschüss'); await p.waitForSelector('#gsDlg', { state: 'detached' }); ok(/Bis später/.test((await s.sag()).pop()), '„Tschüss“ beendet das Gespräch');
  ok(/Zahnarzt/.test(await p.innerText('#kcList')), 'Das Gespräch steht danach im Chat');

  // Unterbrechen
  await p.waitForTimeout(100); await p.evaluate(() => { window.__dauer = 3000; }); s.antwort = { reply: 'Das ist ein sehr langer Satz zum Unterbrechen. Und noch einer hinterher.', actions: [] };
  await p.evaluate(() => { window.__dauer = 15; }); await p.click('.kc-gs'); await s.ph('hoert'); await p.evaluate(() => { window.__dauer = 3000; window.__sag.length = 0; });
  await s.hoer('Erzähl'); await s.ph('spricht'); await p.evaluate(() => { window.__dauer = 15; }); await p.click('#gsOrb'); await p.waitForFunction(() => window.__sag.includes('Ja?')); ok(await s.ph('hoert') && !(await s.sag()).some(x => /hinterher/.test(x)), 'Tippen unterbricht die Antwort und hört zu');

  // Fehler
  s.status = 500; await s.leer(); await s.hoer('Geht das?'); await p.waitForFunction(() => window.__sag.length); ok(/nicht/.test((await s.sag()).join()) && await s.ph('hoert'), 'KI-Fehler wird gesagt, Gespräch läuft weiter'); s.status = 200;
  s.antwort = { reply: 'Getippt ist auch gut.', actions: [] }; await s.leer(); await p.evaluate(() => window.__fehler('service-not-allowed'));
  ok(await s.ph('tippen') && await p.isVisible('#gsQ') && /Tastatur/.test(await p.innerText('#gsHin')), 'Kein Mikrofon: Schreiben oder Tastatur-Mikrofon');
  ok(await p.evaluate(() => { const r = document.querySelector('#gsDlg').getBoundingClientRect(), z = document.querySelector('#gsZu').getBoundingClientRect(); return Math.abs(r.top) < 1 && z.bottom <= innerHeight; }), 'Schreiben: alles sichtbar, nichts verrutscht');
  if (process.env.SHOT2) { console.log(await p.evaluate(() => { const d = document.querySelector('#gsDlg'), r = d.getBoundingClientRect(); return JSON.stringify([r.top, r.height, innerHeight, visualViewport.offsetTop, d.scrollTop, d.scrollHeight, d.querySelector('.gs-kopf').getBoundingClientRect().top, scrollY]); })); await p.screenshot({ path: process.env.SHOT2 }); }
  await p.fill('#gsQ', 'Hallo'); await p.click('#gsForm button'); await p.waitForFunction(() => window.__sag.length); ok((await s.sag()).join() === 'Getippt ist auch gut.' && await s.ph('tippen'), 'Antwort kommt trotzdem laut');
  const klein = await p.$$eval('#gsDlg button', l => l.filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < 44; }).length); ok(!klein && await p.evaluate(() => document.querySelector('#gsDlg').scrollWidth <= innerWidth), 'Tippflächen ≥ 44 px, nichts ragt heraus');
  await p.keyboard.press('Escape'); await p.waitForSelector('#gsDlg', { state: 'detached' }); ok(/#ki$/.test(p.url()), 'Escape beendet nur das Gespräch');

  // Lagebericht und Seite öffnen laufen ohne KI
  const n = s.fragen.length; await p.click('.kc-gs'); await s.ph('hoert'); await s.leer(); await s.hoer('Lagebericht'); await p.waitForFunction(() => window.__sag.length > 1); await s.ph('hoert'); ok(s.fragen.length === n && /€|Monat|Aufgabe|heute/i.test((await s.sag()).join()), 'Lagebericht im Gespräch, ohne KI');
  await s.hoer('Öffne Umsätze'); await p.waitForFunction(() => !document.querySelector('#gsDlg') && location.hash === '#umsaetze', null, { timeout: 4000 }).then(() => ok(true, '„Öffne Umsätze“ zeigt die Seite und beendet das Gespräch'), () => ok(false, '„Öffne Umsätze“ zeigt die Seite und beendet das Gespräch'));
  ok(!s.errs.length, 'Keine Skriptfehler ' + s.errs.join(' | ')); await s.ctx.close();

  // Android/PC: Aufnahme wird sofort beendet
  s = await start('Pixel 5'); p = s.p; await p.click('.kc-gs'); await s.ph('hoert'); await p.click('#gsOrb'); await s.ph('pause'); ok(await p.evaluate(() => window.__abbruch) === 1, 'Android: Pause schaltet das Mikrofon sofort ab'); await s.ctx.close();
  // Browser ohne Spracherkennung
  s = await start('iPhone 13', () => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); }); p = s.p;
  await p.click('.kc-gs'); ok(await s.ph('tippen') && await p.isVisible('#gsQ') && await p.isHidden('#gsTipp'), 'Ohne Spracherkennung: gleich zum Schreiben'); ok(!s.errs.length, 'Keine Skriptfehler dort ' + s.errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FEHLER' : 'Alles ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
