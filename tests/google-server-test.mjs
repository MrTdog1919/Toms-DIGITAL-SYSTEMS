// Google-Konto auf dem Server: node --experimental-strip-types tests/google-server-test.mjs   (kein Netz, keine echten Zugangsdaten)
// Führt die beiden Supabase-Funktionen gcal und gmail wirklich aus. Google und die Datenbank sind nachgebildet (fiktive Daten).
// Prüft: eine Anmeldung für Kalender + Postfach, einzelne Häkchen, Ablauf nach 7 Tagen, Trennen, mehrere Kalender, Fehlerseiten, keine Tokens in Antworten.
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'dienst-geheimnis', GOOGLE_CLIENT_ID: '123456789012-beispiel.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'geheim-beispiel', MP_AUTH: 'richtig' };
const fn = {}; let ziel = '';
globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { fn[ziel] = h; } };
ziel = 'gcal'; await import('../sync/gcal/index.ts');
ziel = 'gmail'; await import('../sync/gmail/index.ts');
const L = await import('../sync/gcal/logic.mjs');

// --- Nachbau ---
const T = { cp2_gcal: null, cp2_gmail: null };
const G = { scope: '', refresh: '1//beispiel-A', frist: 604799, tot: false, gmailAus: false, widerrufen: [], tausch: [], kalAnfragen: [], liste: null, anmeldung: 'https://accounts.google.com/v3/signin/identifier?x=1' };
const J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)), m = init.method || 'GET';
  const tab = (u.pathname.match(/^\/rest\/v1\/(\w+)$/) || [])[1];
  if (tab) {
    const z = u.searchParams.get('connected_at'), trifft = T[tab] && (!z || 'eq.' + T[tab].connected_at === z);
    if (m === 'GET') return J(T[tab] ? [T[tab]] : []);
    if (m === 'POST') { T[tab] = JSON.parse(init.body); return J([T[tab]], 201); }
    if (m === 'PATCH') { if (trifft) Object.assign(T[tab], JSON.parse(init.body)); return J([]); }
    if (m === 'DELETE') { T[tab] = null; return J([]); }
  }
  if (u.pathname === '/functions/v1/gcal') return fn.gcal(new Request(u, init));
  if (u.hostname === 'accounts.google.com') return new Response(null, { status: 302, headers: { location: /gmail$/.test(u.searchParams.get('redirect_uri')) ? 'https://accounts.google.com/signin/oauth/error?authError=ChVyZWRpcmVjdF91cmlfbWlzbWF0Y2ggkAMyAggB' : G.anmeldung } });
  if (u.href === 'https://oauth2.googleapis.com/token') {
    const b = Object.fromEntries(new URLSearchParams(String(init.body))); G.tausch.push(b);
    if (b.grant_type === 'authorization_code') return b.code === 'gut' ? J({ access_token: 'at-1', refresh_token: G.refresh, refresh_token_expires_in: G.frist, scope: G.scope }) : J({ error: 'invalid_grant' }, 400);
    return G.tot ? J({ error: 'invalid_grant' }, 400) : J({ access_token: 'at-2', scope: G.scope });
  }
  if (u.href === 'https://oauth2.googleapis.com/revoke') { G.widerrufen.push(new URLSearchParams(String(init.body)).get('token')); return J({}); }
  if (u.hostname === 'gmail.googleapis.com') return G.gmailAus ? J({ error: { code: 403, status: 'PERMISSION_DENIED', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'SERVICE_DISABLED' }] } }, 403) : J({ id: 'INBOX', messagesTotal: 3, messagesUnread: 1, messages: [], resultSizeEstimate: 0 });
  if (u.pathname === '/calendar/v3/users/me/calendarList') return G.liste ? J({ items: G.liste }) : J({ error: {} }, 403);
  const kal = (u.pathname.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events$/) || [])[1];
  if (kal) {
    G.kalAnfragen.push(decodeURIComponent(kal));
    const e = (id, summary, h, uid) => ({ id, summary, iCalUID: uid, start: { dateTime: `2026-12-24T${h}:00+01:00` }, end: { dateTime: `2026-12-24T${h}:30+01:00` } });
    if (kal === 'primary') return J({ items: [e('p1', 'Friseur (Beispiel)', '15:00', 'u1')] });
    if (decodeURIComponent(kal).startsWith('kaputt')) return J({}, 500);
    return J({ items: [e('f1', 'Friseur (Beispiel)', '15:00', 'u1'), e('f2', 'Essen bei Oma', '12:00', 'u2')] });
  }
  throw new Error('Unerwarteter Aufruf ' + u.href);
};
const post = async (f, body, auth = 'richtig') => { const r = await fn[f](new Request(`https://x.supabase.co/functions/v1/${f}`, { method: 'POST', headers: { 'x-mp-auth': auth, 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, d: await r.json() }; };
const rueck = async q => { const r = await fn.gcal(new Request('https://x.supabase.co/functions/v1/gcal?' + q)); return { status: r.status, u: new URL(r.headers.get('location') || 'https://leer/') }; };
const KAL = 'https://www.googleapis.com/auth/calendar.events', LISTE = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', POST = 'https://www.googleapis.com/auth/gmail.modify';
const verbinden = async (umfang, scope) => { G.scope = scope; const s = await post('gcal', { op: 'start', umfang }); const st = new URL(s.d.url).searchParams.get('state'); return rueck('code=gut&state=' + encodeURIComponent(st)); };

// --- Anmelde-Link ---
ok((await post('gcal', { op: 'status' }, 'falsch')).status === 401 && (await post('gmail', { op: 'start' }, 'falsch')).status === 401, 'Ohne Sync-Passwort: nichts');
const s1 = new URL((await post('gcal', { op: 'start', umfang: ['kalender', 'postfach', 'drive'] })).d.url).searchParams;
ok(s1.get('scope') === [KAL, LISTE, POST].join(' ') && s1.get('redirect_uri') === 'https://x.supabase.co/functions/v1/gcal', 'Eine Anmeldung für Kalender + Postfach, eine Weiterleitungsadresse, Unbekanntes fällt weg');
ok(new URL((await post('gcal', { op: 'start' })).d.url).searchParams.get('scope') === [KAL, LISTE].join(' '), 'Alte App-Version ohne Auswahl: nur Kalender');
const s3 = new URL((await post('gmail', { op: 'start' })).d.url).searchParams;
ok(s3.get('scope') === POST && s3.get('redirect_uri').endsWith('/gcal') && s3.get('include_granted_scopes') === 'true', 'Postfach dazu: gleiche Adresse, Kalender bleibt erlaubt');

// --- Rückkehr ---
const r1 = await verbinden(['kalender', 'postfach'], [KAL, LISTE, POST].join(' '));
ok(r1.status === 302 && r1.u.pathname.endsWith('/google.html') && r1.u.searchParams.get('st') === 'ok' && r1.u.searchParams.get('kalender') === 'ja' && r1.u.searchParams.get('postfach') === 'ja', 'Beides erlaubt: weiter zur Rückkehr-Seite der App');
ok(!r1.u.href.includes('beispiel-A') && !r1.u.href.includes('at-1') && !r1.u.href.includes('gut'), 'Adresse der Rückkehr-Seite enthält kein Token und keinen Code');
ok(T.cp2_gcal.token_enc.startsWith('g1.') && T.cp2_gmail.token_enc.startsWith('m1.') && !JSON.stringify(T).includes('beispiel-A'), 'Token zweimal verschlüsselt abgelegt, nie im Klartext');
const stat = (await post('gcal', { op: 'status' })).d, tage = (Date.parse(stat.bis) - Date.now()) / 864e5;
ok(stat.connected && stat.konto.kalender.verbunden && stat.konto.postfach.verbunden && tage > 6.9 && tage < 7.1 && stat.projekt === '123456789012', 'Status: beides verbunden, Ablauf in 7 Tagen');
ok(!/token|g1\.|m1\./.test(JSON.stringify(stat)), 'Status verrät kein Token');
ok((await post('gmail', { op: 'overview' })).d.ok === true, 'Postfach kann das gemeinsame Token lesen');

const r2 = await verbinden(['kalender', 'postfach'], KAL); T.cp2_gmail = null;
ok(r2.u.searchParams.get('kalender') === 'ja' && r2.u.searchParams.get('postfach') === 'fehlt', 'Häkchen beim Postfach vergessen: Seite sagt es');
const vorher = T.cp2_gcal; G.widerrufen = [];
const r3 = await verbinden(['kalender', 'postfach'], 'openid');
ok(r3.u.searchParams.get('st') === 'ohne' && T.cp2_gcal === vorher && !G.widerrufen.length, 'Kein Häkchen gesetzt: nichts gespeichert, bestehende Verbindung bleibt');
ok((await rueck('error=access_denied')).u.searchParams.get('st') === 'abgebrochen', 'Bei Google abgebrochen');
ok((await rueck('code=gut&state=falsch')).u.searchParams.get('st') === 'abgelaufen' && (await rueck('code=gut&state=' + encodeURIComponent(await L.makeState(ENV.SUPABASE_SERVICE_ROLE_KEY, Date.now() - 11 * 60000)))).u.searchParams.get('st') === 'abgelaufen', 'Fremder oder alter Anmelde-Link abgelehnt');
ok((await rueck('code=schlecht&state=' + encodeURIComponent(await L.makeState(ENV.SUPABASE_SERVICE_ROLE_KEY)))).u.searchParams.get('st') === 'fehler' && (await rueck('')).u.searchParams.get('st') === 'unmoeglich', 'Tausch fehlgeschlagen / Seite direkt aufgerufen');
G.gmailAus = true; const r4 = await verbinden(['postfach'], [KAL, POST].join(' ')); const ov = await post('gmail', { op: 'overview' }); G.gmailAus = false;
ok(r4.u.searchParams.get('postfach') === 'api' && r4.u.searchParams.get('projekt') === '123456789012' && ov.status === 424 && ov.d.hilfe === 'gmail-api' && ov.d.projekt === '123456789012', 'Gmail-Schnittstelle aus: Hinweis mit Projekt statt „Fehler 403“');
G.frist = undefined; await verbinden(['kalender', 'postfach'], [KAL, POST].join(' ')); ok((await post('gcal', { op: 'status' })).d.bis === null, 'Dauerhafte Freigabe: kein Ablauf'); G.frist = 604799;

// --- Termine ---
G.scope = [KAL, LISTE, POST].join(' '); await verbinden(['kalender', 'postfach'], G.scope);
G.liste = [{ id: 'ich@example.org', primary: true, selected: true, accessRole: 'owner', summary: 'ich@example.org' }, { id: 'familie@group.calendar.google.com', summary: 'Familie', selected: true, accessRole: 'reader' }, { id: 'kaputt@group.calendar.google.com', summary: 'Verein', selected: true, accessRole: 'reader' }, { id: 'aus@group.calendar.google.com', summary: 'Aus', accessRole: 'owner' }, { id: 'de.german#holiday@group.v.calendar.google.com', summary: 'Feiertage', selected: true, accessRole: 'reader' }];
G.kalAnfragen = []; const ev = (await post('gcal', { op: 'events', from: '2026-12-24', to: '2026-12-25' })).d;
ok(G.kalAnfragen.join() === 'primary,familie@group.calendar.google.com,kaputt@group.calendar.google.com', 'Gelesen: Hauptkalender + eingeblendete, ohne Feiertage und ausgeblendete');
ok(ev.ok && ev.events.length === 2 && ev.events[0].title === 'Essen bei Oma' && ev.events[0].kalender === 'Familie' && ev.events[1].id === 'p1' && !ev.events[1].kalender, 'Zusammengelegt, nach Zeit, dieselbe Einladung nur einmal, ein defekter Kalender stört nicht');
ok(!JSON.stringify(ev).includes('@'), 'Keine Kalender-Adressen an die App');
G.scope = KAL; G.kalAnfragen = []; await post('gcal', { op: 'events', from: '2026-12-24', to: '2026-12-25' }); ok(G.kalAnfragen.join() === 'primary', 'Alte Freigabe ohne Kalenderliste: nur Hauptkalender, kein Fehler');

// --- Ablauf und Trennen ---
G.tot = true; const e1 = await post('gcal', { op: 'events', from: '2026-12-24', to: '2026-12-25' }), sa = (await post('gcal', { op: 'status' })).d; G.tot = false;
ok(e1.status === 409 && /abgelaufen/.test(e1.d.error) && !sa.connected && sa.konto.kalender.abgelaufen && sa.konto.postfach.abgelaufen && T.cp2_gcal.token_enc === '' && T.cp2_gmail.token_enc === '', 'Von Google beendet: beide als „abgelaufen“ gemerkt, Token gelöscht');
ok((await post('gmail', { op: 'overview' })).status === 409, 'Postfach meldet danach auch „neu verbinden“');
await verbinden(['kalender', 'postfach'], [KAL, POST].join(' ')); T.cp2_gcal.ablauf = new Date(Date.now() - 1000).toISOString();
ok((await post('gcal', { op: 'status' })).d.abgelaufen === true, 'Frist vorbei: „abgelaufen“, auch ohne Rückfrage bei Google');
await verbinden(['kalender', 'postfach'], [KAL, POST].join(' ')); G.widerrufen = [];
await post('gmail', { op: 'disconnect' }); ok(!T.cp2_gmail && T.cp2_gcal && !G.widerrufen.length, 'Nur Postfach trennen: Kalender läuft weiter');
await post('gcal', { op: 'disconnect' }); ok(!T.cp2_gcal && G.widerrufen.join() === '1//beispiel-A', 'Letzten Teil trennen: bei Google widerrufen');
await verbinden(['kalender', 'postfach'], [KAL, POST].join(' ')); G.widerrufen = [];
await post('gcal', { op: 'disconnect' }); ok(!T.cp2_gcal && T.cp2_gmail && !G.widerrufen.length, 'Nur Kalender trennen: Postfach läuft weiter');
await verbinden(['postfach'], [KAL, POST].join(' ')); ok(!T.cp2_gcal && T.cp2_gmail, 'Postfach erneuern: getrennter Kalender bleibt getrennt');
await verbinden(['kalender', 'postfach'], [KAL, POST].join(' ')); G.widerrufen = [];
await post('gcal', { op: 'disconnect', alles: true }); ok(!T.cp2_gcal && !T.cp2_gmail && G.widerrufen.length === 1, 'Google-Konto trennen: alles gelöscht, einmal widerrufen');

// --- Selbstprüfung ohne Anmeldung ---
const c = await (await fn.gcal(new Request('https://x.supabase.co/functions/v1/gcal?check=1'))).json();
ok(c.ok === true && c.google === 'bereit' && c.alteAdresse === 'redirect_uri_mismatch' && Object.keys(c).length === 3, 'Selbstprüfung: erkennt „bereit“ und redirect_uri_mismatch, sonst nichts');
ok(L.pruefErgebnis('') === 'unklar' && L.pruefErgebnis('https://boese.example/signin/') === 'unklar', 'Selbstprüfung: fremde Antwort = unklar');
console.log(fails ? fails + ' FEHLER' : 'Google-Konto (Server) ok'); process.exit(fails ? 1 : 0);
