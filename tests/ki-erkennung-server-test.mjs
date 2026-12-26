// KI-Vorschläge auf dem Server: node --experimental-strip-types tests/ki-erkennung-server-test.mjs   (kein Netz, kein Schlüssel, keine Kosten)
// Führt die Supabase-Funktion ki-erkennung wirklich aus. Die KI ist nachgebildet, die Empfänger sind erfunden.
// Prüft: „Vorschläge holen“ fragt nach der Kategorie (v0.45.0), die Vertragsprüfung bleibt unverändert, ohne Passwort geht nichts.
import { register } from 'node:module';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const ENV = { MP_AUTH: 'richtig', ANTHROPIC_API_KEY: 'beispiel' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };

// Nachbau: SDK und Schema-Bibliothek (Node kennt „npm:“ nicht). Das Schema merkt sich nur seine Felder.
let anfragen = [], antwort = () => ({ results: [] }), ende = 'end_turn';
class KI { constructor(o) { this.o = o; this.messages = { parse: async a => { anfragen.push(a); return { stop_reason: ende, parsed_output: antwort(a), usage: { input_tokens: 1, output_tokens: 1 } }; } }; } }
for (const n of ['AuthenticationError', 'RateLimitError', 'APIError']) KI[n] = class extends Error {};
globalThis.KI = KI;
const feld = art => ({ art, int: () => feld(art) });
globalThis.zNachbau = { object: f => ({ art: 'object', f }), array: x => ({ art: 'array', x }), string: () => feld('string'), number: () => feld('number'), boolean: () => feld('boolean'), enum: l => ({ art: 'enum', l }) };
const js = t => 'data:text/javascript,' + encodeURIComponent(t);
register(js(`export async function resolve(s, c, n) {
  const j = t => ({ url: 'data:text/javascript,' + encodeURIComponent(t), shortCircuit: true });
  if (/^npm:@anthropic-ai\\/sdk@[^/]+\\/helpers\\/zod$/.test(s)) return j('export const zodOutputFormat = schema => ({ schema });');
  if (s.startsWith('npm:@anthropic-ai/sdk@')) return j('export default globalThis.KI;');
  if (s.startsWith('npm:zod@')) return j('export const z = globalThis.zNachbau;');
  return n(s, c);
}`));
await import('../sync/ki-erkennung/index.ts');
const frage = async (body, auth = 'richtig') => { anfragen = []; const r = await handler(new Request('https://x.supabase.co/functions/v1/ki-erkennung', { method: 'POST', headers: { 'x-mp-auth': auth }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const felder = a => Object.keys(a.output_config.format.schema.f.results.x.f).join();

const gruppen = [{ id: 'g1', payee: 'Zauberbude 12345678', purpose: '', amounts: [10], dates: [''] }, { id: 'g2', payee: 'Krimskrams', purpose: '', amounts: [3], dates: [''] }], categories = ['Shopping', 'Essen gehen'];
let r = await frage({ art: 'kategorie', groups: gruppen, categories }, 'falsch'); ok(r.status === 401 && !anfragen.length, 'falsches Passwort: abgelehnt, KI nicht gefragt');

antwort = () => ({ results: [{ id: 'g1', cat: 'Shopping', confidence: 90 }, { id: 'g2', cat: 'Essen gehen', confidence: 30 }, { id: 'fremd', cat: 'Shopping', confidence: 99 }] });
r = await frage({ art: 'kategorie', groups: gruppen, categories }); let a = anfragen[0], text = a.messages[0].content;
ok(r.ok && anfragen.length === 1 && JSON.stringify(r.results) === '[{"id":"g1","cat":"Shopping","confidence":90},{"id":"g2","cat":"Essen gehen","confidence":30}]', 'Kategorie: Antworten kommen durch, auch unsichere, fremde Kennungen nicht');
ok(felder(a) === 'id,cat,confidence' && /wie gut diese Kategorie/.test(a.system) && !/recurring|Vertrag|Abo/.test(a.system), 'Kategorie: eigene Frage, nichts über Verträge');
ok(text.includes('"name":"Zauberbude #"') && text.includes('"betrag":"10.00 EUR"') && !/12345678|purpose|bookings/.test(text) && text.includes('["Shopping","Essen gehen"]'), 'Kategorie: nur Name und Betrag, lange Zahlen unkenntlich');

antwort = () => ({ results: [{ id: 'v1', recurring: true, type: 'Abo', name: 'Muster', cat: 'Shopping', interval: 1, confidence: 90, reason: 'Test' }] });
r = await frage({ groups: [{ id: 'v1', payee: 'Musterfunk', purpose: 'Beitrag', amounts: [9.99, 9.99], dates: ['2026-10-01', '2026-11-01'] }], categories }); a = anfragen[0];
ok(r.ok && felder(a) === 'id,recurring,type,name,cat,interval,confidence,reason' && /recurring: true nur/.test(a.system) && /2026-11-01 9\.99 EUR/.test(a.messages[0].content), 'Vertragsprüfung: Frage und Antwort wie bisher');
ok(a.model === 'claude-haiku-5-5' && a.output_config.effort === 'low', 'Gleiches Modell und gleicher Aufwand wie bisher');

r = await frage({ art: 'kategorie', groups: [], categories }); ok(r.ok && !r.results.length && !anfragen.length, 'Nichts zu fragen: kein Aufruf');
ende = 'max_tokens'; r = await frage({ art: 'kategorie', groups: gruppen, categories }); ok(r.status === 502 && !r.ok, 'Abgeschnittene Antwort: Fehlermeldung statt halber Vorschläge'); ende = 'end_turn';
delete ENV.ANTHROPIC_API_KEY; r = await frage({ art: 'kategorie', groups: gruppen, categories }); ok(r.status === 503 && !anfragen.length, 'Ohne Schlüssel: „nicht eingerichtet“');
console.log(fails ? fails + ' FEHLER' : 'Alles ok'); process.exit(fails ? 1 : 0);
