// Baut die Freunde-Beta nach freund/ (Adresse …/Toms-DIGITAL-SYSTEMS/freund/).
// Aufruf: node tools/build-freund.mjs
// Gleiche Funktionen wie Dev (alle tools/dev-patches/*.patch), aber:
//  - eigener Speicher (centpilot.freund.v1), Schreiben/Bank verbinden ist erlaubt, aber nur über den EIGENEN Supabase-Server des Testers
//  - window.CP_FREUND schaltet frei: Willkommen, Einrichtungs-Assistent (Mehr → Sync & Bank), „Feedback an Tom“, kein Baukasten/Verbindungen
//  - kein Zugang zu Toms Server: SYNC_URL zeigt ohne eigenen Server auf eine ungültige Adresse (siehe Dev-Patch 99s), Planen hat keinen Geräte-Abgleich
//  - Firmenlogos (DuckDuckGo) sind aus, bis der Tester sie einschaltet
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
// Legacy variants are CI-only test fixtures; never rebuild published routes.
if (process.env.CP_INTERNAL_FIXTURES !== '1' || process.env.CI !== 'true') throw new Error('Nur interne CI-Test-Fixtures; Haupt-App nutzen.');
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'freund');
const patchDir = path.join(root, 'tools/dev-patches');
const patches = fs.existsSync(patchDir) ? fs.readdirSync(patchDir).filter(f => f.endsWith('.patch')).sort() : [];
const src = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-freund-'));
for (const f of ['app.js', 'app.css', 'core.js', 'wissen-db.js', 'index.html', 'sw.js', 'manifest.webmanifest', 'wartung.html', 'wartung.json']) fs.copyFileSync(path.join(root, f), path.join(src, f));
for (const p of patches) {
  try { execFileSync('git', ['apply', '--whitespace=nowarn', path.join(patchDir, p)], { cwd: src, stdio: 'pipe' }); }
  catch (e) { throw new Error('Dev-Patch passt nicht mehr: ' + p + '\n' + String(e.stderr || e.message)); }
}
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const rep = (s, a, b, name) => { if (!s.includes(a)) throw new Error('Patch passt nicht mehr: ' + name); return s.split(a).join(b); };
const ver = (read('app.js').match(/CentPilot v(\d+\.\d+\.\d+)/) || [])[1];
if (!ver) throw new Error('Versionsnummer in app.js nicht gefunden');
const eingaben = ['app.js', 'core.js', 'app.css', 'wissen-db.js', 'index.html', 'sw.js', 'tools/dev-patches', 'tools/build-freund.mjs', 'billing/license.js', 'billing/profil.js', 'assistent.js', 'shopping-list.js', 'lifeos'];
let ct = '';
// Noch nicht eingecheckte Änderungen: aktuelle Zeit nehmen, sonst trägt der neue Bau den Stempel des vorigen Stands
try {
  const git = (...a) => execFileSync('git', a, { cwd: root, stdio: 'pipe' }).toString().trim();
  if (!git('status', '--porcelain', '--', ...eingaben)) ct = git('log', '-1', '--format=%ct', '--', ...eingaben);
} catch (e) { }
const zeit = new Date((ct ? +ct : Math.floor(Date.now() / 1000)) * 1000);
const stamp = ver + '-freund.' + zeit.toISOString().slice(0, 16).replace(/[-:T]/g, '');
// Geht mit jedem Feedback an Tom (Feld „version“, höchstens 40 Zeichen): echter Stand statt einer festen Nummer
const BETA_VERSION = `Beta v${ver} (${zeit.toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+:\d+).*$/, '$3.$2.$1 $4')} UTC)`;
if (BETA_VERSION.length > 40) throw new Error('Versionstext zu lang für das Feedback: ' + BETA_VERSION);

let js = read('app.js');
js = rep(js, 'const KEY = DEV ? DEV_KEY : HAUPT_KEY;', "const KEY = 'centpilot.freund.v1'; // Freunde-Beta: eigener Speicher, kein Testmodus", 'Speicher-Schlüssel');
js = rep(js, "CentPilot v" + ver + " · ", "CentPilot Beta (Stand v" + ver + ") · ", 'Versionszeile');
// Feedback nennt die zuletzt geöffnete Seite statt immer „#mehr/feedback“. Nur der Seitenname, nie Suchtext, Fragen oder Kennungen aus der Adresse.
js = rep(js, "function fbGeraet() {", `const fbSeite = () => ui.fbSeite || 'unbekannt'; // z. B. direkt nach dem Neuladen
function fbMerken() { const s = (location.hash.match(/^#(mehr\\/[a-z]+|[a-z]+)/) || ['#heute'])[0]; if (s !== '#mehr/feedback' && s !== '#mehr') ui.fbSeite = s; }
function fbGeraet() {`, 'Feedback: Seite merken');
js = rep(js, "  if (location.hash !== ui.lastHash) nutzZaehlen(", "  fbMerken();\n  if (location.hash !== ui.lastHash) nutzZaehlen(", 'Feedback: Seitenwechsel');
js = rep(js, "die aktuelle Seite (${esc(location.hash || '#heute')}), die App-Version und", "die zuletzt geöffnete Seite (${esc(fbSeite())}), die App-Version (${esc(window.CP_FREUND.version)}) und", 'Feedback: Hinweis');
js = rep(js, "<b>Keine Kontodaten und keine Beträge.</b> Bitte keine privaten", "Gegen Spam speichert der Server einen Prüfwert deiner Internetadresse. <b>Keine Kontodaten und keine Beträge.</b> Bitte keine privaten", 'Feedback: Prüfwert');
js = rep(js, "seite: (location.hash || '#heute').slice(0, 60), version: (window.CP_FREUND.version || 'Beta').slice(0, 40)", "seite: fbSeite().slice(0, 60), version: window.CP_FREUND.version", 'Feedback: Seite und Version');
js = rep(js, "const kopie = `Feedback (${FB_ART[fd.get('art')] || ''}): ${text}`;", "const kopie = `Feedback (${FB_ART[fd.get('art')] || ''}): ${text}\\nVersion: ${window.CP_FREUND.version}, Seite: ${fbSeite()}`;", 'Feedback: Text kopieren');

// Datenschutz: Firmenlogos (DuckDuckGo) nur nach Zustimmung. Auch wer das Profil mit „Später“ überspringt, startet ohne.
js = rep(js, "localStorage.getItem(LOGO_KEY) !== 'aus'; } catch (e) { return true; }", "localStorage.getItem(LOGO_KEY) === 'an'; } catch (e) { return false; }", 'Logos: anfangs aus');
js = rep(js, "für bekannte Firmen lädt die App das Logo von DuckDuckGo (nur die Webadresse, z. B. netflix.com). Abschaltbar unter Einstellungen.", "anfangs aus. Schaltest du sie unter Einstellungen oder im Profil ein, lädt die App für bekannte Firmen das Logo von DuckDuckGo (nur die Webadresse, z. B. netflix.com).", 'Logos: Datenschutz-Text');

let html = read('index.html');
html = rep(html, '<title>CentPilot</title>', '<title>CentPilot Beta</title>', 'Titel');
html = rep(html, '<meta name="apple-mobile-web-app-title" content="CentPilot">', '<meta name="apple-mobile-web-app-title" content="CP Beta">', 'Homescreen-Name');
html = rep(html, '<meta name="theme-color" content="#1C2430" media="(prefers-color-scheme: dark)">', '<meta name="theme-color" content="#1C2430" media="(prefers-color-scheme: dark)">\n<meta name="robots" content="noindex">', 'noindex');
html = html.replace(/\?v=[\d.]+/g, '?v=' + stamp);
html = rep(html, '<b>CentPilot</b>', '<b>CentPilot</b><span class="tag dev">BETA</span>', 'BETA-Zeichen');
// Schalter für die Freunde-Beta vor dem App-Skript
if (!/<script[^>]*src="app\.js/.test(html)) throw new Error('Skript app.js in index.html nicht gefunden');
html = html.replace(/(<script[^>]*src="app\.js)/, `<script>window.CP_FREUND = { version: '${BETA_VERSION}' };</script>\n$1`);

let sw = read('sw.js');
sw = sw.replace(/const V = '[^']+';/, `const V = 'cp-freund-${stamp}';`);
const man = JSON.parse(read('manifest.webmanifest'));
man.name = 'CentPilot Beta'; man.short_name = 'CP Beta';
man.description = 'Beta-Version zum Testen. Daten bleiben auf deinem Gerät und auf deinem eigenen Server.';

fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
fs.writeFileSync(path.join(out, 'app.js'), js);
fs.writeFileSync(path.join(out, 'core.js'), read('core.js'));
fs.writeFileSync(path.join(out, 'wissen-db.js'), read('wissen-db.js'));
fs.copyFileSync(path.join(root, 'billing/license.js'), path.join(out, 'license.js'));
fs.copyFileSync(path.join(root, 'billing/profil.js'), path.join(out, 'profil.js')); // Profil (Name, Ziele, Datenschutz-Entscheidungen), nur auf dem Gerät
fs.copyFileSync(path.join(root, 'assistent.js'), path.join(out, 'assistent.js')); // Assistent-Kern (Lernen, Freigabe), nur auf dem Gerät
fs.copyFileSync(path.join(root, 'shopping-list.js'), path.join(out, 'shopping-list.js'));
fs.writeFileSync(path.join(out, 'app.css'), read('app.css') + '\n/* Freunde-Beta */\n.tag.dev{background:#00A6E8;color:#151A22;font-weight:700;margin-left:8px}\n');
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'fonts'))) fs.copyFileSync(path.join(root, 'fonts', f), path.join(out, 'fonts', f)); // Schrift B612 (SIL OFL 1.1)
// Konto und Rückmeldung gibt es in der Freunde-Beta nicht. Fehlende Dateien in der Liste würden den Offline-Speicher verhindern.
for (const f of ['konto.js', 'feedback.js']) { html = html.replace(new RegExp(`<script src="${f}[^"]*"></script>\\n?`), ''); sw = sw.replace(`'${f}', `, ''); }
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'sw.js'), sw);
fs.writeFileSync(path.join(out, 'wartung.html'), read('wartung.html').replace('<title>CentPilot – Wartungsarbeiten</title>', '<title>CentPilot Beta – Wartungsarbeiten</title>'));
if (!fs.existsSync(path.join(out, 'wartung.json'))) fs.writeFileSync(path.join(out, 'wartung.json'), read('wartung.json'));
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(man, null, 2) + '\n');
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(out, 'icons', f));
const lo = path.join(root, 'lifeos'), loOut = path.join(out, 'lifeos');
if (fs.existsSync(lo)) {
  fs.rmSync(loOut, { recursive: true, force: true }); fs.mkdirSync(path.join(loOut, 'icons'), { recursive: true });
  for (const f of ['index.html', 'app.js', 'app.css', 'core.js', 'features.js', 'import.js', 'quick.js', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(lo, f), path.join(loOut, f));
  for (const f of fs.readdirSync(path.join(lo, 'icons'))) fs.copyFileSync(path.join(lo, 'icons', f), path.join(loOut, 'icons', f));
  // Planen ohne Geräte-Abgleich: Der liefe über Toms Server. Adresse, Formular und Erlaubnis (CSP) sind in der Freunde-Beta entfernt.
  const lese = f => fs.readFileSync(path.join(loOut, f), 'utf8'), schreibe = (f, s) => fs.writeFileSync(path.join(loOut, f), s);
  let la = lese('app.js');
  const loSync = (la.match(/const SYNC_URL = '(https:\/\/[^/']+)[^']*';/) || [])[1];
  if (!loSync) throw new Error('Patch passt nicht mehr: Planen, Sync-Adresse');
  la = la.replace(/const SYNC_URL = '[^']*';/, "const SYNC_URL = 'https://kein-server.invalid/'; window.LIFEOS_NO_SYNC = true; // Freunde-Beta: kein Abgleich, nie Toms Server");
  la = rep(la, "const meta = () => { try {", "const meta = () => { if (window.LIFEOS_NO_SYNC) return null; try {", 'Planen: Sync aus');
  la = rep(la, "ℹ️ Im Prototyp-Link ist Sync nicht möglich (Verbindungen nach außen sind hier gesperrt). In der installierten App unter deiner eigenen Adresse funktioniert er.", "Gibt es in der Beta nicht. Aufgaben, Termine und Ziele bleiben auf diesem Gerät. Zum Mitnehmen: unten „Exportieren“, auf dem anderen Gerät „Importieren“.", 'Planen: Hinweis statt Sync');
  schreibe('app.js', la);
  schreibe('index.html', rep(lese('index.html'), " " + loSync, '', 'Planen: Erlaubnis für die Sync-Adresse'));
  let lf = lese('features.js');
  lf = rep(lf, "Die App wird über Cloudflare ausgeliefert. Dabei verarbeitet Cloudflare technisch notwendig", "Die App wird über GitHub ausgeliefert. Dabei verarbeitet GitHub technisch notwendig", 'Planen: Anbieter');
  lf = lf.replace(/\n *sec\('Nur wenn du Sync einschaltest'[^\n]*/, '');
  lf = rep(lf, "alles auf diesem Gerät löschen und deine Server-Daten mit einem Tipp löschen. Ein vergessenes Sync-Passwort kann niemand wiederherstellen, auch wir nicht.", "und alles auf diesem Gerät löschen.", 'Planen: Rechte');
  lf = rep(lf, "kannst du alles exportieren, und alles", "kannst du alles exportieren und alles", 'Planen: Satz');
  if (/Sync/.test(lf.slice(lf.indexOf('function privacySheet'), lf.indexOf('return { init')))) throw new Error('Patch passt nicht mehr: Planen, Datenschutz nennt noch Sync');
  schreibe('features.js', lf);
  for (const f of fs.readdirSync(loOut)) if (/\.(js|html)$/.test(f) && lese(f).includes(loSync)) throw new Error('Sync-Adresse noch in freund/lifeos/' + f);
}
fs.rmSync(src, { recursive: true, force: true });
console.log('Freunde-Beta gebaut: freund/ (Stand v' + ver + ', ' + stamp + ')');
