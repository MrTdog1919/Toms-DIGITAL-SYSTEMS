// Google-Konto auf dem Server: node --experimental-strip-types tests/google-server-test.mjs   (kein Netz, keine echten Zugangsdaten)
// Führt die beiden Supabase-Funktionen gcal und gmail wirklich aus. Google und die Datenbank sind nachgebildet (fiktive Daten).
// Prüft: eine Anmeldung für Kalender + Postfach (+ Tasks, Drive), einzelne Häkchen, Ablauf nach 7 Tagen, Trennen, mehrere Kalender, Fehlerseiten, keine Tokens in Antworten.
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
  if (u.hostname === 'gmail.googleapis.com' && G.mailScan) {
    const scan=G.mailScan;scan.calls.push({method:m,path:u.pathname,params:Object.fromEntries(u.searchParams)});
    if(m!=='GET')throw Error('Scan must not write');
    if(u.pathname.endsWith('/messages'))return u.searchParams.has('pageToken')?J({messages:[]}):J({messages:scan.ids.map(id=>({id})),nextPageToken:'test-page'});
    const id=u.pathname.split('/').pop(), row=scan.rows[id];if(!row)throw Error('Unexpected message');
    return u.searchParams.get('format')==='full'?J({snippet:row.exampleSnippet}):J(row.data);
  }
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
  if (u.hostname === 'tasks.googleapis.com') return tasksNach(u, m, init);
  if (u.hostname === 'www.googleapis.com' && /^\/(upload\/)?drive\/v3\/files/.test(u.pathname)) return driveNach(u, m, init);
  throw new Error('Unerwarteter Aufruf ' + u.href);
};
// Google Tasks (fiktiv): Listen und Aufgaben im Speicher
const TK = { aus: false, listen: [{ id: 'L0', title: 'Meine Aufgaben' }], auf: { L0: [] }, n: 0, anfragen: [] };
function tasksNach(u, m, init) {
  TK.anfragen.push(m + ' ' + u.pathname);
  if (TK.aus) return J({ error: { code: 403, details: [{ reason: 'SERVICE_DISABLED' }] } }, 403);
  if (u.pathname === '/tasks/v1/users/@me/lists') {
    if (m === 'POST') { const l = { id: 'L' + (++TK.n), title: JSON.parse(init.body).title }; TK.listen.push(l); TK.auf[l.id] = []; return J(l); }
    return J({ items: TK.listen });
  }
  const [, li, ti] = u.pathname.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?$/) || [];
  const L = TK.auf[decodeURIComponent(li)]; if (!L) return J({ error: {} }, 404);
  if (m === 'GET') return J({ items: L });
  if (m === 'POST') { const t = { id: 'T' + (++TK.n), status: 'needsAction', ...JSON.parse(init.body) }; L.push(t); return J(t); }
  if (m === 'PATCH') { const t = L.find(x => x.id === decodeURIComponent(ti)); Object.assign(t, JSON.parse(init.body)); return J(t); }
  return J({}, 400);
}
// Google Drive (fiktiv): nur eigene Dateien
const DR = { aus: false, dateien: [], n: 0, hoch: [] };
function driveNach(u, m, init) {
  if (DR.aus) return J({ error: { code: 403, errors: [{ reason: 'accessNotConfigured' }] } }, 403);
  if (u.pathname === '/upload/drive/v3/files') {
    const b = String(init.body), meta = JSON.parse(b.split('\r\n\r\n')[1].split('\r\n')[0]), inhalt = b.split('\r\n\r\n')[2].replace(/\r\n--[^]*$/, '');
    const f = { id: 'D' + String(++DR.n).padStart(12, '0'), ...meta, inhalt, size: String(inhalt.length), createdTime: '2026-12-24T20:00:0' + DR.n + 'Z', webViewLink: 'https://docs.google.com/spreadsheets/d/x' + DR.n + '/edit', trashed: false };
    DR.dateien.push(f); DR.hoch.push({ typ: init.headers['content-type'], meta }); return J(f);
  }
  const id = decodeURIComponent((u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/) || [])[1] || '');
  if (id) { const f = DR.dateien.find(x => x.id === id); if (!f) return J({ error: {} }, 404); return u.searchParams.get('alt') === 'media' ? new Response(f.inhalt) : J(f); }
  if (m === 'POST') { const f = { id: 'D' + String(++DR.n).padStart(12, '0'), ...JSON.parse(init.body), trashed: false }; DR.dateien.push(f); return J(f); }
  const q = u.searchParams.get('q') || '', art = (q.match(/value='(\w+)'/) || [])[1];
  return J({ files: DR.dateien.filter(f => (f.appProperties || {}).cp === art && !f.trashed).sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime))) });
}
const post = async (f, body, auth = 'richtig') => { const r = await fn[f](new Request(`https://x.supabase.co/functions/v1/${f}`, { method: 'POST', headers: { 'x-mp-auth': auth, 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, d: await r.json() }; };
const rueck = async q => { const r = await fn.gcal(new Request('https://x.supabase.co/functions/v1/gcal?' + q)); return { status: r.status, u: new URL(r.headers.get('location') || 'https://leer/') }; };
const KAL = 'https://www.googleapis.com/auth/calendar.events', LISTE = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', POST = 'https://www.googleapis.com/auth/gmail.modify';
const verbinden = async (umfang, scope) => { G.scope = scope; const s = await post('gcal', { op: 'start', umfang }); const st = new URL(s.d.url).searchParams.get('state'); return rueck('code=gut&state=' + encodeURIComponent(st)); };

// --- Anmelde-Link ---
ok((await post('gcal', { op: 'status' }, 'falsch')).status === 401 && (await post('gmail', { op: 'start' }, 'falsch')).status === 401, 'Ohne Sync-Passwort: nichts');
const s1 = new URL((await post('gcal', { op: 'start', umfang: ['kalender', 'postfach', 'fotos'] })).d.url).searchParams;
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

// Mail suggestions: exercise real handler using only synthetic Google responses.
const scanUntil=Date.now()-500,scanSince=scanUntil-10000;
const makeMail=(id,subject,at,exampleSnippet)=>({data:{id,internalDate:String(at),payload:{headers:[{name:'From',value:'Example <example@treatwell.example>'},{name:'Subject',value:subject}]}},exampleSnippet});
G.mailScan={calls:[],ids:['abcd111111','abcd222222','abcd333333','abcd444444'],rows:{
  abcd111111:makeMail('abcd111111','Booking confirmed at Salon Test, on 2027-01-19',scanUntil-10,'Location: Testweg 1'),
  abcd222222:makeMail('abcd222222','Newsletter',scanUntil-10,'private-test-body'),
  abcd333333:makeMail('abcd333333','Booking confirmed',scanSince-1,'private-test-old'),
  abcd444444:makeMail('abcd444444','Booking confirmed',scanUntil+1,'private-test-newer')
}};
const scanBody={op:'suggestions',since:scanSince,until:scanUntil};
ok((await post('gmail',scanBody,'falsch')).status===401&&G.mailScan.calls.length===0,'Mail scan requires existing authorization');
ok((await post('gmail',{...scanBody,since:Date.now()-90000000})).status===400&&G.mailScan.calls.length===0,'Mail scan rejects out-of-range history before Google');
const sc1=await post('gmail',scanBody);
ok(sc1.status===200&&sc1.d.items.length===1&&sc1.d.items[0].name==='Salon Test'&&sc1.d.items[0].place==='Testweg 1'&&sc1.d.limited&&sc1.d.cursor==='test-page','Mail scan bounded, fallback extracts structured booking, pagination');
ok(!JSON.stringify(sc1.d).includes('example@')&&!JSON.stringify(sc1.d).includes('private-test')&&!JSON.stringify(sc1.d).includes('snippet'),'No raw mail text or addresses returned');
ok(G.mailScan.calls.filter(x=>x.params.format==='full').length===1&&G.mailScan.calls.find(x=>x.params.format==='full').params.fields==='snippet'&&G.mailScan.calls.every(x=>x.method==='GET'),'Reads only matching bounded candidate snippet, no writes');
const sc2=await post('gmail',{...scanBody,cursor:sc1.d.cursor});
ok(sc2.status===200&&sc2.d.items.length===0&&!sc2.d.limited&&G.mailScan.calls[0].params.q===G.mailScan.calls.at(-1).params.q,'Server stable query across pages');
G.mailScan=null;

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

// --- Google Tasks und Drive (v10) ---
const TASKS = 'https://www.googleapis.com/auth/tasks', DRIVE = 'https://www.googleapis.com/auth/drive.file';
const s4 = new URL((await post('gcal', { op: 'start', umfang: ['aufgaben', 'drive'] })).d.url).searchParams;
ok(s4.get('scope') === [TASKS, DRIVE].join(' ') && s4.get('include_granted_scopes') === 'true', 'Tasks und Drive dazu: nur diese Rechte, Bisheriges bleibt erlaubt');
await verbinden(['kalender', 'postfach'], [KAL, POST].join(' '));
ok((await post('gcal', { op: 'aufgaben_abgleich', liste: 'Einkaufen', offen: [{ t: 'Milch' }] })).status === 409, 'Tasks nicht erlaubt: 409 „nicht verbunden“, keine Anfrage an Google');
ok(!TK.anfragen.length, 'Ohne Freigabe nichts an Google Tasks');
const r5 = await verbinden(['aufgaben', 'drive'], [KAL, LISTE, POST, TASKS, DRIVE].join(' '));
ok(r5.u.searchParams.get('aufgaben') === 'ja' && r5.u.searchParams.get('drive') === 'ja' && r5.u.searchParams.get('kalender') === 'ja' && T.cp2_gmail, 'Tasks + Drive dazu: Seite sagt es, Kalender und Postfach bleiben');
const st5 = (await post('gcal', { op: 'status' })).d;
ok(st5.connected && st5.konto.aufgaben.verbunden && st5.konto.drive.verbunden && st5.konto.postfach.verbunden, 'Status: vier Teile verbunden');
// Abgleich
const a1 = (await post('gcal', { op: 'aufgaben_abgleich', liste: 'Einkaufen', offen: [{ t: 'Milch' }, { t: '2 Paprika' }, { t: 'milch ' }], erledigt: [], weg: [] })).d;
const ek = TK.listen.find(l => l.title === 'Einkaufen');
ok(a1.ok && ek && TK.auf[ek.id].map(x => x.title).join() === 'Milch,2 Paprika' && a1.gesendet === 2, 'Abgleich: Liste „Einkaufen“ angelegt, doppelte Einträge nur einmal');
TK.auf[ek.id][0].status = 'completed'; TK.auf[ek.id].push({ id: 'Tx', title: 'Butter', status: 'needsAction' });
const a2 = (await post('gcal', { op: 'aufgaben_abgleich', liste: 'einkaufen', offen: [{ t: 'Milch', g: true }, { t: '2 Paprika', g: true }], erledigt: [], weg: [] })).d;
ok(a2.erledigt.join() === 'Milch' && a2.neu.join() === 'Butter' && TK.listen.filter(l => /einkaufen/i.test(l.title)).length === 1, 'In Google abgehakt → in CentPilot abgehakt, in Google dazu → in CentPilot dazu, Liste nicht doppelt');
const a3 = (await post('gcal', { op: 'aufgaben_abgleich', liste: 'Einkaufen', offen: [{ t: 'Milch', g: false }], erledigt: ['2 Paprika'], weg: ['Butter'] })).d;
ok(TK.auf[ek.id].every(x => x.status === 'completed' || x.title === 'Milch') && TK.auf[ek.id].find(x => x.title === 'Milch').status === 'needsAction' && a3.abgehakt === 2 && TK.auf[ek.id].length === 3, 'Erledigt oder weg → in Google abgehakt, nie gelöscht; neu gekauftes wieder offen');
ok(!TK.anfragen.some(x => x.startsWith('DELETE')), 'Google Tasks: nie gelöscht');
// Fristen senden
const f1 = (await post('gcal', { op: 'aufgaben_senden', liste: 'CentPilot', items: [{ title: 'Kündigen: Handyvertrag (Beispiel)', due: '2027-02-28', notes: 'Vertrag bis 31.03.2027' }] })).d;
const f2 = (await post('gcal', { op: 'aufgaben_senden', liste: 'CentPilot', items: [{ title: 'Kündigen: Handyvertrag (Beispiel)', due: '2027-02-28' }, { title: 'Kündigen: Strom (Beispiel)', due: '2027-05-31' }] })).d;
const cp = TK.auf[TK.listen.find(l => l.title === 'CentPilot').id];
ok(f1.neu === 1 && f2.neu === 1 && f2.schon === 1 && cp.length === 2 && cp[0].due === '2027-02-28T00:00:00.000Z', 'Fristen: mit Datum, zweimal senden legt nichts doppelt an');
ok((await post('gcal', { op: 'aufgaben_senden', liste: 'CentPilot', items: [{ title: 'x', due: '28.02.2027' }] })).status === 400, 'Falsches Datum: abgelehnt');
TK.aus = true; const a4 = await post('gcal', { op: 'aufgaben_abgleich', liste: 'Einkaufen', offen: [] }); TK.aus = false;
ok(a4.status === 412 && a4.d.api === 'tasks' && a4.d.projekt === '123456789012', 'Tasks im Google-Projekt aus: Hinweis mit Projekt');
// Drive
const geheim = JSON.stringify({ enc: 1, s: 'c2FsdA', iv: 'aXY', ct: 'Y3Q' });
ok((await post('gcal', { op: 'drive_sichern', name: 'x.json', daten: JSON.stringify({ tx: [] }) })).status === 400, 'Unverschlüsselte Sicherung: abgelehnt');
const d1 = (await post('gcal', { op: 'drive_sichern', name: 'CentPilot-Sicherung-2026-12-24.json', daten: geheim })).d;
const ordner = DR.dateien.find(f => f.mimeType === 'application/vnd.google-apps.folder');
ok(d1.ok && ordner && ordner.name === 'CentPilot' && DR.hoch[0].meta.parents[0] === ordner.id && DR.hoch[0].typ.startsWith('multipart/related; boundary='), 'Sicherung: im Ordner „CentPilot“, ein Upload');
await post('gcal', { op: 'drive_sichern', name: 'zweite.json', daten: geheim });
ok(DR.dateien.filter(f => f.mimeType === 'application/vnd.google-apps.folder').length === 1, 'Ordner nur einmal angelegt');
const dl = (await post('gcal', { op: 'drive_liste' })).d;
ok(dl.dateien.length === 2 && dl.dateien[0].name === 'zweite.json' && !JSON.stringify(dl).includes('inhalt'), 'Liste: nur Sicherungen, neueste zuerst');
ok((await post('gcal', { op: 'drive_holen', id: dl.dateien[1].id })).d.daten === geheim, 'Holen: Inhalt wie gesichert');
ok((await post('gcal', { op: 'drive_holen', id: ordner.id })).status === 400 && (await post('gcal', { op: 'drive_holen', id: '../x' })).status === 400, 'Holen: nur eigene Sicherungen, keine fremden IDs');
const t1 = (await post('gcal', { op: 'drive_tabelle', name: 'CentPilot Umsätze 24.12.2026', tsv: 'Datum\tBetrag\n24.12.2026\t-12,99' })).d;
ok(t1.ok && /^https:\/\/docs\.google\.com\//.test(t1.link) && DR.hoch.at(-1).meta.mimeType === 'application/vnd.google-apps.spreadsheet', 'Tabelle: als Google Tabelle umgewandelt, Link zurück');
DR.aus = true; const d4 = await post('gcal', { op: 'drive_liste' }); DR.aus = false;
ok(d4.status === 412 && d4.d.api === 'drive', 'Drive im Google-Projekt aus: Hinweis');
TK.aus = true; const r6 = await verbinden(['aufgaben'], [KAL, TASKS].join(' ')); TK.aus = false;
ok(r6.u.searchParams.get('aufgaben') === 'api' && r6.u.searchParams.get('projekt') === '123456789012', 'Beim Verbinden: Tasks-Schnittstelle aus → Rückkehr-Seite zeigt den Link');
const r7 = await verbinden(['aufgaben'], TASKS); T.cp2_gmail = null;
const st7 = (await post('gcal', { op: 'status' })).d;
ok(r7.u.searchParams.get('aufgaben') === 'ja' && !st7.connected && st7.konto.aufgaben.verbunden && (await post('gcal', { op: 'events', from: '2026-12-24', to: '2026-12-25' })).status === 409, 'Nur Tasks ohne Kalender: Tasks geht, Kalender bleibt aus');
ok(!/token|g1\.|m1\./.test(JSON.stringify(st7)), 'Status verrät weiter kein Token');
await post('gcal', { op: 'disconnect', alles: true });

// --- Selbstprüfung ohne Anmeldung ---
const c = await (await fn.gcal(new Request('https://x.supabase.co/functions/v1/gcal?check=1'))).json();
ok(c.ok === true && c.google === 'bereit' && c.alteAdresse === 'redirect_uri_mismatch' && Object.keys(c).length === 3, 'Selbstprüfung: erkennt „bereit“ und redirect_uri_mismatch, sonst nichts');
ok(L.pruefErgebnis('') === 'unklar' && L.pruefErgebnis('https://boese.example/signin/') === 'unklar', 'Selbstprüfung: fremde Antwort = unklar');
console.log(fails ? fails + ' FEHLER' : 'Google-Konto (Server) ok'); process.exit(fails ? 1 : 0);
