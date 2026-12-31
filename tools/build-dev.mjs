// Baut die Entwickler-Version nach dev/ aus den Dateien im Hauptordner.
// Aufruf: node tools/build-dev.mjs
// Seit v0.39.0 („eine App“) ist dev/ dieselbe App mit fest eingeschaltetem Testmodus: gleiches Design, gleiche Versionsnummer,
// eigener Speicher (centpilot.dev.v1), liest deine echten Daten per Sync-Passwort, schreibt aber NIE zurück (Sperren stehen in app.js, Konstante DEV).
// dev/ bleibt, bis Tom es ausdrücklich abschaltet (docs/projekt/EINE-APP.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
// Legacy variants are CI-only test fixtures; never rebuild published routes.
if (process.env.CP_INTERNAL_FIXTURES !== '1' || process.env.CI !== 'true') throw new Error('Nur interne CI-Test-Fixtures; Haupt-App nutzen.');
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
const eingaben = ['app.js', 'core.js', 'app.css', 'wissen-db.js', 'index.html', 'sw.js', 'tools/dev-patches', 'tools/build-dev.mjs', 'billing/license.js', 'billing/konto.js', 'billing/profil.js', 'billing/feedback.js', 'assistent.js', 'shopping-list.js'];
let ct = '';
try { ct = execFileSync('git', ['log', '-1', '--format=%ct', '--', ...eingaben], { cwd: root, stdio: 'pipe' }).toString().trim(); } catch (e) { }
const zeit = new Date((ct ? +ct : Math.floor(Date.now() / 1000)) * 1000);
const stamp = ver + '-dev.' + zeit.toISOString().slice(0, 16).replace(/[-:T]/g, '');

let js = read('app.js');
js = rep(js, 'const DEV_ORDNER = false;', 'const DEV_ORDNER = true;', 'Testmodus fest an');
js = rep(js, "CentPilot v" + ver + " · ", "CentPilot Entwickler-Version (Stand v" + ver + ") · liest deine echten Daten, schreibt nichts zurück · ", 'Versionszeile');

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
fs.copyFileSync(path.join(root, 'shopping-list.js'), path.join(dev, 'shopping-list.js'));
fs.writeFileSync(path.join(dev, 'app.css'), read('app.css')); // Kennzeichen und Sperren stehen in app.css (html.testmodus)
fs.mkdirSync(path.join(dev, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'fonts'))) fs.copyFileSync(path.join(root, 'fonts', f), path.join(dev, 'fonts', f)); // Schrift B612 (SIL OFL 1.1)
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
console.log('Entwickler-Version gebaut: dev/ (Stand v' + ver + ', ' + stamp + ')' + (patches.length ? ' + Dev-Patches: ' + patches.join(', ') : ''));
