// Konto-Kern + Konto-Seite (Dev, vorbereitet, standardmäßig AUS).
//   node tests/konto-test.js                              → Rechenkern mit nachgebildetem Server (ohne Netz)
//   node tests/konto-test.js http://localhost:8000/dev/   → zusätzlich Oberfläche im Browser (Server nachgebildet, kein echtes Netz)
// Prüft: ohne Server-Eintrag aus, Eingabeprüfung, Anmelden/Registrieren/Token erneuern/Abmelden,
// verständliche Fehler, gleiche Antwort bei „Passwort vergessen“, KEINE Finanzdaten in Anfragen.
const CPK = require('../billing/konto.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };

// ---------- Nachgebildeter Supabase-Server ----------
function fakeServer() {
  const users = {}; const calls = []; let n = 0;
  const tok = (u, exp) => ({ access_token: 'at' + (++n), refresh_token: 'rt' + n, expires_in: exp || 3600, user: { id: u.id, email: u.email } });
  const live = {}; // refresh_token → user
  async function fetch(url, init) {
    const body = JSON.parse(init.body || '{}'); calls.push({ url, init, body });
    const res = (status, b) => ({ ok: status < 400, status, json: async () => b });
    if (init.headers.apikey !== 'pk_test') return res(401, { message: 'Invalid API key' });
    const path = url.replace('https://x.supabase.co', '');
    if (path === '/auth/v1/signup') {
      if (users[body.email]) return res(422, { code: 'user_already_exists', msg: 'User already registered' });
      users[body.email] = { id: 'u' + Object.keys(users).length, email: body.email, pw: body.password, confirmed: false };
      return res(200, { id: users[body.email].id, email: body.email });
    }
    if (path === '/auth/v1/token?grant_type=password') {
      const u = users[body.email];
      if (!u || u.pw !== body.password) return res(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (!u.confirmed) return res(400, { error_code: 'email_not_confirmed' });
      const t = tok(u, fakeServer.exp); live[t.refresh_token] = u; return res(200, t);
    }
    if (path === '/auth/v1/token?grant_type=refresh_token') {
      const u = live[body.refresh_token]; if (!u) return res(400, { error_code: 'refresh_token_not_found' });
      delete live[body.refresh_token]; const t = tok(u); live[t.refresh_token] = u; return res(200, t);
    }
    if (path === '/auth/v1/recover') return res(200, {});
    if (path === '/auth/v1/logout') return res(204, null);
    if (path === '/functions/v1/license/me') {
      if (!/^Bearer at\d+$/.test(init.headers.authorization || '')) return res(401, { ok: false, error: 'Bitte anmelden' });
      return res(200, { ok: true, status: 'FREE', product: 'cp_free', until: null, plus: false, token: 'lizenz.token.x' });
    }
    if (path === '/functions/v1/license/delete') {
      if (!/^Bearer at\d+$/.test(init.headers.authorization || '')) return res(401, { ok: false, error: 'Bitte anmelden' });
      if (body.bestaetigung !== 'LÖSCHEN') return res(400, { ok: false });
      if (fakeServer.abo) return res(409, { ok: false, error: 'Bitte zuerst das Abo kündigen. Danach kannst du das Konto löschen.' });
      const e = Object.keys(users)[0]; if (e) delete users[e];
      return res(200, { ok: true });
    }
    return res(404, {});
  }
  return { fetch, users, calls };
}
const memStore = () => { const m = {}; return { m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = String(v); }, del: k => { delete m[k]; } }; };

(async () => {
  // Standard: aus
  ok(CPK.CONFIG.url === '' && CPK.CONFIG.key === '', 'Standard: kein Server eingetragen');
  ok(CPK.enabled() === false, 'Standard: Konten aus');
  const aus = CPK.create({ store: memStore(), fetch: async () => { throw new Error('darf nicht aufgerufen werden'); } });
  const r0 = await aus.login('a@b.de', 'x'.repeat(12));
  ok(!r0.ok && /nicht eingeschaltet/.test(r0.error), 'Ohne Server: freundliche Meldung, kein Netzaufruf');

  // Eingabeprüfung
  ok(CPK.mailOk('tom@beispiel.de') && !CPK.mailOk('tom@beispiel') && !CPK.mailOk('kein mail'), 'E-Mail-Prüfung');
  ok(CPK.pwProblem('kurz') && CPK.pwProblem('aaaaaaaaaaaa') && !CPK.pwProblem('gutes-passwort-1'), 'Passwort-Prüfung (min. 10, nicht nur ein Zeichen)');

  // Mit nachgebildetem Server
  globalThis.CPK_CONFIG = { url: 'https://x.supabase.co/', key: 'pk_test' };
  const srv = fakeServer(); const st = memStore(); let t = 1_000_000;
  const K = CPK.create({ prefix: 'test.v1', store: st, fetch: srv.fetch, now: () => t });
  ok(K.enabled(), 'Mit Server-Eintrag: an');
  let r = await K.register('Tom@Beispiel.de ', 'kurz');
  ok(!r.ok && srv.calls.length === 0, 'Zu kurzes Passwort wird vor dem Senden abgelehnt');
  r = await K.register('Tom@Beispiel.de ', 'gutes-passwort-1');
  ok(r.ok && !r.angemeldet && /bestätige/.test(r.info), 'Registrieren: Hinweis auf Bestätigungs-Mail');
  ok(srv.users['tom@beispiel.de'], 'E-Mail wird klein und ohne Leerzeichen gesendet');
  r = await K.register('tom@beispiel.de', 'gutes-passwort-1');
  ok(!r.ok && /schon ein Konto/.test(r.error), 'Doppelt registrieren: verständlicher Fehler');
  r = await K.login('tom@beispiel.de', 'gutes-passwort-1');
  ok(!r.ok && /bestätige/.test(r.error), 'Unbestätigt anmelden: verständlicher Fehler');
  srv.users['tom@beispiel.de'].confirmed = true;
  r = await K.login('tom@beispiel.de', 'falsch-falsch-1');
  ok(!r.ok && r.error === 'E-Mail oder Passwort stimmt nicht.', 'Falsches Passwort: verständlicher Fehler');
  r = await K.login('tom@beispiel.de', 'gutes-passwort-1');
  ok(r.ok && K.current().email === 'tom@beispiel.de', 'Anmelden klappt, Sitzung gespeichert');
  ok(!/passwort/i.test(st.m['test.v1.konto']), 'Passwort wird nicht gespeichert');
  r = await K.lizenz();
  ok(r.ok && r.status === 'FREE' && st.m['test.v1.lizenz'] === 'lizenz.token.x', 'Lizenz holen: Token lokal abgelegt');
  const vor = (await K.token());
  t += 3600 * 1000; // Token abgelaufen
  const nach = await K.token();
  ok(vor && nach && vor !== nach && K.current().email === 'tom@beispiel.de', 'Abgelaufener Token wird erneuert');
  r = await K.passwortVergessen('niemand@beispiel.de');
  ok(r.ok && /Wenn es ein Konto gibt/.test(r.info), 'Passwort vergessen: immer gleiche Antwort');
  r = await K.logout();
  ok(r.ok && !K.current() && !('test.v1.lizenz' in st.m), 'Abmelden löscht Sitzung + Lizenz-Token auf dem Gerät');
  ok(await K.token() === null, 'Nach Abmelden kein Token');
  // Konto löschen (DSGVO)
  await K.login('tom@beispiel.de', 'gutes-passwort-1'); await K.lizenz();
  const vorCalls = srv.calls.length;
  r = await K.loeschen('nein');
  ok(!r.ok && /LÖSCHEN/.test(r.error) && srv.calls.length === vorCalls && K.current(), 'Löschen ohne Bestätigung: kein Netzaufruf, Konto bleibt');
  fakeServer.abo = true;
  r = await K.loeschen('löschen');
  ok(!r.ok && /Abo kündigen/.test(r.error) && K.current(), 'Löschen bei laufendem Abo: abgelehnt, bleibt angemeldet');
  fakeServer.abo = false;
  r = await K.loeschen(' löschen ');
  ok(r.ok && !K.current() && !('test.v1.lizenz' in st.m) && !srv.users['tom@beispiel.de'], 'Löschen: Server-Konto weg, Sitzung + Lizenz-Token auf dem Gerät weg');
  ok(!('test.v1.konto' in st.m), 'Nach Löschen nichts mehr gespeichert');
  srv.users['tom@beispiel.de'] = { id: 'u0', email: 'tom@beispiel.de', pw: 'gutes-passwort-1', confirmed: true };
  // Abgelaufene Erneuerung → abgemeldet
  await K.login('tom@beispiel.de', 'gutes-passwort-1');
  st.m['test.v1.konto'] = JSON.stringify({ ...JSON.parse(st.m['test.v1.konto']), refresh_token: 'weg', expires_at: 0 });
  ok(await K.token() === null && !K.current(), 'Ungültige Erneuerung: sauber abgemeldet');
  // Datenschutz: keine Finanzdaten in Anfragen
  const erlaubt = new Set(['email', 'password', 'refresh_token', 'bestaetigung']);
  ok(srv.calls.every(c => Object.keys(c.body).every(k => erlaubt.has(k))), 'Anfragen enthalten nur E-Mail/Passwort/Token, keine Finanzdaten');
  // Netzfehler
  const K2 = CPK.create({ store: memStore(), fetch: async () => { throw new TypeError('Failed to fetch'); } });
  r = await K2.login('a@b.de', 'gutes-passwort-1');
  ok(!r.ok && /Keine Verbindung/.test(r.error), 'Offline: verständlicher Fehler');
  delete globalThis.CPK_CONFIG;

  // ---------- Oberfläche (optional) ----------
  const url = process.argv[2];
  if (url) {
    const { chromium, devices } = require('playwright');
    const KEY = process.argv[3] || 'centpilot.dev.v1';
    const b = await chromium.launch();
    const seed = k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id); localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus'); };
    for (const an of [false, true]) {
      const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
      const fremd = []; const srv2 = fakeServer(); srv2.users['tom@beispiel.de'] = { id: 'u9', email: 'tom@beispiel.de', pw: 'gutes-passwort-1', confirmed: true };
      if (an) await ctx.addInitScript(() => { window.CPK_CONFIG = { url: 'https://x.supabase.co', key: 'pk_test' }; });
      await ctx.route(/^https?:\/\/(?!localhost)/, async r => {
        const u = r.request().url();
        if (an && u.startsWith('https://x.supabase.co')) { const req = r.request(); const res = await srv2.fetch(u, { method: req.method(), headers: req.headers(), body: req.postData() }); return r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(await res.json()) }); }
        fremd.push(u); r.abort();
      });
      const p = await ctx.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, KEY); await p.reload(); await p.waitForTimeout(500);
      const vorher = await p.evaluate(k => localStorage.getItem(k), KEY);
      const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
      const txt = () => p.evaluate(() => document.querySelector('#view').innerText);
      await go('#mehr');
      ok((await txt()).includes('Konto'), `[${an ? 'an' : 'aus'}] Mehr zeigt „Konto“`);
      await go('#mehr/konto');
      if (!an) {
        ok((await txt()).includes('noch ausgeschaltet') && !(await p.$('#kMail')), '[aus] Konto-Seite: ausgeschaltet, kein Formular');
      } else {
        ok(!!(await p.$('#kMail')) && !!(await p.$('#kPw')), '[an] Formular mit E-Mail + Passwort');
        await p.fill('#kMail', 'tom@beispiel.de'); await p.fill('#kPw', 'falsch-falsch-1');
        await p.click('[data-act=kontoLogin]'); await p.waitForTimeout(500);
        ok((await txt()).includes('E-Mail oder Passwort stimmt nicht.'), '[an] Falsches Passwort: Meldung');
        await p.fill('#kMail', 'tom@beispiel.de'); await p.fill('#kPw', 'gutes-passwort-1');
        await p.click('[data-act=kontoLogin]'); await p.waitForTimeout(700);
        let t2 = await txt();
        ok(t2.includes('Angemeldet als') && t2.includes('tom@beispiel.de'), '[an] Anmelden: zeigt Konto');
        ok(srv2.calls.some(c => c.url.endsWith('/functions/v1/license/me')), '[an] Lizenz wird nach Anmelden geholt');
        await p.click('[data-act=kontoLogout]'); await p.waitForTimeout(500);
        ok(!!(await p.$('#kMail')) && (await txt()).includes('Abgemeldet'), '[an] Abmelden: Formular wieder da');
        // Konto löschen (Oberfläche)
        await p.fill('#kMail', 'tom@beispiel.de'); await p.fill('#kPw', 'gutes-passwort-1');
        await p.click('[data-act=kontoLogin]'); await p.waitForTimeout(700);
        const vorDel = srv2.calls.length;
        await p.click('details:has([data-act=kontoDel]) summary'); await p.fill('#kDel', 'nein');
        await p.click('[data-act=kontoDel]'); await p.waitForTimeout(400);
        ok(!!(await p.$('.note.warn')) && srv2.calls.length === vorDel, '[an] Löschen ohne Bestätigung: Meldung, kein Serveraufruf');
        await p.click('details:has([data-act=kontoDel]) summary'); await p.fill('#kDel', 'LÖSCHEN');
        await p.click('[data-act=kontoDel]'); await p.waitForTimeout(600);
        ok(!!(await p.$('#kMail')) && (await txt()).includes('Konto wurde gelöscht') && !srv2.users['tom@beispiel.de'], '[an] Konto gelöscht: Formular wieder da, Server-Konto weg');
        const erlaubt2 = new Set(['email', 'password', 'refresh_token', 'bestaetigung']);
        ok(srv2.calls.every(c => Object.keys(c.body).every(k => erlaubt2.has(k))), '[an] Keine Finanzdaten an den Server');
      }
      ok(await p.evaluate(k => localStorage.getItem(k), KEY) === vorher, `[${an ? 'an' : 'aus'}] Finanzdaten unverändert`);
      ok(fremd.length === 0, `[${an ? 'an' : 'aus'}] keine fremden Aufrufe (${fremd.join(', ')})`);
      ok(errs.length === 0, `[${an ? 'an' : 'aus'}] keine Fehler im Browser ${errs.join(' | ')}`);
      await ctx.close();
    }
    await b.close();
  }
  console.log(fails ? `\n${fails} Fehler` : '\nKonto-Test ok');
  process.exit(fails ? 1 : 0);
})();
