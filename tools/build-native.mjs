// Native Hülle aus derselben Haupt-App. Alte DEV-Daten bleiben separat; Import freiwillig.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = root;
const out = path.join(root, 'native', 'www');
const rep = (s, a, b, name) => { if (!s.includes(a)) throw new Error('Patch passt nicht mehr: ' + name); return s.split(a).join(b); };

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out,{recursive:true});
for (const f of ['index.html','app.js','app.css','core.js','wissen-db.js','license.js','konto.js','profil.js','feedback.js','assistent.js','smart-home.js','sw.js','manifest.webmanifest','wartung.html','wartung.json','ha-callback.html','google.html','icons','fonts','lifeos']) fs.cpSync(path.join(src,f),path.join(out,f),{recursive:true});

// Kein Service Worker in der App: Dateien liegen schon im App-Paket, ein SW würde nur alte Stände festhalten.
let js = fs.readFileSync(path.join(out, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
js = rep(js, "if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js')",
  "if (false) navigator.serviceWorker.register('sw.js')", 'Service Worker aus');
fs.writeFileSync(path.join(out, 'app.js'), js);
fs.rmSync(path.join(out, 'sw.js'), { force: true });
fs.rmSync(path.join(out, 'manifest.webmanifest'), { force: true });

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8').replace(/\r\n/g,'\n');
html = rep(html, '<link rel="manifest" href="manifest.webmanifest">\n', '', 'Manifest');
fs.writeFileSync(path.join(out, 'index.html'), html);

// Wartungs-Schalter liest die App online von der Haupt-Adresse (wie die Web-Version), nicht aus dem Paket.
fs.rmSync(path.join(out, 'wartung.json'), { force: true });
js = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
js = rep(js, "fetch('wartung.json',", "fetch('https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/wartung.json',", 'Wartung online');
fs.writeFileSync(path.join(out, 'app.js'), js);
// Startbildschirm-Widget (nur in der App): kurze Zusammenfassung an das native Widget geben.
// Nur Anzeige-Texte (Tagesbudget, Ampel, Rest), keine Umsätze, kein Sync-Passwort. Abschaltbar: Einstellungen → „Widget: Beträge verbergen“.
js = fs.readFileSync(path.join(out, 'app.js'), 'utf8');
js = rep(js, "// ---------- Router ----------\n", `// ---------- App-Widget ----------
let widgetLast = '', widgetLastAt = 0, widgetPlugin = null;
function widgetPush() {
  try {
    const cap = window.Capacitor;
    if (!cap || !cap.isPluginAvailable || !cap.isPluginAvailable('CentPilotWidget') || !C) return;
    widgetPlugin = widgetPlugin || cap.registerPlugin('CentPilotWidget');
    // No sample or reset data on an exposed home screen. 'null' clears any earlier snapshot.
    if (S.welcome || S.demo || DEV) {
      if (widgetLast !== 'null') {
        widgetLast = 'null';
        widgetPlugin.update({ data: 'null' }).catch(() => { widgetLast = ''; });
      }
      return;
    }
    const hide = S.settings.widgetHide !== false;
    // A resumed app may still have yesterday's C, even if a form is open.
    // Calculate a fresh snapshot without altering the UI or stored state.
    const snapshot = C.now === MP.localToday() ? C : MP.compute(S, undefined, saldenStand());
    const day = snapshot.now;
    const st = planenLesen();
    const events = st ? LP.eventsOn(st, day).length : 0;
    const tasks = st ? st.tasks.filter(t => !t.done && t.due && t.due <= day).length : 0;
    // Aggregate counts only, never titles, names or event contents.
    const plan = events + (events === 1 ? ' Termin' : ' Termine') + ' \u00b7 ' + tasks + (tasks === 1 ? ' Aufgabe f\u00e4llig' : ' Aufgaben f\u00e4llig');
    const d = {
      title: snapshot.light === 'red' ? 'Heute lieber nichts kaufen' : snapshot.payday ? 'Pro Tag bis zum Gehalt' : 'Pro Tag bis Monatsende',
      value: hide ? '\u2022\u2022\u2022' : fm0(snapshot.daily), light: snapshot.light,
      status: { green: 'Alles gut', yellow: 'Langsamer', red: 'Pause' }[snapshot.light] || '',
      sub: hide ? 'Betr\u00e4ge verborgen' : 'Rest ' + fm0(snapshot.rest) + ' \u00b7 ' + snapshot.daysLeft + (snapshot.daysLeft === 1 ? ' Tag' : ' Tage'),
      plan
    };
    const now = Date.now(), k = JSON.stringify(d) + day;
    if (k === widgetLast && now - widgetLastAt < 2 * 60 * 60e3) return;
    widgetLast = k; widgetLastAt = now;
    widgetPlugin.update({ data: JSON.stringify({ ...d, at: now }) }).catch(() => { widgetLast = ''; });
  } catch (e) { }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') widgetPush(); });
window.addEventListener('storage', e => { if (e.key === 'lifeos.v1') widgetPush(); });
// ---------- Router ----------
`, 'Widget-Funktion');
js = rep(js, "try { $('#view').innerHTML = fn(sub); bind(v, sub); }", "try { $('#view').innerHTML = fn(sub); bind(v, sub); widgetPush(); }", 'Widget nach jedem Anzeigen');
// Widget-Einstellung: in der neuen Einstellungsseite (Dev-Patch 10) als Schalter unter „Datenschutz & Gerät“ (speichert sofort),
// sonst wie bisher im alten Formular.
if (js.includes("    setSwitch('logos', lo,")) {
  js = rep(js, "    setSwitch('logos', lo,", "    setSwitch('widgetHide', st.widgetHide !== false, 'Widget: Beträge verbergen', 'Auf dem Startbildschirm nur •••.', 'widget startbildschirm beträge verbergen') + setSwitch('logos', lo,", 'Widget-Einstellung');
} else {
  js = rep(js, `<label class="f check"><input type="checkbox" name="round" \${st.round ? 'checked' : ''}> <span>Beträge runden: ganze Euro statt Cent</span></label>`,
    `<label class="f check"><input type="checkbox" name="round" \${st.round ? 'checked' : ''}> <span>Beträge runden: ganze Euro statt Cent</span></label>
      <label class="f check"><input type="checkbox" name="widgetHide" \${st.widgetHide !== false ? 'checked' : ''}> <span>Widget: Beträge auf dem Startbildschirm verbergen</span></label>`, 'Widget-Einstellung');
  js = rep(js, "round: f.round === 'on', viewChosen: true };", "round: f.round === 'on', widgetHide: f.widgetHide === 'on', viewChosen: true };", 'Widget-Einstellung speichern');
}
// App-Update (nur in der App): fragt beim Öffnen höchstens stündlich die GitHub-Freigabe „app“ ab.
// Ist dort ein neuerer Stand, erscheint unten ein Hinweis mit Link zur neuen APK bzw. IPA. Es wird nichts gesendet außer der Abfrage selbst.
const stand = (fs.readFileSync(path.join(out, 'index.html'), 'utf8').match(/app\.js\?v=([^"]+)/) || [])[1] || '';
js += `
// ---------- App-Update (nur in der App) ----------
const APP_STAND = '${stand}';
const UPD_KEY = 'centpilot.main.v1.update'; // Datei-Block ist oben schon zu, deshalb fester Name
async function appUpdateCheck() {
  try {
    const cap = window.Capacitor; if (!cap || !cap.getPlatform || cap.getPlatform() === 'web') return;
    let last = 0; try { last = +localStorage.getItem(UPD_KEY) || 0; } catch (e) { }
    if (!window.CP_UPDATE && Date.now() - last < 60 * 60e3) return;
    try { localStorage.setItem(UPD_KEY, String(Date.now())); } catch (e) { }
    const r = await fetch('https://api.github.com/repos/MrTdog1919/Toms-DIGITAL-SYSTEMS/releases/tags/app', { cache: 'no-store' });
    if (!r.ok) return; const d = await r.json();
    const m = /Stand:\\s*(\\S+)/.exec(d.body || ''); if (!m) return;
    const version = x => String(x).match(/^(\\d+)\\.(\\d+)\\.(\\d+)$/)?.slice(1).map(Number);
    const remote=version(m[1]), local=version(APP_STAND);
    if(!remote||!local) return;
    const i=remote.findIndex((v,i)=>v!==local[i]);
    if(i<0||remote[i]<local[i]) return;
    const ios = cap.getPlatform() === 'ios';
    const asset = (d.assets || []).find(a => ios ? /\\.ipa$/.test(a.name) : /\\.apk$/.test(a.name));
    window.CP_UPDATE = { url: asset ? asset.browser_download_url : d.html_url, ios };
    if (document.getElementById('updBar')) return;
    const el = document.createElement('a'); el.id = 'updBar'; el.className = 'updbar'; el.href = window.CP_UPDATE.url;
    el.textContent = ios ? '⬆︎ Neue App-Version · Datei laden, dann mit Sideloadly installieren' : '⬆︎ Neue App-Version da · Antippen zum Laden und Installieren';
    document.body.appendChild(el);
  } catch (e) { }
}
setTimeout(appUpdateCheck, 3000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') appUpdateCheck(); });
`;
fs.writeFileSync(path.join(out, 'app.js'), js);
fs.appendFileSync(path.join(out, 'app.css'), '\n/* App-Update-Hinweis */\n.updbar{position:fixed;left:12px;right:12px;bottom:calc(var(--safeB,0px) + 78px);z-index:70;display:block;padding:12px 16px;min-height:44px;border-radius:14px;background:#00A6E8;color:#fff;font-weight:650;text-decoration:none;box-shadow:0 6px 20px #0004}\n');
console.log('App-Inhalt gebaut: native/www (aus Haupt-App, Stand ' + stand + ')');
