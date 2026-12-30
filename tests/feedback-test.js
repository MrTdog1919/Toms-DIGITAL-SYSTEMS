// Feedback-Kern (anonym, freiwillig, Dev, standardmäßig AUS). Aufruf: node tests/feedback-test.js
const CPF = require('../billing/feedback.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  ok(CPF.CONFIG.url === '' && CPF.CONFIG.key === '' && CPF.enabled() === false, 'Standard: aus, kein Server eingetragen');
  const aus = CPF.create({ fetch: async () => { throw new Error('darf nicht aufgerufen werden'); } });
  const r0 = await aus.senden('idee', 'Das ist eine gute Idee.', { version: '1', stand: 'dev' });
  ok(!r0.ok && /nicht eingeschaltet/.test(r0.error), 'Ohne Server: freundliche Meldung, kein Netzaufruf');

  // Bereinigen
  const b = CPF.bereinigen('Schreib mir an max.mustermann@web.de oder 0170 1234567. IBAN DE89 3704 0044 0532 0130 00 bitte nicht.');
  ok(!/@/.test(b) && !/1234567/.test(b) && !/3704/.test(b), 'E-Mail, Telefon und IBAN werden unkenntlich gemacht');
  ok(/\[E-Mail entfernt\]/.test(b) && /\[Nummer entfernt\]/.test(b) && /\[IBAN entfernt\]/.test(b), 'Platzhalter sichtbar');
  ok(CPF.bereinigen('Der Tagesbudget-Wert 12,50 € und 3 Tage passt.') === 'Der Tagesbudget-Wert 12,50 € und 3 Tage passt.', 'Normale Zahlen bleiben');
  ok(CPF.bereinigen('x'.repeat(5000)).length === CPF.MAX, 'Text auf ' + CPF.MAX + ' Zeichen gekürzt');

  // Prüfen
  ok(CPF.pruefen('quatsch', 'langer Text hier') && CPF.pruefen('idee', 'ab') && !CPF.pruefen('lob', 'Gefällt mir sehr.'), 'Art und Mindestlänge');

  // Paket: nur vier Felder
  const pk = CPF.paket('fehler', 'Knopf tut nichts', { version: '0.26.0', stand: 'dev', email: 'a@b.de', iban: 'DE00', state: { x: 1 } });
  ok(JSON.stringify(Object.keys(pk).sort()) === JSON.stringify(['art', 'stand', 'text', 'version']), 'Nur art, text, version, stand verlassen das Gerät');
  ok(CPF.paket('idee', 'Text hier ok', { stand: 'boese' }).stand === 'dev', 'Unbekannter Stand wird zu dev');

  // Senden mit nachgebildetem Server
  globalThis.CPF_CONFIG = { url: 'https://x.supabase.co/', key: 'pk_test' };
  const calls = []; let status = 200; let t = 1_000_000;
  const net = async (u, init) => { calls.push({ u, init }); return { ok: status < 400, status, json: async () => ({}) }; };
  const F = CPF.create({ fetch: net, now: () => t });
  ok(F.enabled(), 'Mit Server-Eintrag: an');
  let r = await F.senden('idee', 'Mehr Ruhe auf der Startseite bitte. Mail: a@b.de', { version: '0.26.0', stand: 'dev' });
  ok(r.ok && calls.length === 1 && calls[0].u === 'https://x.supabase.co/functions/v1/feedback', 'Senden klappt, richtige Adresse');
  const body = JSON.parse(calls[0].init.body);
  ok(!/a@b\.de/.test(calls[0].init.body) && Object.keys(body).length === 4, 'Gesendeter Text ohne E-Mail, nur 4 Felder');
  ok(calls[0].init.credentials === 'omit' && calls[0].init.referrerPolicy === 'no-referrer' && !calls[0].init.headers.cookie, 'Keine Cookies, kein Referrer');
  r = await F.senden('idee', 'Gleich nochmal senden', {});
  ok(!r.ok && /Moment/.test(r.error) && calls.length === 1, 'Doppeltippen wird abgefangen (30 s Abstand)');
  t += 31000; status = 429;
  r = await F.senden('idee', 'Noch eine Rückmeldung', {});
  ok(!r.ok && /morgen/.test(r.error), 'Tageslimit: verständliche Meldung');
  status = 500; t += 31000;
  r = await F.senden('idee', 'Noch eine Rückmeldung', {});
  ok(!r.ok && !/500|server/i.test(r.error.replace('Server', '')) && /später/.test(r.error), 'Serverfehler: ohne technische Details');
  const F2 = CPF.create({ fetch: async () => { throw new TypeError('Failed'); }, now: () => 1e9 });
  r = await F2.senden('lob', 'Läuft prima bei mir', {});
  ok(!r.ok && /Keine Verbindung/.test(r.error), 'Offline: verständlicher Fehler');
  delete globalThis.CPF_CONFIG;
  ok(/Idee/.test(CPF.kopierText('idee', 'Mehr Ruhe bitte', { version: '1', stand: 'beta' })), 'Kopier-Text für Testpersonen (Senden aus)');
  // ---------- Oberfläche (optional) ----------
  const url = process.argv[2];
  if (url) {
    const { chromium, devices } = require('playwright');
    const KEY = process.argv[3] || 'centpilot.dev.v1';
    const b = await chromium.launch();
    const seed = k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus'); };
    for (const an of [false, true]) {
      const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => { });
      const fremd = [], gesendet = [];
      if (an) await ctx.addInitScript(() => { window.CPF_CONFIG = { url: 'https://x.supabase.co', key: 'pk_test' }; });
      await ctx.route(/^https?:\/\/(?!localhost)/, r => {
        const u = r.request().url();
        if (an && u.startsWith('https://x.supabase.co/functions/v1/feedback')) { gesendet.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }); }
        fremd.push(u); r.abort();
      });
      const p = await ctx.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, KEY); await p.reload(); await p.waitForTimeout(500);
      const vorher = await p.evaluate(k => localStorage.getItem(k), KEY);
      const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
      const txt = () => p.evaluate(() => document.querySelector('#view').innerText);
      const L = an ? '[an]' : '[aus]';
      await go('#mehr');
      ok(!(await p.$('#view a[href="#mehr/rueckmeldung"]')), L + ' Rückmeldung nicht in der Hauptübersicht');
      await go('#mehr/daten');
      await p.click('#ausMenue summary');
      ok(await p.locator('#ausMenue a[href="#mehr/rueckmeldung"]').isVisible(), L + ' Rückmeldung im Archiv weiterhin erreichbar');
      await p.click('#ausMenue a[href="#mehr/rueckmeldung"]');
      await p.waitForTimeout(300);
      ok(!!(await p.$('#fbText')), L + ' Formular da');
      await p.fill('#fbText', 'ab'); await p.click('[data-act=fbSenden]'); await p.waitForTimeout(300);
      ok((await txt()).includes('mindestens 5 Zeichen'), L + ' Zu kurz: Meldung');
      await p.click('[data-act=fbArt][data-arg=fehler]'); await p.waitForTimeout(200);
      await p.fill('#fbText', 'Der Knopf tut nichts. Mail an mich: max@web.de'); await p.click('[data-act=fbSenden]'); await p.waitForTimeout(600);
      const t = await txt();
      if (an) {
        ok(t.includes('Danke') && gesendet.length === 1, L + ' Senden: Danke + genau 1 Aufruf');
        ok(gesendet.length === 1 && !/max@web\.de/.test(gesendet[0]) && JSON.parse(gesendet[0]).art === 'fehler' && Object.keys(JSON.parse(gesendet[0])).length === 4, L + ' Gesendet: Art Fehler, ohne E-Mail, nur 4 Felder');
      } else {
        ok(gesendet.length === 0 && fremd.length === 0, L + ' Aus: nichts übertragen');
        ok(t.includes('Kopiert') || t.includes('Kopieren hat nicht geklappt'), L + ' Aus: Text kopieren (Meldung)');
        ok(t.includes('Senden ist noch nicht eingeschaltet'), L + ' Aus: ehrlicher Hinweis');
      }
      ok(await p.evaluate(k => localStorage.getItem(k), KEY) === vorher, L + ' Finanzdaten unverändert');
      ok(fremd.length === 0, L + ' keine fremden Aufrufe (' + fremd.join(', ') + ')');
      ok(errs.length === 0, L + ' keine Fehler im Browser ' + errs.join(' | '));
      await ctx.close();
    }
    await b.close();
  }
  console.log(fails ? '\n' + fails + ' FEHLER' : '\nAlle Prüfungen bestanden.');
  process.exit(fails ? 1 : 0);
})();
