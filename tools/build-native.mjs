// Baut den Web-Inhalt für die Android-/iOS-App nach native/www aus der Entwickler-Version dev/.
// Aufruf: node tools/build-native.mjs   (vorher: node tools/build-dev.mjs)
// Die App ist eine Hülle (Capacitor) um dev/: gleicher Speicher-Schlüssel centpilot.dev.v1,
// liest deine echten Daten per Sync-Passwort, schreibt nichts zurück, kein Bank verbinden.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'dev');
const out = path.join(root, 'native', 'www');
const rep = (s, a, b, name) => { if (!s.includes(a)) throw new Error('Patch passt nicht mehr: ' + name); return s.split(a).join(b); };

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

// Kein Service Worker in der App: Dateien liegen schon im App-Paket, ein SW würde nur alte Stände festhalten.
let js = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
js = rep(js, "if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js')",
  "if (false) navigator.serviceWorker.register('sw.js')", 'Service Worker aus');
js = rep(js, 'CentPilot Entwickler-Version (Stand v', 'CentPilot App (Entwickler-Version, Stand v', 'Versionszeile');
fs.writeFileSync(path.join(out, 'app.js'), js);
fs.rmSync(path.join(out, 'sw.js'), { force: true });
fs.rmSync(path.join(out, 'manifest.webmanifest'), { force: true });

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = rep(html, '<link rel="manifest" href="manifest.webmanifest">\n', '', 'Manifest');
fs.writeFileSync(path.join(out, 'index.html'), html);

// Wartungs-Schalter liest die App online von der Dev-Adresse (wie die Web-Version), nicht aus dem Paket.
fs.rmSync(path.join(out, 'wartung.json'), { force: true });
js = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
js = rep(js, "fetch('wartung.json',", "fetch('https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/wartung.json',", 'Wartung online');
fs.writeFileSync(path.join(out, 'app.js'), js);
console.log('App-Inhalt gebaut: native/www (aus dev/)');
