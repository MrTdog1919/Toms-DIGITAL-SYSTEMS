// Google-Dienste, Kern (Dev-Patch 99zn):  node tests/google-test.js
// Prüft: minimale und getrennte Bereiche, anfangs aus, Einwilligung mit Datum/Version, Anmelde-Adresse, state- und Bereichsprüfung,
// Token nur im Sitzungsspeicher und mit Ablauf, Token-Trennung je Dienst, Trennen/Widerruf, Alles vergessen, Parser, keine Geheimnisse.
const CPG = require('../billing/google.js');
const fs = require('fs');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, m }; };
let t = Date.UTC(2026, 11, 15, 12, 0, 0);
const ls = mem(), ss = mem(); let n = 0;
const G = CPG.create({ prefix: 'centpilot.dev.v1', storage: ls, session: ss, now: () => t, rnd: () => 'zufall' + (++n) });
const CID = '123456789012-abcdefghij0123456789.apps.googleusercontent.com';
const RED = 'https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/';

// Bereiche: genau drei Dienste, je ein kleiner Bereich, keine breiten
ok(CPG.IDS.join() === 'gmail,kalender,drive', 'Drei Dienste: Gmail, Kalender, Drive');
ok(CPG.DIENSTE.gmail.scope.endsWith('/gmail.metadata'), 'Gmail: nur Kopfzeilen (gmail.metadata)');
ok(CPG.DIENSTE.kalender.scope.endsWith('/calendar.events.readonly'), 'Kalender: nur Termine lesen');
ok(CPG.DIENSTE.drive.scope.endsWith('/drive.file'), 'Drive: nur eigene Dateien (drive.file)');
const breit = /(\/gmail\.modify|\/gmail\.readonly|mail\.google\.com|\/auth\/drive$|\/drive\.readonly|\/auth\/calendar$|\/calendar\.readonly$)/;
ok(!CPG.IDS.some(id => breit.test(CPG.DIENSTE[id].scope)), 'Kein breiter Bereich (modify, readonly, ganzes Drive, ganzer Kalender)');
ok(new Set(CPG.IDS.map(id => CPG.DIENSTE[id].scope)).size === 3, 'Jeder Dienst hat einen eigenen Bereich');

// Anfangs aus
ok(CPG.IDS.every(id => !G.eingeschaltet(id) && !G.status(id).verbunden && !G.token(id)), 'Alle Dienste anfangs aus');
ok(G.clientId() === '', 'Keine Client-ID voreingestellt');
let err = ''; try { G.anmeldeUrl('gmail', RED); } catch (e) { err = e.message; }
ok(/zustimmen/.test(err), 'Anmelden ohne Zustimmung geht nicht');

// Client-ID
ok(!G.setClientId('geheim-123').ok && G.clientId() === '', 'Ungültige Client-ID abgelehnt');
ok(!CPG.clientIdOk('GOCSPX-abcdef') , 'Ein Client-Secret wird nicht als Client-ID akzeptiert');
ok(G.setClientId('  ' + CID + ' ').ok && G.clientId() === CID, 'Client-ID gespeichert (getrimmt)');

// Einwilligung
ok(!G.einschalten('gmail', 'ja').ok && !G.eingeschaltet('gmail'), 'Nur echtes true zählt als Zustimmung');
ok(G.einschalten('gmail', true).ok && G.eingeschaltet('gmail'), 'Gmail eingeschaltet');
ok(G.einwilligung('gmail').zeit === '2026-12-15T12:00:00.000Z' && G.einwilligung('gmail').v === 1, 'Zeitpunkt und Textversion gemerkt');
ok(!G.eingeschaltet('kalender') && !G.eingeschaltet('drive'), 'Andere Dienste bleiben aus (getrennt)');
ok(!G.einschalten('youtube', true).ok, 'Unbekannter Dienst abgelehnt');

// Anmelde-Adresse
const u = new URL(G.anmeldeUrl('gmail', RED));
const q = u.searchParams;
ok(u.origin + u.pathname === CPG.AUTH_URL, 'Anmeldung bei accounts.google.com');
ok(q.get('response_type') === 'token' && !q.has('client_secret') && !q.has('access_type'), 'Browser-Ablauf: kein Secret, kein Refresh-Token (kein access_type=offline)');
ok(q.get('scope') === CPG.DIENSTE.gmail.scope, 'Nur der Bereich dieses Dienstes angefragt');
ok(q.get('include_granted_scopes') === 'false', 'Keine Bündelung mit anderen Freigaben');
ok(q.get('client_id') === CID && q.get('redirect_uri') === RED, 'Client-ID und Weiterleitungs-Adresse gesetzt');
const state = q.get('state'); ok(/^gmail\.zufall\d+$/.test(state), 'state mit Zufallsteil');
err = ''; try { G.anmeldeUrl('gmail', 'http://evil.example/'); } catch (e) { err = e.message; } ok(/https/.test(err), 'Weiterleitung ohne https abgelehnt');

// Antwort prüfen
ok(G.antwort('#mehr/google') === null, 'Normale Adresse ist keine Google-Antwort');
const frag = (o) => '#' + new URLSearchParams(o).toString();
let r = G.antwort(frag({ access_token: 'ya29.fremd', state: 'gmail.falsch', scope: CPG.DIENSTE.gmail.scope, expires_in: 3599 }));
ok(r && !r.ok && !G.token('gmail'), 'Fremder state abgelehnt (kein Token gespeichert)');
G.anmeldeUrl('gmail', RED); const st2 = 'gmail.zufall' + n;
r = G.antwort(frag({ access_token: 'ya29.zuviel', state: st2, scope: CPG.DIENSTE.gmail.scope + ' https://www.googleapis.com/auth/drive', expires_in: 3599 }));
ok(r && !r.ok && r.token === 'ya29.zuviel' && !G.token('gmail'), 'Mehr Bereiche als angefragt: abgelehnt, Token zum Widerruf zurückgegeben');
G.anmeldeUrl('gmail', RED);
r = G.antwort(frag({ error: 'access_denied', state: 'gmail.zufall' + n }));
ok(r && !r.ok && /abgelehnt/.test(r.grund), 'Abbruch bei Google wird verständlich gemeldet');
G.anmeldeUrl('gmail', RED);
r = G.antwort(frag({ access_token: 'ya29.gmail', state: 'gmail.zufall' + n, scope: CPG.DIENSTE.gmail.scope, expires_in: 3599, token_type: 'Bearer' }));
ok(r && r.ok && r.dienst === 'gmail' && G.token('gmail') === 'ya29.gmail', 'Passende Antwort: Gmail verbunden');
ok(!Object.keys(ls.m).some(k => /tok/.test(k)) && !Object.values(ls.m).some(v => v.includes('ya29')), 'Token nie im dauerhaften Speicher');
ok(Object.keys(ss.m).some(k => k === 'centpilot.dev.v1.google.tok.gmail'), 'Token nur im Sitzungsspeicher');
ok(G.antwort(frag({ access_token: 'ya29.nochmal', state: 'gmail.zufall' + n, scope: CPG.DIENSTE.gmail.scope })).ok === false, 'state gilt nur einmal');

// Token-Trennung je Dienst
ok(CPG.apiErlaubt('gmail', 'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX'), 'Gmail-Adresse erlaubt');
ok(!CPG.apiErlaubt('gmail', 'https://www.googleapis.com/drive/v3/files'), 'Gmail-Token nicht für Drive');
ok(!CPG.apiErlaubt('kalender', 'https://gmail.googleapis.com/gmail/v1/users/me/messages'), 'Kalender-Token nicht für Gmail');
ok(!CPG.apiErlaubt('drive', 'https://www.googleapis.com/calendar/v3/calendars/primary/events'), 'Drive-Token nicht für Kalender');
ok(!CPG.apiErlaubt('kalender', 'https://www.googleapis.com/calendar/v3/../drive/v3/files'), 'Pfad-Tricks (..) abgelehnt');
ok(!CPG.apiErlaubt('drive', 'https://www.googleapis.com/drive/v3/filesX'), 'Nur genau der Drive-Dateipfad');
ok(!CPG.apiErlaubt('gmail', 'https://gmail.googleapis.com.evil.example/gmail/v1/users/me/'), 'Fremder Host abgelehnt');
const a = G.anfrage('gmail', 'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX');
ok(a.headers.Authorization === 'Bearer ya29.gmail' && a.credentials === 'omit' && a.referrerPolicy === 'no-referrer', 'Anfrage mit Bearer, ohne Cookies und Referrer');
err = ''; try { G.anfrage('gmail', 'https://www.googleapis.com/drive/v3/files'); } catch (e) { err = e.message; } ok(/gehört nicht/.test(err), 'anfrage() wirft bei fremder Adresse');
err = ''; try { G.anfrage('kalender', 'https://www.googleapis.com/calendar/v3/calendars/primary/events'); } catch (e) { err = e.message; } ok(/Nicht verbunden/.test(err), 'Kalender ohne eigene Anmeldung: kein Zugriff');

// Ablauf
t += 3600 * 1000; ok(!G.token('gmail') && !G.status('gmail').verbunden && G.eingeschaltet('gmail'), 'Nach 1 Stunde abgelaufen, Zustimmung bleibt');

// Trennen
G.anmeldeUrl('gmail', RED); G.antwort(frag({ access_token: 'ya29.neu', state: 'gmail.zufall' + n, scope: CPG.DIENSTE.gmail.scope, expires_in: 3599 }));
const aus = G.ausschalten('gmail');
ok(aus.ok && aus.token === 'ya29.neu' && !G.token('gmail') && !G.eingeschaltet('gmail'), 'Trennen: Token weg, Zustimmung widerrufen, Token für Widerruf zurück');
ok(G.einwilligung('gmail').ja === false, 'Widerruf mit Zeitpunkt gemerkt');
const w = G.widerrufAnfrage('ya29.neu'); ok(w.url === 'https://oauth2.googleapis.com/revoke' && w.init.method === 'POST' && w.init.body === 'token=ya29.neu', 'Widerruf bei Google (POST revoke)');

// Alles vergessen
G.einschalten('drive', true); G.anmeldeUrl('drive', RED); G.antwort(frag({ access_token: 'ya29.drive', state: 'drive.zufall' + n, scope: CPG.DIENSTE.drive.scope, expires_in: 3599 }));
ok(G.token('drive') === 'ya29.drive', 'Drive verbunden');
const toks = G.allesVergessen();
ok(toks.includes('ya29.drive') && G.clientId() === '' && CPG.IDS.every(id => !G.eingeschaltet(id) && !G.token(id)), 'Alles vergessen: Client-ID, Zustimmungen und Token weg');
ok(!Object.keys(ls.m).length && !Object.keys(ss.m).length, 'Speicher danach leer');

// Parser
const z = CPG.gmailZeile({ id: 'm1', labelIds: ['INBOX', 'UNREAD'], payload: { headers: [{ name: 'From', value: '"Beispiel-Shop" <info@shop.example>' }, { name: 'Subject', value: 'Ihre Bestellung' }, { name: 'Date', value: 'Tue, 15 Dec 2026 10:00:00 +0100' }] } });
ok(z.von === 'Beispiel-Shop' && z.betreff === 'Ihre Bestellung' && z.ungelesen, 'Gmail: Absender ohne Adresse, Betreff, ungelesen');
ok(CPG.gmailZeile({}).betreff === '(ohne Betreff)', 'Gmail: leere Nachricht ohne Fehler');
const k = CPG.kalenderTermine({ items: [{ summary: 'Zahnarzt', start: { dateTime: '2026-12-16T10:00:00+01:00' }, end: { dateTime: '2026-12-16T10:30:00+01:00' } }, { summary: 'Urlaub', start: { date: '2026-12-20' }, end: { date: '2026-12-21' } }, { status: 'cancelled', summary: 'weg' }] });
ok(k.length === 2 && k[0].titel === 'Zahnarzt' && !k[0].ganztag && k[1].ganztag, 'Kalender: Termine, ganztägig, abgesagte weg');
const mp = CPG.driveMultipart('CentPilot-Backup-2026-12-15.json', '{"tx":[]}', 'grenze1');
ok(mp.typ === 'multipart/related; boundary=grenze1' && mp.body.includes('"centpilot":"backup"') && mp.body.endsWith('--grenze1--'), 'Drive: multipart mit App-Kennung');

// Keine Geheimnisse im Kern
const src = fs.readFileSync(__dirname + '/../billing/google.js', 'utf8');
ok(!/GOCSPX-|client_secret\s*[:=]|ya29\.|AIza[0-9A-Za-z_-]{20}|refresh_token/.test(src), 'Kern enthält kein Secret, keinen Schlüssel, kein Token');
ok(!/anthropic|ki-chat/i.test(src), 'Kern spricht nicht mit der KI');

console.log(fails ? `\n${fails} FEHLER` : '\nAlle Google-Kern-Prüfungen ok');
process.exit(fails ? 1 : 0);
