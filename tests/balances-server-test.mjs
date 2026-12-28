// Kontostände auf dem Server: node --experimental-strip-types tests/balances-server-test.mjs   (kein Netz, keine echten Zugangsdaten)
// Führt die Supabase-Funktion mp-balances wirklich aus. Enable Banking und die Datenbank sind nachgebildet (fiktive Konten).
// Prüft: Zwischenspeicher, Abruf-Limit der Bank (letzter Stand gilt weiter, 6 Stunden Pause), „neu“ fragt nur Konten mit neuen Umsätzen.
import { generateKeyPairSync } from 'node:crypto';
import { register } from 'node:module';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'dienst-geheimnis', MP_AUTH: 'richtig', EB_APP_ID: 'beispiel', EB_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };
const log = []; console.warn = (...a) => log.push(a.join(' '));

// --- Nachbau: Uhr, Datenbank, Bank ---
const start = Date.parse('2026-01-01T00:00:00.429Z'); let versatz = 0; Date.now = () => start + versatz;
const EchtDate = Date; globalThis.Date = class extends EchtDate { constructor(...a) { super(...(a.length ? a : [EchtDate.now()])); } };
const std = n => { versatz += n * 3600e3; };
const db = { config: {}, tx: [], session: [] }, bank = { antwort: {}, abrufe: [] };
const J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)), m = init.method || 'GET';
  if (u.hostname === 'api.enablebanking.com') {
    const uid = u.pathname.split('/')[2]; bank.abrufe.push(uid); const a = bank.antwort[uid];
    return typeof a === 'number' && a >= 400 ? J(a === 429 ? { code: 429, error: 'ASPSP_RATE_LIMIT_EXCEEDED', message: 'Allowed number of requests exceeded' } : { message: 'kaputt' }, a) : J({ balances: a === null ? [] : [{ balance_type: 'CLAV', balance_amount: { amount: '1.00', currency: 'EUR' } }, { balance_type: 'CLBD', balance_amount: { amount: String(a), currency: 'EUR' } }] });
  }
  throw new Error('Unerwarteter Aufruf ' + m + ' ' + u.href);
};
// Datenbank im Speicher statt npm:@supabase/supabase-js (Node kennt „npm:“ nicht)
globalThis.createClient = () => ({ from: tabelle => {
  const f = []; let tun = null;
  const zeilen = () => (tabelle === 'mp_config' ? Object.entries(db.config).map(([key, value]) => ({ key, value })) : tabelle === 'mp_bank_tx' ? db.tx : db.session).filter(z => f.every(x => x(z)));
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (k, v) => (f.push(z => z[k] === v), q), gt: (k, v) => (f.push(z => z[k] > v), q), in: (k, l) => (f.push(z => l.includes(z[k])), q),
    upsert: z => { tun = () => { db.config[z.key] = z.value; }; return q; }, delete: () => { tun = () => zeilen().forEach(z => { delete db.config[z.key]; }); return q; },
    then: (gut, schlecht) => Promise.resolve(tun ? (tun(), { data: null, error: null }) : { data: zeilen(), error: null }).then(gut, schlecht),
  };
  return q;
} });
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s.startsWith('npm:@supabase/') ? { url: 'data:text/javascript,export const createClient = globalThis.createClient;', shortCircuit: true } : n(s, c); }`));
await import('../sync/mp-balances/index.ts');
const frage = async (body = {}, auth = 'richtig') => { bank.abrufe = []; const r = await handler(new Request('https://x.supabase.co/functions/v1/mp-balances', { method: 'POST', headers: { 'x-mp-auth': auth }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const betrag = (r, b) => (r.accounts.find(a => a.bank === b) || {}).amount, tx = uid => db.tx.push({ id: uid + db.tx.length, account_uid: uid, created_at: new Date().toISOString() });

db.session = [{ bank: 'Kartenbank', accounts: ['k1'], account_names: ['Karte'] }, { bank: 'Musterbank', accounts: ['m1'], account_names: ['Girokonto'] }];
bank.antwort = { k1: 50, m1: 100 };
let r = await frage({}, 'falsch'); ok(r.status === 401 && !bank.abrufe.length, 'falsches Passwort: abgelehnt, keine Bank gefragt');
r = await frage(); ok(r.ok && betrag(r, 'Musterbank') === 100 && betrag(r, 'Kartenbank') === 50 && !r.errors.length && !r.hinweise.length, 'erster Abruf: gebuchter Saldo je Konto, keine Hinweise');
std(1); r = await frage(); ok(!bank.abrufe.length && r.accounts.every(a => a.cached), 'eine Stunde später: aus dem Zwischenspeicher');

// Neue Umsätze nur bei einer Bank
tx('k1'); bank.antwort.k1 = 40;
r = await frage({ force: true, neu: true }); ok(bank.abrufe.join() === 'k1' && betrag(r, 'Kartenbank') === 40 && betrag(r, 'Musterbank') === 100, '„neu“: nur die Bank mit neuen Umsätzen wird gefragt (' + bank.abrufe + ')');
r = await frage({ force: true }); ok(bank.abrufe.join() === 'm1', 'von Hand: jedes Konto, dessen Stand älter als 30 Minuten ist (' + bank.abrufe + ')');

// Abruf-Limit
std(1); tx('m1'); bank.antwort.m1 = 429; const vorher = r.accounts.find(a => a.bank === 'Musterbank').asOf;
r = await frage({ force: true, neu: true }); let m = r.accounts.find(a => a.bank === 'Musterbank');
ok(m && m.amount === 100 && m.asOf === vorher && !r.errors.length, 'Limit erreicht: letzter Stand gilt weiter, mit seinem echten Alter');
ok(JSON.stringify(r.hinweise) === '[{"bank":"Musterbank","grund":"limit","offen":true}]' && r.accounts.every(a => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(a.asOf) && new Date(a.asOf).toISOString() === a.asOf) && !/429|RATE/.test(JSON.stringify(r, (k, v) => k === 'asOf' ? undefined : v)), 'Limit erreicht: Hinweis mit Bank und Grund');
ok(log.length === 1 && /Musterbank: zu viele Abrufe \(HTTP 429\)/.test(log[0]) && !/m1|100/.test(log[0]), 'Server-Protokoll nennt den Grund, ohne Konto und Betrag: ' + log[0]);
r = await frage(); ok(!bank.abrufe.length && r.hinweise.length === 1, 'zweites Gerät gleich danach: bekommt denselben Hinweis');
std(1); r = await frage({ force: true }); ok(!bank.abrufe.includes('m1') && r.hinweise.length === 1, 'eine Stunde später von Hand: die Bank wird in Ruhe gelassen');
std(5.1); bank.antwort.m1 = 90; r = await frage(); ok(bank.abrufe.includes('m1') && betrag(r, 'Musterbank') === 90 && !r.hinweise.length && !('balpause:m1' in db.config), 'nach 6 Stunden: neuer Stand, Pause aufgehoben');

// Andere Fehler
std(7); bank.antwort.m1 = 503; r = await frage(); ok(betrag(r, 'Musterbank') === 90 && r.hinweise[0].grund === 'fehler' && r.hinweise[0].offen === false && !r.errors.length, 'Bank gestört: letzter Stand gilt weiter, Hinweis „fehler“');
r = await frage(); ok(!bank.abrufe.includes('m1'), 'gleich danach: kein zweiter Versuch');
std(.6); bank.antwort.m1 = 95; r = await frage(); ok(betrag(r, 'Musterbank') === 95 && !r.hinweise.length, 'nach 30 Minuten: neuer Versuch klappt');

// Noch nie ein Stand
db.session.push({ bank: 'Neubank', accounts: ['n1'], account_names: ['Konto'] }); bank.antwort.n1 = 429;
r = await frage(); ok(r.errors.length === 1 && /^Neubank: .*429/.test(r.errors[0]) && !r.accounts.some(a => a.bank === 'Neubank'), 'noch nie ein Stand: bleibt ein Fehler, kein erfundener Betrag');
r = await frage(); ok(!bank.abrufe.includes('n1') && /^Neubank: .*429/.test(r.errors[0]), 'auch dann Pause, Grund bleibt lesbar');
db.config['bal:m1'] = 'kaputt'; r = await frage(); ok(betrag(r, 'Musterbank') === 95, 'kaputter Zwischenspeicher: neu geholt');
db.session = [{ bank: 'Altbank', accounts: ['a1'], valid_until: new Date(Date.now() - 1000).toISOString() }];
r = await frage(); ok(r.errors[0] === 'Altbank: Freigabe abgelaufen' && !bank.abrufe.length, 'Freigabe abgelaufen: Fehler, keine Bank gefragt');
console.log(fails ? fails + ' Fehler' : 'alles gut'); process.exit(fails ? 1 : 0);
