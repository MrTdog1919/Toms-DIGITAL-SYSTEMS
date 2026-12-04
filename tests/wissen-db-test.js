// Prüft die Offline-Wissensdatenbank (wissen-db.js). Node, ohne Abhängigkeiten: node tests/wissen-db-test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'wissen-db.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'wissen-db.js' });
const W = ctx.CP_WISSEN;

const THEMEN = ['Budget', 'Sparen', 'Schulden', 'Abos & Verträge', 'Banking & Sicherheit', 'ADHS-Alltag', 'App-Hilfe', 'Amt & Steuern'];
const ROUTEN = ['#heute', '#umsaetze', '#ausblick', '#import', '#mehr/recurring', '#mehr/incomes', '#mehr/goals', '#mehr/debts', '#mehr/erfolge', '#mehr/categories', '#mehr/rules', '#mehr/einstellungen', '#mehr/bank', '#mehr/daten', '#mehr/pilot'];
const VERBOTEN = [
  [/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/, 'IBAN-Muster'],
  [/\bsk-[A-Za-z0-9_-]{16,}/, 'API-Schlüssel (sk-)'],
  [/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/, 'Supabase-Schlüssel'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT'],
  [/\b[0-9a-f]{32,}\b/i, 'langer Hex-Schlüssel'],
  [/AKIA[0-9A-Z]{16}/, 'AWS-Schlüssel'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'privater Schlüssel'],
];

const fehler = [];
const f = (id, msg) => fehler.push(`${id}: ${msg}`);
const istText = (x, max) => typeof x === 'string' && x.trim().length > 0 && (!max || x.length <= max);

if (!W || typeof W !== 'object') { console.error('CP_WISSEN fehlt'); process.exit(1); }
if (W.v !== 1) f('kopf', 'v muss 1 sein');
if (!/^\d{4}-\d{2}-\d{2}$/.test(W.stand || '')) f('kopf', 'stand muss JJJJ-MM-TT sein');
if (!Array.isArray(W.artikel) || !W.artikel.length) { console.error('artikel fehlt'); process.exit(1); }

const ids = new Set();
const jeThema = Object.fromEntries(THEMEN.map(t => [t, 0]));
for (const a of W.artikel) {
  const id = a && a.id || '(ohne id)';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.id || '')) f(id, 'id nicht kebab-case');
  if (ids.has(a.id)) f(id, 'id doppelt');
  ids.add(a.id);
  if (!THEMEN.includes(a.thema)) f(id, `thema unbekannt: ${a.thema}`); else jeThema[a.thema]++;
  if (!istText(a.titel, 80)) f(id, 'titel fehlt oder zu lang');
  if (!istText(a.kurz, 160)) f(id, `kurz fehlt oder > 160 Zeichen (${(a.kurz || '').length})`);
  if (!istText(a.text, 700)) f(id, `text fehlt oder > 700 Zeichen (${(a.text || '').length})`);
  if (!Array.isArray(a.stichwoerter) || a.stichwoerter.length < 4 || a.stichwoerter.length > 10 || !a.stichwoerter.every(s => istText(s))) f(id, 'stichwoerter: 4–10 Texte');
  if (!Array.isArray(a.fragen) || a.fragen.length < 2 || a.fragen.length > 4 || !a.fragen.every(s => istText(s))) f(id, 'fragen: 2–4 Texte');
  if (!Array.isArray(a.links)) f(id, 'links muss Liste sein');
  else for (const l of a.links) {
    if (!l || !istText(l.label, 40)) f(id, 'link ohne label');
    if (!l || !ROUTEN.includes(l.ziel)) f(id, `ungültige Route: ${l && l.ziel}`);
  }
  const erlaubt = ['id', 'thema', 'titel', 'kurz', 'text', 'stichwoerter', 'fragen', 'links'];
  for (const k of Object.keys(a)) if (!erlaubt.includes(k)) f(id, `unbekanntes Feld: ${k}`);
  const alles = JSON.stringify(a);
  for (const [re, name] of VERBOTEN) if (re.test(alles)) f(id, `enthält ${name}`);
}
for (const [t, n] of Object.entries(jeThema)) if (n < 5) f('themen', `${t} hat nur ${n} Artikel (mind. 5)`);
for (const [re, name] of VERBOTEN) if (re.test(src)) f('datei', `enthält ${name}`);

if (fehler.length) {
  console.error(`✗ wissen-db: ${fehler.length} Fehler`);
  for (const x of fehler) console.error('  - ' + x);
  process.exit(1);
}
console.log(`✓ wissen-db: ${W.artikel.length} Artikel geprüft`);
for (const [t, n] of Object.entries(jeThema)) console.log(`  ${t}: ${n}`);
