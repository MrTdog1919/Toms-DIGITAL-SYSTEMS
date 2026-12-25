// Baut die Entwickler-Version nach dev/ aus den Dateien im Hauptordner.
// Aufruf: node tools/build-dev.mjs
// Dev = alle Funktionen inkl. Bankabruf, eigene Daten (Speicher-Schlüssel centpilot.dev.v1),
// liest deine echten Daten per Sync-Passwort, schreibt aber NIE zurück (kein state-put, kein Bank verbinden/trennen).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dev = path.join(root, 'dev');
// Dev-Funktionen, die noch nicht live sind, liegen als Patch in tools/dev-patches/*.patch.
// Sie werden hier auf eine Kopie der Hauptordner-Dateien angewendet; der Hauptordner (Live) bleibt unverändert.
// Wenn Tom eine Funktion für Live freigibt: Patch im Hauptordner anwenden (git apply …) und die Patch-Datei löschen.
const patchDir = path.join(root, 'tools/dev-patches');
const patches = fs.existsSync(patchDir) ? fs.readdirSync(patchDir).filter(f => f.endsWith('.patch')).sort() : [];
let src = root;
if (patches.length) {
  src = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-dev-'));
  for (const f of ['app.js', 'app.css', 'core.js', 'wissen-db.js', 'index.html', 'sw.js', 'manifest.webmanifest', 'wartung.html', 'wartung.json']) fs.copyFileSync(path.join(root, f), path.join(src, f));
  for (const p of patches) {
    try { execFileSync('git', ['apply', '--whitespace=nowarn', path.join(patchDir, p)], { cwd: src, stdio: 'pipe' }); }
    catch (e) { throw new Error('Dev-Patch passt nicht mehr: ' + p + '\n' + String(e.stderr || e.message)); }
  }
}
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const rep = (s, a, b, name) => { if (!s.includes(a)) throw new Error('Patch passt nicht mehr: ' + name); return s.split(a).join(b); };
const ver = (read('app.js').match(/CentPilot v(\d+\.\d+\.\d+)/) || [])[1];
if (!ver) throw new Error('Versionsnummer in app.js nicht gefunden');
// Stempel = Zeitpunkt des letzten Commits der Eingabedateien (JJJJMMTTHHMM, UTC). Gleicher Stand = gleicher Build,
// und die App-Update-Prüfung (tools/build-native.mjs) kann weiter nach Zeit vergleichen.
const eingaben = ['app.js', 'core.js', 'app.css', 'wissen-db.js', 'index.html', 'sw.js', 'tools/dev-patches', 'tools/dev-theme.css', 'tools/build-dev.mjs', 'billing/license.js', 'billing/konto.js', 'billing/profil.js', 'billing/feedback.js', 'assistent.js'];
let ct = '';
try { ct = execFileSync('git', ['log', '-1', '--format=%ct', '--', ...eingaben], { cwd: root, stdio: 'pipe' }).toString().trim(); } catch (e) { }
const zeit = new Date((ct ? +ct : Math.floor(Date.now() / 1000)) * 1000);
const [major, minor, patch] = ver.split('.').map(Number);
const devVer = [major, minor, patch + 1].join('.');
const stamp = devVer + '-dev.' + zeit.toISOString().slice(0, 16).replace(/[-:T]/g, '');

let js = read('app.js');
// Salbei ist die Vorgabe für neue Installationen. Gespeicherte Farben bleiben erhalten.
js = rep(js, "const AKZENT_TXT = { blau:", "const AKZENT_TXT = { salbei: 'Salbei', blau:", 'Salbei Auswahl');
js = rep(js, "akzent: 'blau', dichte:", "akzent: 'salbei', dichte:", 'Salbei Vorgabe');
js = rep(js, "const KEY = 'moneypilot.v1';", "const KEY = 'centpilot.dev.v1'; const DEV = true; // Entwickler-Version: eigener Speicher", 'Speicher-Schlüssel');
js = rep(js, "async function api(route, body, raw) {\n",
  "async function api(route, body, raw) {\n  if (DEV && ['state-put', 'start', 'finish', 'disconnect'].includes(route)) throw new Error('In der Entwickler-Version gesperrt: Bank verbinden/trennen und Zurückschreiben gehen nur in deiner Haupt-App.');\n", 'API-Sperre');
js = rep(js, "async function pushNow(force) {\n", "async function pushNow(force) {\n  if (DEV) { S.cloudDirty = false; return; } // schreibt nie in deine echten Daten zurück\n", 'Kein Zurückschreiben');
js = rep(js, '<h2>Bank verbinden</h2>', '<h2>Bank verbinden</h2><p class="note dev-note">In der Entwickler-Version gesperrt. Banken verbindest oder trennst du in deiner Haupt-App. Die Umsätze liest diese Version trotzdem mit.</p>', 'Bank-Hinweis');
js = rep(js, "CentPilot v" + ver + " · ", "CentPilot Entwickler-Version (Stand v" + devVer + ") · liest deine echten Daten, schreibt nichts zurück · ", 'Versionszeile');

let html = read('index.html');
html = rep(html, '<title>CentPilot</title>', '<title>CentPilot Dev</title>', 'Titel');
html = rep(html, '<meta name="apple-mobile-web-app-title" content="CentPilot">', '<meta name="apple-mobile-web-app-title" content="CP Dev">', 'Homescreen-Name');
html = rep(html, '<meta name="theme-color" content="#1C2430" media="(prefers-color-scheme: dark)">', '<meta name="theme-color" content="#1C2430" media="(prefers-color-scheme: dark)">\n<meta name="robots" content="noindex">', 'noindex');
html = html.replace(/\?v=[\d.]+/g, '?v=' + stamp);
html = rep(html, '<b>CentPilot</b>', '<b>CentPilot</b><span class="tag dev">DEV</span>', 'DEV-Zeichen');

let sw = read('sw.js');
sw = sw.replace(/const V = '[^']+';/, `const V = 'cp-dev-${stamp}';`);

const man = JSON.parse(read('manifest.webmanifest'));
man.name = 'CentPilot Dev'; man.short_name = 'CP Dev';
man.description = 'Entwickler-Version zum Testen. Liest deine echten Daten, schreibt nichts zurück.';

fs.mkdirSync(path.join(dev, 'icons'), { recursive: true });
fs.writeFileSync(path.join(dev, 'app.js'), js);
fs.writeFileSync(path.join(dev, 'core.js'), read('core.js'));
fs.writeFileSync(path.join(dev, 'wissen-db.js'), read('wissen-db.js')); // Wissensdatenbank für Pilot (offline)
fs.copyFileSync(path.join(root, 'billing/license.js'), path.join(dev, 'license.js')); // Lizenz-Kern (Tarife), Flags standardmäßig aus
fs.copyFileSync(path.join(root, 'billing/konto.js'), path.join(dev, 'konto.js')); // Konto-Kern (Anmeldung für Lizenz), ohne Server-Eintrag aus
fs.copyFileSync(path.join(root, 'billing/profil.js'), path.join(dev, 'profil.js')); // Profil-Kern (Name, Ziele, Datenschutz-Entscheidungen), nur auf dem Gerät
fs.copyFileSync(path.join(root, 'billing/feedback.js'), path.join(dev, 'feedback.js')); // Feedback-Kern (anonym, freiwillig), ohne Server-Eintrag nur „Text kopieren“
fs.copyFileSync(path.join(root, 'assistent.js'), path.join(dev, 'assistent.js')); // Assistent-Kern (Lernen, Freigabe), nur auf dem Gerät
fs.writeFileSync(path.join(dev, 'app.css'), read('app.css') + '\n/* Entwickler-Version */\n.tag.dev{background:#E5684F;color:#fff;font-weight:700;margin-left:8px}\n.tag.dev+.tag{margin-left:8px}\n#bankBox,[data-act=bankOff]{display:none!important}\n' + fs.readFileSync(path.join(root, 'tools/dev-theme.css'), 'utf8'));
fs.writeFileSync(path.join(dev, 'index.html'), html);
fs.writeFileSync(path.join(dev, 'sw.js'), sw);
fs.writeFileSync(path.join(dev, 'wartung.html'), read('wartung.html').replace('<title>CentPilot – Wartungsarbeiten</title>', '<title>CentPilot Dev – Wartungsarbeiten</title>'));
if (!fs.existsSync(path.join(dev, 'wartung.json'))) fs.writeFileSync(path.join(dev, 'wartung.json'), read('wartung.json')); // Schalter in dev/ nicht überschreiben
fs.writeFileSync(path.join(dev, 'manifest.webmanifest'), JSON.stringify(man, null, 2) + '\n');
// Symbole: dev-Varianten aus tools/dev-icons/, sonst die normalen
for (const f of fs.readdirSync(path.join(root, 'icons'))) {
  const alt = path.join(root, 'tools/dev-icons', f);
  fs.copyFileSync(fs.existsSync(alt) ? alt : path.join(root, 'icons', f), path.join(dev, 'icons', f));
}
// Life OS (Bereich „Planen“): eigenständiges Modul unter dev/lifeos/, eigener Speicher (lifeos.*), eingebettet über Mehr → Planen
const lo = path.join(root, 'lifeos'), loDev = path.join(dev, 'lifeos');
if (fs.existsSync(lo)) {
  fs.rmSync(loDev, { recursive: true, force: true }); fs.mkdirSync(path.join(loDev, 'icons'), { recursive: true });
  for (const f of ['index.html', 'app.js', 'app.css', 'core.js', 'features.js', 'import.js', 'quick.js', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(lo, f), path.join(loDev, f));
  for (const f of fs.readdirSync(path.join(lo, 'icons'))) fs.copyFileSync(path.join(lo, 'icons', f), path.join(loDev, 'icons', f));
}
if (src !== root) fs.rmSync(src, { recursive: true, force: true });
console.log('Entwickler-Version gebaut: dev/ (Stand v' + devVer + ', ' + stamp + ')' + (patches.length ? ' + Dev-Patches: ' + patches.join(', ') : ''));
