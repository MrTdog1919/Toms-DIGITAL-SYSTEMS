#!/usr/bin/env node
// Tägliche Fehlerprüfung für CentPilot – getrennt für Entwickler-Version und Beta.
//
//   node tools/tagescheck.mjs dev                       → prüft https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/
//   node tools/tagescheck.mjs beta <Pfad-zum-Beta-Repo> → prüft https://centpilot-beta.github.io/Centpilot-beta/
//
// Optional: --url <Adresse> (z. B. http://localhost:8000/dev/ für einen Fix-Zweig), --json <Datei> für das Ergebnis.
// Kostet nichts: keine KI, keine Schlüssel, nur Tests mit fiktiven Beispieldaten. Server-Aufrufe sind in den
// Browser-Tests gesperrt oder gespielt. Ausgabe: kurzer Bericht (Markdown) + Exit-Code 0 (grün) / 1 (Fehler).
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const LIVE = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const mode = args[0];
const opt = n => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : undefined; };
if (!['dev', 'beta'].includes(mode)) { console.error('Aufruf: node tools/tagescheck.mjs dev | beta <Beta-Repo>'); process.exit(2); }
const BETA_REPO = mode === 'beta' ? (args[1] && !args[1].startsWith('--') ? args[1] : null) : null;
if (mode === 'beta' && !BETA_REPO) { console.error('Beta braucht den Pfad zum Beta-Repo (Centpilot-beta/Centpilot-beta).'); process.exit(2); }

const URL_ = opt('--url') || (mode === 'dev' ? 'https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/' : 'https://centpilot-beta.github.io/Centpilot-beta/app/');
const KEY = mode === 'dev' ? 'centpilot.dev.v1' : 'moneypilot.public-beta.v1';
const results = [];
// Playwright ist in der Cloud global installiert: Pfad für require('playwright') mitgeben
const GLOBAL = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim();
const NODE_PATH = [process.env.NODE_PATH, GLOBAL].filter(Boolean).join(':');

function run(name, cmd, cmdArgs, { cwd = LIVE, env = {}, area } = {}) {
  const t = Date.now();
  const r = spawnSync(cmd, cmdArgs, { cwd, env: { ...process.env, NODE_PATH, ...env }, encoding: 'utf8', timeout: 240000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const ok = r.status === 0;
  const fehler = out.split('\n').filter(l => /^FEHLER|Error|Timeout|exceeded/.test(l)).slice(0, 6).map(l => l.trim().slice(0, 200));
  results.push({ area, name, ok, sek: Math.round((Date.now() - t) / 1000), fehler, befehl: [cmd, ...cmdArgs].join(' ') });
}
function check(area, name, ok, fehler = []) { results.push({ area, name, ok, sek: 0, fehler, befehl: '' }); }

async function get(url) {
  try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'tc=' + Date.now(), { cache: 'no-store' }); return { status: r.status, text: await r.text() }; }
  catch (e) { return { status: 0, text: '', err: e.message }; }
}
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 12);

// Echte Schlüssel/Zugangsdaten im Repo? (Beschreibungen wie „beginnt mit sk-ant-“ sind erlaubt)
function secretScan(root, area) {
  const RULES = [
    ['Anthropic-Schlüssel', /sk-ant-[A-Za-z0-9_-]{20,}/],
    ['JWT/Supabase-Schlüssel', /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
    ['Supabase Secret Key', /sb_secret_[A-Za-z0-9_-]{10,}/],
    ['GitHub-Token', /gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/],
    ['Privater Schlüssel', /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*\n[A-Za-z0-9+/=]{20,}/],
    ['AWS-Schlüssel', /AKIA[0-9A-Z]{16}/],
    ['Echte IBAN (nur Musternummern erlaubt)', /\bDE(?!00|89\s?3704\s?0044\s?0532\s?0130\s?00)\d{2}(\s?\d{4}){4}\s?\d{2}\b/],
  ];
  const SKIP = new Set(['.git', 'node_modules', 'native', 'android', 'ios']);
  const hits = [];
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(js|mjs|ts|html|css|json|md|sql|yml|yaml|txt|csv|webmanifest|patch|env)$/i.test(e.name) || statSync(p).size > 3e6) continue;
      const txt = readFileSync(p, 'utf8');
      for (const [n, re] of RULES) if (re.test(txt)) hits.push(`${n} in ${relative(root, p)}`);
    }
  })(root);
  check(area, 'Keine Schlüssel, Tokens oder echten IBANs im Repo', hits.length === 0, hits);
}

// Lädt die Seite? Ist die ausgelieferte Version die aus dem Repo?
async function pageCheck(area, base, repoDir, files) {
  const idx = await get(base);
  check(area, `Seite lädt (${base})`, idx.status === 200 && /<html/i.test(idx.text), idx.status === 200 ? [] : [`HTTP ${idx.status} ${idx.err || ''}`]);
  const diff = [];
  for (const f of files) {
    const r = await get(base + f);
    let local = ''; try { local = readFileSync(join(repoDir, f), 'utf8'); } catch { }
    if (r.status !== 200) diff.push(`${f}: HTTP ${r.status}`);
    else if (local && sha(r.text) !== sha(local)) diff.push(`${f}: online ≠ Repo (Seite noch nicht neu ausgeliefert?)`);
  }
  check(area, 'Online-Stand = Repo-Stand', diff.length === 0, diff);
}

const t0 = Date.now();
if (mode === 'dev') {
  const A = 'Dev';
  run('Rechenkern + Verschlüsselung', 'node', ['test.js'], { area: A });
  run('Erkennung Abos & Fixkosten (Rechenkern)', 'node', ['tests/erkennung-test.js'], { area: A });
  run('Lernende Verträge (Rechenkern)', 'node', ['tests/vertrag-lernen-test.js'], { area: A });
  // dev/ aus aktuellem Stand gebaut? (Build in Ruhe ausführen und nur vergleichen)
  const before = ['app.js', 'core.js', 'app.css'].map(f => sha(readFileSync(join(LIVE, 'dev', f), 'utf8')));
  run('dev/ ist frisch gebaut (build-dev)', 'node', ['tools/build-dev.mjs'], { area: A });
  const after = ['app.js', 'core.js', 'app.css'].map(f => sha(readFileSync(join(LIVE, 'dev', f), 'utf8')));
  if (before.join() !== after.join()) check(A, 'dev/ entspricht Build-Ergebnis', false, ['node tools/build-dev.mjs ändert dev/ – Build fehlt im Repo']);
  spawnSync('git', ['checkout', '--', 'dev/'], { cwd: LIVE }); // Repo-Stand wiederherstellen (Build stempelt Versionen)
  secretScan(LIVE, A);
  await pageCheck(A, URL_, join(LIVE, 'dev'), ['app.js', 'core.js', 'app.css', 'sw.js']);
  const T = [['dev-test.js', [URL_], 'Start, Lesen ohne Zurückschreiben, Verschlüsselung'], ['quickfix-test.js', [URL_], 'Schnell-Fixes'],
    ['wartung-test.js', [URL_], 'Wartungsseite'], ['feature-test.js', [URL_, KEY], 'Buchungen, Abos, Kernfunktionen'],
    ['home-test.js', [URL_, KEY], 'Startseite anpassen'], ['erkennung-test.js', [URL_, KEY], 'Erkennung + KI-Knopf (gespielt)'], ['vertrag-lernen-test.js', [URL_, KEY], 'Lernende Verträge'],
    ['wissen-test.js', [URL_, KEY], 'Wissen'], ['suche-test.js', [URL_, KEY], 'Suche + Logos'], ['pilot-test.js', [URL_, KEY], 'Pilot (Assistent, offline)'],
    ['hinweise-test.js', [URL_, KEY], 'Proaktive Hinweise']];
  for (const [f, a, n] of T) run(n, 'node', ['tests/' + f, ...a], { area: A });
} else {
  const A = 'Beta';
  run('Rechenkern', 'node', ['tests/unit.test.js'], { cwd: BETA_REPO, area: A });
  run('Datenschutz-Scan (kein Server, keine Schlüssel, kein Tracking)', 'node', ['tests/privacy-scan.js'], { cwd: BETA_REPO, area: A });
  secretScan(BETA_REPO, A);
  run('Klick-Test (Startseite, Zustimmung, Beispieldaten)', 'node', ['tests/e2e.js'], { cwd: BETA_REPO, area: A });
  const site = URL_.replace(/app\/$/, '');
  await pageCheck(A, site, BETA_REPO, ['index.html', 'feedback.html', 'datenschutz.html']);
  await pageCheck(A, URL_, join(BETA_REPO, 'app'), ['app.js', 'core.js', 'app.css', 'sw.js']);
  const T = [['tests/nav-test.js', [URL_], 'Navigation'], ['tests/ux-test.js', [URL_], 'Layout iPhone/Android'],
    ['tests/feature-test.js', [URL_], 'Buchungen, Abos, Kernfunktionen'], ['tests/quickfix-test.js', [URL_, KEY], 'Schnell-Fixes'],
    ['tests/home-test.js', [URL_, KEY], 'Startseite anpassen']];
  for (const [f, a, n] of T) run(n, 'node', [f, ...a], { cwd: BETA_REPO, area: A });
  // Neue Funktionen (Suche, Wissen, Erkennung) mit den Tests der Haupt-App, im Beta-Modus (keine Logos, keine KI)
  for (const [f, n] of [['suche-test.js', 'Suche (Beta: Logos fest aus)'], ['wissen-test.js', 'Wissen'], ['erkennung-test.js', 'Erkennung (Beta: ohne KI)']])
    run(n, 'node', [join(LIVE, 'tests', f), URL_, KEY], { env: { BETA: '1' }, area: A });
}

const bad = results.filter(r => !r.ok);
const lines = [`## Tagescheck ${mode === 'dev' ? 'Entwickler-Version' : 'Beta'} – ${bad.length ? '🔴 ' + bad.length + ' Fehler' : '🟢 alles grün'}`,
  `${results.length - bad.length}/${results.length} Prüfungen bestanden · ${Math.round((Date.now() - t0) / 1000)} s · ${URL_}`, ''];
for (const r of results) {
  lines.push(`${r.ok ? '✓' : '✗'} ${r.name}`);
  if (!r.ok) for (const f of r.fehler) lines.push(`   – ${f}`);
}
console.log(lines.join('\n'));
const j = opt('--json'); if (j) writeFileSync(j, JSON.stringify({ mode, url: URL_, ok: !bad.length, results }, null, 2));
process.exit(bad.length ? 1 : 0);
