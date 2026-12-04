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
// Startbildschirm-Widget (nur in der App): kurze Zusammenfassung an das native Widget geben.
// Nur Anzeige-Texte (Tagesbudget, Ampel, Rest), keine Umsätze, kein Sync-Passwort. Abschaltbar: Einstellungen → „Widget: Beträge verbergen“.
js = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
js = rep(js, "// ---------- Router ----------\n", `// ---------- App-Widget ----------
let widgetLast = '', widgetPlugin = null;
function widgetPush() {
  try {
    const cap = window.Capacitor;
    if (!cap || !cap.isPluginAvailable || !cap.isPluginAvailable('CentPilotWidget') || !C || S.welcome) return;
    widgetPlugin = widgetPlugin || cap.registerPlugin('CentPilotWidget');
    const hide = !!S.settings.widgetHide;
    const d = {
      title: C.light === 'red' ? 'Heute lieber nichts kaufen' : 'Pro Tag bis Monatsende',
      value: hide ? '•••' : fm0(C.daily), light: C.light,
      status: { green: 'Alles gut', yellow: 'Langsamer', red: 'Pause' }[C.light] || '',
      sub: hide ? 'Beträge verborgen' : 'Rest ' + fm0(C.rest) + ' · ' + C.daysLeft + (C.daysLeft === 1 ? ' Tag' : ' Tage'),
    };
    const k = JSON.stringify(d); if (k === widgetLast) return; widgetLast = k;
    widgetPlugin.update({ data: JSON.stringify({ ...d, at: Date.now() }) }).catch(() => { widgetLast = ''; });
  } catch (e) { }
}
// ---------- Router ----------
`, 'Widget-Funktion');
js = rep(js, "try { $('#view').innerHTML = fn(sub); bind(v, sub); }", "try { $('#view').innerHTML = fn(sub); bind(v, sub); widgetPush(); }", 'Widget nach jedem Anzeigen');
// Widget-Einstellung: in der neuen Einstellungsseite (Dev-Patch 10) als Schalter unter „Datenschutz & Gerät“ (speichert sofort),
// sonst wie bisher im alten Formular.
if (js.includes("    setSwitch('logos', lo,")) {
  js = rep(js, "    setSwitch('logos', lo,", "    setSwitch('widgetHide', !!st.widgetHide, 'Widget: Beträge verbergen', 'Auf dem Startbildschirm nur •••.', 'widget startbildschirm beträge verbergen') + setSwitch('logos', lo,", 'Widget-Einstellung');
} else {
  js = rep(js, `<label class="f check"><input type="checkbox" name="round" \${st.round ? 'checked' : ''}> <span>Beträge runden: ganze Euro statt Cent</span></label>`,
    `<label class="f check"><input type="checkbox" name="round" \${st.round ? 'checked' : ''}> <span>Beträge runden: ganze Euro statt Cent</span></label>
      <label class="f check"><input type="checkbox" name="widgetHide" \${st.widgetHide ? 'checked' : ''}> <span>Widget: Beträge auf dem Startbildschirm verbergen</span></label>`, 'Widget-Einstellung');
  js = rep(js, "round: f.round === 'on', viewChosen: true };", "round: f.round === 'on', widgetHide: f.widgetHide === 'on', viewChosen: true };", 'Widget-Einstellung speichern');
}
fs.writeFileSync(path.join(out, 'app.js'), js);
console.log('App-Inhalt gebaut: native/www (aus dev/)');
