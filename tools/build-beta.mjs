// Baut die öffentliche Beta (beta/app/) aus der Live-App im Hauptordner.
// Unterschiede: eigener Speicher, kein Server (kein Bankabruf, kein Gerätesync), Beispieldaten optional,
// Teilnahme-Hinweis beim Start, Feedback-Fenster. Aufruf: node tools/build-beta.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'beta', 'app');
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let n = 0;
function rep(src, a, b, label) {
  const i = src.indexOf(a);
  if (i < 0 || src.indexOf(a, i + 1) >= 0) throw new Error(`Patch "${label}" passt nicht (${i < 0 ? 'nicht gefunden' : 'mehrfach'}). Live-App hat sich geändert: Patch anpassen.`);
  n++; return src.slice(0, i) + b + src.slice(i + a.length);
}
function cut(src, from, to, b, label) {
  const i = src.indexOf(from), j = src.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error(`Patch "${label}" passt nicht.`);
  n++; return src.slice(0, i) + b + src.slice(j);
}

// ---------- app.js ----------
let js = read('app.js');
const ver = (js.match(/MoneyPilot v(\d+\.\d+(?:\.\d+)?)/) || [])[1] || '?';
js = rep(js, js.split('\n')[0], '/* MoneyPilot BETA – Daten bleiben im Browser des Nutzers. Kein Server, kein Bankabruf, kein Gerätesync. Erzeugt von tools/build-beta.mjs, nicht von Hand ändern. */', 'Kopf');
js = rep(js, "const KEY = 'moneypilot.v1';", `const KEY = 'moneypilot.beta.v1';\nconst CFG = Object.assign({}, window.MP_BETA, { version: '${ver}' });`, 'Speicher');
js = rep(js, "if (S.demo) { const tok = S.sync && S.sync.token; S = MP.emptyState(); S.welcome = true; if (tok) S.sync = { token: tok }; saveLocal(); }",
  "delete S.sync; delete S.syncStatus;", 'Demo-Reset');
// Beispieldaten auf den aktuellen Monat schieben
js = rep(js, "let applying = false;", `let applying = false;
function demoData() {
  const s = MP.demoState(); const today = MP.localToday();
  const [ty, tm] = today.split('-').map(Number); const k = (ty - 2026) * 12 + (tm - 11);
  const sh = d => d ? MP.addMonths(d, k) : d;
  s.settings.startDate = sh(s.settings.startDate); s.settings.testDate = '';
  (s.recurring || []).forEach(r => { r.first = sh(r.first); r.cancelled = sh(r.cancelled); });
  (s.incomes || []).forEach(r => { r.first = sh(r.first); r.end = sh(r.end); });
  (s.debts || []).forEach(d => { d.firstRate = sh(d.firstRate); });
  s.tx.forEach(t => { t.date = sh(t.date); }); s.tx = s.tx.filter(t => t.date <= today);
  s.demo = true; s.welcome = false; s.betaOk = true; return s;
}`, 'Demo-Daten');
// Banner auf "Heute": Beispieldaten-Hinweis bzw. Feedback-Erinnerung
js = rep(js, "$('#view').innerHTML = fn(sub);", "$('#view').innerHTML = ((VIEWS[v] ? v : 'heute') === 'heute' ? betaBanner() : '') + fn(sub);", 'Banner');
js = rep(js, "function refresh() {", `function betaBanner() {
  if (S.demo) return '<div class="card beta-note"><b>Du siehst Beispieldaten.</b> <span class="small">Alles erfunden. Probier ruhig alles aus.</span><div class="acts"><button class="btn" data-act="betaOwn">Mit eigenen Daten starten</button></div></div>';
  const days = S.betaSince ? (Date.now() - S.betaSince) / 864e5 : 0;
  if (!S.fbDone && days >= 7 && !(S.fbLater > Date.now())) return '<div class="card beta-note"><b>Kurzes Feedback? 🙏</b> <span class="small">Du nutzt die Beta seit einer Woche. 5 Fragen, 2 Minuten.</span><div class="acts"><button class="btn" data-act="fbOpen">Feedback geben</button><button class="btn sec" data-act="fbLater">Später</button></div></div>';
  return '';
}
function refresh() {`, 'Banner-Funktion');
// Mehr → Bank-Seite: Hinweis statt Sync
js = cut(js, "  if (sub === 'bank') {", "  if (sub === 'daten') {", `  if (sub === 'bank') {
    return \`<a href="#mehr" class="small" style="color:var(--accInk);text-decoration:none">‹ Mehr</a><h1>Bankabruf & Sync</h1>
    <div class="card"><p><b>In der Beta ausgeschaltet.</b></p><p class="small mut">Die Beta sendet keine Daten an einen Server. Eigene Umsätze kannst du per Hand eintragen (+) oder als CSV-Datei aus deinem Online-Banking laden (<a href="#import">Import</a>).</p><p class="small mut">Automatischer Bankabruf und Abgleich zwischen Geräten sind für eine spätere Version geplant.</p></div>\`;
  }
  if (sub === 'beta') {
    return \`<a href="#mehr" class="small" style="color:var(--accInk);text-decoration:none">‹ Mehr</a><h1>Über die Beta</h1>
    <div class="card"><p><b>MoneyPilot Beta \${esc(CFG.version || '')}</b></p><p class="small mut">Testversion. Kostenlos. Fehler sind möglich. Deine Daten bleiben nur in diesem Browser auf diesem Gerät: Bitte regelmäßig ein Backup speichern (Mehr → Daten).</p></div>
    <div class="list"><a class="li" href="../bedingungen.html"><span class="main"><span class="t">Teilnahmebedingungen</span></span><span aria-hidden="true">›</span></a><a class="li" href="../datenschutz.html"><span class="main"><span class="t">Datenschutz</span></span><span aria-hidden="true">›</span></a><a class="li" href="../impressum.html"><span class="main"><span class="t">Impressum & Kontakt</span></span><span aria-hidden="true">›</span></a><a class="li" href="../"><span class="main"><span class="t">Beta-Startseite</span><span class="s">Installieren auf iPhone und Android</span></span><span aria-hidden="true">›</span></a></div>\`;
  }
`, 'Bank-Seite');
js = rep(js, "['bank', 'Sync & Bankabruf', S.sync && S.sync.token ? `Geräte verbunden · ${(S.syncStatus || []).length} Bank(en)` : 'iPhone + PC verbinden, Umsätze holen'], ['daten', 'Daten', 'Backup, neu starten']];",
  "['daten', 'Daten', 'Backup, neu starten'], ['bank', 'Bankabruf & Sync', 'In der Beta aus'], ['beta', 'Über die Beta', 'Bedingungen, Datenschutz, Kontakt']];", 'Mehr-Liste');
js = rep(js, "return `<h1>Mehr</h1><div class=\"list\">", "return `<h1>Mehr</h1><button class=\"btn full\" data-act=\"fbOpen\" style=\"margin-bottom:12px\">💬 Feedback zur Beta geben</button><div class=\"list\">", 'Feedback-Knopf');
js = rep(js, "<p class=\"note\">MoneyPilot v" + ver + " · ${S.sync && S.sync.token ? 'Gerätesync an' : 'Daten nur auf diesem Gerät'}</p>`;",
  "<p class=\"note\">MoneyPilot Beta ${esc(CFG.version || '')} · Daten nur auf diesem Gerät · nichts wird gesendet</p>`;", 'Versionszeile');
// Daten-Seite: Beispieldaten anschauen
js = rep(js, "      <div class=\"acts\" id=\"resetActs\"><button class=\"btn sec\" data-act=\"resetAsk\">Neu einrichten</button></div></div>`;",
  "      <div class=\"acts\" id=\"resetActs\"><button class=\"btn sec\" data-act=\"resetAsk\">Neu einrichten</button></div></div>\n    ${S.demo ? '' : '<div class=\"card\"><p><b>Beispieldaten ansehen</b></p><p class=\"mut small\">Zeigt erfundene Daten. Deine eigenen Daten werden dabei ersetzt, also vorher ein Backup speichern.</p><div class=\"acts\"><button class=\"btn sec\" data-act=\"demoAsk\">Beispieldaten laden</button></div></div>'}`;", 'Daten-Seite');
// Aktionen
js = rep(js, "    if (a === 'resetNo') route();", `    if (a === 'resetNo') route();
    if (a === 'betaOwn') { setupSheet(); return; }
    if (a === 'demoAsk') { S = demoData(); S.betaSince = S.betaSince || Date.now(); refresh(); location.hash = '#heute'; toast('Beispieldaten geladen'); return; }
    if (a === 'fbOpen') { feedbackSheet(); return; }
    if (a === 'fbLater') { S.fbLater = Date.now() + 3 * 864e5; refresh(); return; }`, 'Aktionen');
js = rep(js, "    $('#tokForm').onsubmit = async e =>", "    if ($('#tokForm')) $('#tokForm').onsubmit = async e =>", 'Bank-Formular');
js = rep(js, "      if (S.demo) S.demo = false;", "      if (S.demo) { toast('Bitte zuerst mit eigenen Daten starten (Heute → Mit eigenen Daten starten).'); return; }", 'Import in Demo');
// Server-Teil entfernen
js = cut(js, "// ---------- Bankabruf (Server: Supabase Edge Function \"mp-sync\") ----------", "// ---------- Ersteinrichtung ----------", `// ---------- Beta: kein Server, kein Bankabruf, kein Gerätesync ----------
async function api() { throw new Error('In der Beta nicht verfügbar.'); }
async function syncStatus() { }
async function pull() { return 0; }
function schedulePush() { }
async function pushNow() { }
async function pollCloud() { return false; }
function syncInfoText() { return 'In der Beta aus.'; }
async function boot() { }

// ---------- Feedback (wird nicht automatisch gesendet) ----------
function feedbackSheet() {
  const q = (name, label, opts) => \`<fieldset class="f fb"><legend>\${label}</legend><div class="fbopts">\${opts.map(o => \`<label><input type="radio" name="\${name}" value="\${esc(o)}"><span>\${esc(o)}</span></label>\`).join('')}</div></fieldset>\`;
  openSheet(\`<h2>Feedback zur Beta</h2>
    <p class="small mut">Nichts wird automatisch gesendet. Am Ende entsteht ein Text, den du selbst teilst.</p>
    <form id="fbForm">
      \${q('use', 'Wie oft hast du MoneyPilot genutzt?', ['Täglich', 'Mehrmals pro Woche', 'Selten', 'Kaum'])}
      \${q('help', 'Hilft dir MoneyPilot, den Überblick zu behalten? (1 = gar nicht, 5 = sehr)', ['1', '2', '3', '4', '5'])}
      <label class="f"><span>Was war gut?</span><textarea name="good" rows="2"></textarea></label>
      <label class="f"><span>Was hat genervt oder gefehlt?</span><textarea name="bad" rows="2"></textarea></label>
      \${q('pay', 'Was wäre dir die fertige App wert?', ['Nichts', 'Einmalig bis 15 €', 'Einmalig 15–30 €', 'Abo bis 3 €/Monat', 'Abo 3–5 €/Monat'])}
      \${q('adhs', 'Hast du ADHS oder ähnliche Schwierigkeiten mit Struktur? (freiwillig)', ['Ja', 'Vermutlich', 'Nein', 'Keine Angabe'])}
      <button class="btn full">Text erstellen</button>
    </form>\`, root => {
    root.querySelector('#fbForm').onsubmit = e => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      const dev = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone/iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer';
      const txt = [\`MoneyPilot Beta \${CFG.version || ''} – Feedback\`, \`Nutzung: \${f.use || '-'}\`, \`Hilft beim Überblick (1–5): \${f.help || '-'}\`, \`Gut: \${(f.good || '-').trim()}\`, \`Genervt/gefehlt: \${(f.bad || '-').trim()}\`, \`Wert: \${f.pay || '-'}\`, \`ADHS: \${f.adhs || '-'}\`, \`Gerät: \${dev}\`].join('\\n');
      S.fbDone = true; save();
      const mail = CFG.email ? \`mailto:\${encodeURIComponent(CFG.email)}?subject=\${encodeURIComponent('MoneyPilot Beta Feedback')}&body=\${encodeURIComponent(txt)}\` : '';
      openSheet(\`<h2>Danke! 🙌</h2><p class="small mut">Schick den Text an die Person, die dich eingeladen hat\${CFG.email ? ' oder per E-Mail' : ''}.</p>
        <textarea id="fbTxt" rows="9" readonly style="width:100%">\${esc(txt)}</textarea>
        <div class="acts" style="flex-direction:column">\${navigator.share ? '<button class="btn" data-w="share">Teilen (WhatsApp, Mail …)</button>' : ''}<button class="btn sec" data-w="copy">Text kopieren</button>\${mail ? \`<a class="btn sec" style="text-align:center" href="\${mail}">Per E-Mail senden</a>\` : ''}\${CFG.feedbackUrl ? \`<a class="btn sec" style="text-align:center" href="\${esc(CFG.feedbackUrl)}" target="_blank" rel="noopener">Ausführlicher Fragebogen</a>\` : ''}</div>\`, r2 => {
        const sh = r2.querySelector('[data-w=share]'); if (sh) sh.onclick = () => navigator.share({ title: 'MoneyPilot Feedback', text: txt }).catch(() => { });
        r2.querySelector('[data-w=copy]').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Kopiert ✓'); } catch (err) { const t = r2.querySelector('#fbTxt'); t.select(); toast('Bitte markierten Text kopieren'); } };
      });
    };
  });
}

`, 'Server-Teil');
// Willkommen: Teilnahme bestätigen, Beispieldaten oder eigene Daten
js = cut(js, "function welcome() {", "function setupSheet() {", `function welcome() {
  openSheet(\`<h2>Willkommen zur MoneyPilot Beta 👋</h2>
    <p>Dein Geld auf einen Blick, ohne Tabellen:</p>
    <ul class="small"><li><b>Tagesbudget:</b> so viel kannst du heute ausgeben.</li><li><b>Kaufcheck:</b> Ja, Knapp oder Nein in Sekunden.</li><li><b>Zu erledigen:</b> nur das, was wirklich ansteht.</li></ul>
    <div class="card small"><b>Kurz vorab:</b> Das ist eine kostenlose Testversion. Deine Daten bleiben nur auf diesem Gerät, nichts wird gesendet. Kein Bankabruf: Du trägst selbst ein oder lädst eine CSV-Datei. Keine Finanz- oder Therapieberatung.</div>
    <label class="chk"><input type="checkbox" id="betaOk"> <span>Ich habe die <a href="../bedingungen.html" target="_blank">Teilnahmebedingungen</a> und den <a href="../datenschutz.html" target="_blank">Datenschutzhinweis</a> gelesen und bin einverstanden.</span></label>
    <div class="acts" style="flex-direction:column"><button class="btn" data-w="setup" disabled>Mit eigenen Daten starten</button><button class="btn sec" data-w="demo" disabled>Erst mit Beispieldaten umschauen</button></div>\`, root => {
    const ok = root.querySelector('#betaOk'); const bs = root.querySelectorAll('[data-w]');
    ok.onchange = () => bs.forEach(b => { b.disabled = !ok.checked; });
    root.querySelector('[data-w=setup]').onclick = () => { S.betaOk = true; setupSheet(); };
    root.querySelector('[data-w=demo]').onclick = () => { S = demoData(); S.betaSince = Date.now(); saveLocal(); closeSheet(); location.hash = '#heute'; route(); };
  });
}
`, 'Willkommen');
js = rep(js, "      const keep = { categories: S.categories, rules: S.rules, goals: S.goals || [], sync: S.sync && S.sync.token ? { token: S.sync.token } : undefined, syncStatus: S.syncStatus };\n      S = { ...MP.emptyState(), ...keep, cloudVer: S.cloudVer, resetAt: Date.now() };",
  "      const keep = S.demo ? { goals: [] } : { categories: S.categories, rules: S.rules, goals: S.goals || [] };\n      const beta = { betaOk: true, betaSince: S.betaSince || Date.now(), fbDone: S.fbDone, fbLater: S.fbLater };\n      S = { ...MP.emptyState(), ...keep, ...beta, resetAt: Date.now() };", 'Setup');
js = rep(js, "if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });",
  "if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { });", 'SW');
if (/supabase|SYNC_URL|x-mp-token/i.test(js)) throw new Error('Server-Reste in der Beta gefunden.');
fs.writeFileSync(path.join(out, 'app.js'), js);

// ---------- index.html ----------
let html = read('index.html');
html = rep(html, '<title>MoneyPilot</title>', '<title>MoneyPilot Beta</title>\n<meta name="robots" content="noindex">', 'Titel');
html = rep(html, /<meta name="description" content="[^"]*">/.exec(html)[0], '<meta name="description" content="MoneyPilot Beta – Geld im Griff, ADHS-freundlich. Daten bleiben auf deinem Gerät.">', 'Beschreibung');
html = rep(html, '<span id="demoTag" class="tag" hidden>Beispieldaten</span>', '<span class="tag beta">Beta</span><span id="demoTag" class="tag" hidden>Beispieldaten</span>', 'Beta-Tag');
html = rep(html, '<script src="core.js', `<script src="../config.js?v=${ver}"></script>\n<script src="core.js`, 'Config');
fs.writeFileSync(path.join(out, 'index.html'), html);

// ---------- Rest ----------
fs.writeFileSync(path.join(out, 'core.js'), read('core.js'));
fs.writeFileSync(path.join(out, 'app.css'), read('app.css') + `
/* Beta */
.tag.beta{background:var(--acc);color:#fff}
.tag.beta+.tag{margin-left:6px}
.beta-note{border-left:4px solid var(--acc,#00A6E8)}
.chk{display:flex;gap:10px;align-items:flex-start;margin:12px 0;font-size:.92rem}
.chk input{width:22px;height:22px;flex:none;margin-top:2px}
.fb{border:0;padding:0;margin:0 0 12px}
.fb legend{font-weight:600;margin-bottom:6px;font-size:.95rem}
.fbopts{display:flex;flex-wrap:wrap;gap:6px}
.fbopts label{position:relative}
.fbopts input{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
.fbopts span{display:inline-block;padding:8px 12px;border-radius:999px;border:1px solid var(--line,#263445);cursor:pointer;font-size:.9rem}
.fbopts input:checked+span{background:var(--acc,#00A6E8);color:#fff;border-color:transparent}
.fbopts input:focus-visible+span{outline:2px solid var(--acc,#00A6E8);outline-offset:2px}
textarea{font:inherit}
`);
const m = JSON.parse(read('manifest.webmanifest'));
Object.assign(m, { name: 'MoneyPilot Beta', short_name: 'MoneyPilot β', start_url: './#heute', scope: './', id: './' });
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(m, null, 2) + '\n');
let sw = read('sw.js');
sw = sw.replace(/const V = '[^']*';/, `const V = 'mp-beta-v${ver}';`).replace("'icons/icon-512.png']", "'icons/icon-512.png', '../config.js']");
if (!sw.includes('mp-beta-v') || !sw.includes('../config.js')) throw new Error('sw.js-Patch passt nicht.');
fs.writeFileSync(path.join(out, 'sw.js'), sw);
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(out, 'icons', f));
console.log(`Beta gebaut aus Live-Version v${ver}: ${n} Änderungen → beta/app/`);
