// Verschlüsselung Stufe 2: Die App schreibt den Gerätesync nur noch verschlüsselt.
// Aufruf: node tests/verschluesselung-test.js <url> [Speicher-Schlüssel]
// Der Server wird im Test gespielt (nichts geht ins Internet). Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok     ' : 'FEHLER ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  const server = { bank: null, row: null, puts: [], seen: [], mode: 'v2', auth: '', token: '', acks: [] }; // gespielter Supabase-Server (mp_state); mode v2 = MP_AUTH gesetzt, legacy = nur MP_TOKEN
  const mock = async ctx => {
    await ctx.route('**/*supabase.co/**', async r => {
      const route = r.request().url().split('/').pop();
      const body = JSON.parse(r.request().postData() || '{}');
      const json = (d, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
      const h = r.request().headers();
      server.seen.push({ route, auth: h['x-mp-auth'] || '', token: h['x-mp-token'] || '' });
      // Zugang wie die Edge Function: MP_AUTH (x-mp-auth) und/oder MP_TOKEN (x-mp-token)
      const okAuth = server.mode === 'open' || (server.mode === 'v2' && h['x-mp-auth'] === server.auth) || (server.token && h['x-mp-token'] === server.token);
      if (!okAuth) return json({ ok: false, error: 'Sync-Passwort falsch oder nicht gesetzt.', ...(server.mode === 'v2' ? { auth: 'v2' } : {}) }, 401);
      if (route === 'state-put') {
        server.puts.push(body);
        const v = server.row ? server.row.version : 0;
        if (!body.force && Number(body.base || 0) !== v) return json({ ok: false, conflict: true, version: v, data: server.row && server.row.data }, 409);
        server.row = { data: body.data, version: v + 1 };
        return json({ ok: true, version: v + 1 });
      }
      if (route === 'state-get') {
        const v = server.row ? server.row.version : 0;
        if (!server.row || v <= Number(body.since || 0)) return json({ ok: true, version: v, data: null });
        return json({ ok: true, version: v, data: server.row.data });
      }
      if (route === 'status') return json({ ok: true, banks: [] });
      if (route === 'tx') return json({ ok: true, tx: server.bank || [] });
      if (route === 'tx-ack') { server.acks.push({ upto: body.upto, puts: server.puts.length }); return json({ ok: true }); }
      return json({ ok: false, error: 'Unbekannte Route' }, 404);
    });
  };
  const device = async (state) => {
    const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
    await mock(ctx);
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(([k, s]) => { localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus'); }, [KEY, state]);
    await p.reload(); await p.waitForTimeout(600);
    return { p, ctx, errs };
  };

  // Gerät A: Beispieldaten + Sync-Passwort, schreibt in den gespielten Server
  const base = await (async () => { const ctx = await b.newContext(); const p = await ctx.newPage(); await p.goto(url); const s = await p.evaluate(() => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.settings.viewChosen = true; s.settings.testDate = ''; return s; }); await ctx.close(); return s; })();
  const pass = 'Test-Sync-Passwort-123';
  server.auth = await (async () => { const ctx = await b.newContext(); const p = await ctx.newPage(); await p.goto(url); const c = await p.evaluate(x => MP.authCode(x), pass); await ctx.close(); return c; })();
  server.bank = [{ id: 'x1', created_at: '2026-12-01T10:00:00Z', booking_date: '2026-12-01', amount: -1.5, payee: 'Testbank', note: '' }];
  const A = await device({ ...base, sync: { token: pass }, cloudVer: 0, cloudDirty: true });
  // Die App gleicht beim Start selbst ab (pollCloud → pushNow); warten, bis der Server etwas bekommen hat
  for (let i = 0; i < 60 && !server.puts.length; i++) await A.p.waitForTimeout(500);
  await A.p.waitForTimeout(500);
  const put = server.puts[server.puts.length - 1];
  ok(!!put, 'Gerät A schreibt in den Server (state-put)');
  ok(put && put.data && put.data.enc === 'cp1' && put.data.ct && put.data.iv && put.data.s, 'Gesendet wird nur {enc:"cp1", s, iv, ct}');
  const raw = JSON.stringify(put || {});
  const payees = base.tx.map(t => t.payee).filter(x => x && x.length >= 4).slice(0, 10);
  ok(payees.length && payees.every(x => !raw.includes(x)), `Kein Klartext im Server (${payees.length} Empfänger geprüft, z. B. „${payees[0]}“)`);
  ok(!raw.includes('"tx"') && !raw.includes('recurring'), 'Keine Feldnamen der Daten im Server');
  const stA = await st(A.p);
  ok(stA.cloudVer >= 1 && !stA.cloudErr, 'Gerät A: abgeglichen, kein Fehler');
  for (let i = 0; i < 30 && !server.acks.length; i++) await A.p.waitForTimeout(500);
  ok(server.acks.length >= 1 && server.acks[0].upto === '2026-12-01T10:00:00Z' && server.acks[0].puts >= 1, 'Stufe 3a: Umsätze werden erst nach dem verschlüsselten Speichern beim Server bestätigt (tx-ack)');
  server.bank = null;
  await A.ctx.close();

  // Gerät B: gleiches Passwort, neu eingerichtet → liest den verschlüsselten Stand
  const B = await device({ ...MP_empty(base), sync: { token: pass }, cloudVer: 0 });
  await B.p.waitForTimeout(2500);
  const nB = (await st(B.p)).tx.length;
  ok(nB >= base.tx.length, `Gerät B entschlüsselt mit gleichem Passwort (${nB}/${base.tx.length} Buchungen)`);
  await B.ctx.close();
  const vBeforeC = server.row.version; server.puts.length = 0;

  // Gerät C: Daten mit anderem Passwort verschlüsselt (Server lässt es zu, z. B. altes Setup) → klare Meldung, nichts überschrieben
  server.mode = 'open';
  const C = await device({ ...MP_empty(base), sync: { token: 'falsch' }, cloudVer: 0 });
  await C.p.waitForTimeout(2500);
  const stC = await st(C.p); const errC = stC.cloudErr;
  ok(/entschlüsseln/i.test(errC || ''), 'Falsches Passwort: Meldung „lassen sich nicht entschlüsseln“');
  ok(stC.tx.length === 0 && server.row.version === vBeforeC && server.puts.length === 0, 'Falsches Passwort: nichts übernommen, nichts zum Server geschickt');
  await C.ctx.close();

  server.mode = 'v2';

  // Altstand: Server hat noch unverschlüsselte Daten (vor Stufe 2) → wird gelesen und beim nächsten Schreiben verschlüsselt
  server.row = { data: base, version: 7 }; server.puts.length = 0;
  const D = await device({ ...MP_empty(base), sync: { token: pass }, cloudVer: 0 });
  await D.p.waitForTimeout(2500);
  ok((await st(D.p)).tx.length === base.tx.length, 'Alter unverschlüsselter Stand wird weiter gelesen');
  // Eine Änderung auf Gerät D (Ruhig-Modus an) → App schreibt verschlüsselt
  await D.p.goto(url + '#heute'); await D.p.waitForTimeout(400);
  const calm = await D.p.$('[data-act=calmOn]'); if (calm) await calm.click();
  for (let i = 0; i < 40 && !server.puts.length; i++) await D.p.waitForTimeout(500);
  ok(server.puts.length && server.row.data.enc === 'cp1' && server.row.version >= 8, 'Nächstes Schreiben macht daraus einen verschlüsselten Stand');

  // Stufe 2b: Das Passwort selbst geht nie zum Server, nur der Anmelde-Code
  ok(server.seen.length > 5 && server.seen.every(x => x.auth && !x.token), `Stufe 2b: ${server.seen.length} Anfragen nur mit Anmelde-Code, nie mit Passwort`);
  ok(!JSON.stringify(server.seen).includes(pass), 'Stufe 2b: Passwort taucht in keiner Anfrage auf');

  // Altes Setup (Server kennt MP_AUTH noch nicht): App fällt einmal auf das alte Verfahren zurück und funktioniert
  server.mode = 'legacy'; server.token = pass; server.seen.length = 0; server.row = null;
  const E = await device({ ...base, sync: { token: pass }, cloudVer: 0, cloudDirty: true });
  for (let i = 0; i < 60 && !server.row; i++) await E.p.waitForTimeout(500);
  ok(!!server.row && server.row.data.enc === 'cp1', 'Altes Setup: Abgleich klappt weiter (Rückfall auf x-mp-token), Daten verschlüsselt');
  ok(server.seen.some(x => x.token === pass) && server.seen.filter(x => x.auth).length >= 1 && server.seen.filter(x => x.auth).length <= 2, 'Altes Setup: höchstens ein Fehlversuch mit Code, dann altes Verfahren');
  await E.ctx.close();

  // Umgestellter Server + falsches Passwort: kein Rückfall, Passwort wird nicht gesendet
  server.mode = 'v2'; server.token = ''; server.seen.length = 0;
  const F = await device({ ...MP_empty(base), sync: { token: 'falsches-passwort-xyz' }, cloudVer: 0 });
  await F.p.waitForTimeout(2500);
  ok(server.seen.length >= 1 && server.seen.every(x => !x.token), 'Falsches Passwort am umgestellten Server: es wird kein Passwort gesendet');
  await F.p.goto(url + '#mehr/bank'); await F.p.waitForTimeout(1500);
  ok(/falsch/i.test(await F.p.innerText('#syncInfo').catch(() => '') || ''), 'Falsches Passwort am umgestellten Server: Meldung „Sync-Passwort falsch“');
  await F.ctx.close();

  const errs = [...A.errs, ...B.errs, ...C.errs, ...D.errs];
  await D.ctx.close();
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} FEHLER` : '\nVerschlüsselung Stufe 2 ok');
  process.exit(fails ? 1 : 0);
})();

async function st(p) { return p.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), KEY); }
// Leerer, eingerichteter Stand (ohne Buchungen), damit Gerät B/C/D wirklich vom Server lesen
function MP_empty(base) { return { ...base, tx: [], recurring: [], incomes: [], debts: [], goals: [], welcome: false, demo: false }; }
