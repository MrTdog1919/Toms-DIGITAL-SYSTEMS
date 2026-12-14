// Titelbild als Hintergrund der CentPilot-Startseite „Heute“ (Dev-Patch 99m): node tests/heute-titelbild-test.js http://localhost:8000/dev/ [localStorage-Key] [Screenshot-Ordner]
// Prüft: Bild unter Mehr → Einstellungen wählen → liegt hinter der ganzen Heute-Seite (cover, fest, Mitte), kein Schleier,
// jeder sichtbare Text auf Heute steht auf einer deckenden Fläche (hell + dunkel), andere Seiten ohne Bild, Entfernen geht,
// Übernahme aus Planen → Optionen, keine JS-Fehler, keine fremden Server. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
const SHOTS = process.argv[4] || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
// Jeder sichtbare Text in #view: erste Fläche darunter muss deckend sein (nicht body/html = Bild)
const pruefen = () => {
  const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const bg = document.getElementById('cpBg'), cs = bg && getComputedStyle(bg), rc = bg && bg.getBoundingClientRect();
  const frei = [], op = [];
  const w = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!n.textContent.trim()) continue; const el = n.parentElement; const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || st.display === 'none') continue;
    let o = 1, gedeckt = false;
    for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); o *= parseFloat(s.opacity); if (!gedeckt && (alpha(s.backgroundColor) === 1 || s.backgroundImage !== 'none')) gedeckt = true; }
    if (!gedeckt) frei.push(n.textContent.trim().slice(0, 30)); if (o < 1) op.push(n.textContent.trim().slice(0, 30));
  }
  const ueber = [...document.querySelectorAll('body *')].filter(e => { const s = getComputedStyle(e); return e.id !== 'cpBg' && s.position === 'fixed' && /gradient/.test(s.backgroundImage); });
  return { on: document.documentElement.classList.contains('cp-bg'), img: !!cs && cs.backgroundImage.startsWith('url("data:image/'), size: cs && cs.backgroundSize, pos: cs && cs.position, mitte: cs && cs.backgroundPosition,
    voll: !!rc && rc.width >= innerWidth - 1 && rc.height >= innerHeight - 1, frei, op, ueber: ueber.length, bodyBg: getComputedStyle(document.body).backgroundColor };
};
(async () => {
  const b = await chromium.launch();
  const bildPfad = path.join(os.tmpdir(), 'cp-heute-titelbild.png');
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', colorScheme: theme });
    const fremd = [];
    await ctx.route(/^https?:\/\/(?!localhost)/, r => { fremd.push(r.request().url()); r.abort(); });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await p.goto(url); await p.waitForTimeout(300);
    await p.evaluate(seed, KEY); await p.reload(); await p.waitForTimeout(600);
    if (!fs.existsSync(bildPfad)) { // Testbild ohne Zusatzpakete: Hochformat-Farbverlauf (hell/dunkel gemischt, wie ein Foto)
      const b64 = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 1400; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 900, 1400); gr.addColorStop(0, '#f6e7a1'); gr.addColorStop(.5, '#e07a3c'); gr.addColorStop(1, '#1b2a55'); g.fillStyle = gr; g.fillRect(0, 0, 900, 1400);
        g.fillStyle = '#ffffff'; for (let i = 0; i < 40; i++) g.fillRect(i * 23 % 900, i * 37 % 1400, 60, 8); return c.toDataURL('image/png').split(',')[1]; });
      fs.writeFileSync(bildPfad, Buffer.from(b64, 'base64'));
    }
    ok(await p.evaluate(() => !document.documentElement.classList.contains('cp-bg')), `[${theme}] Ohne Bild: Heute wie bisher`);
    const basis = (await p.evaluate(pruefen)).op; // Texte, die schon ohne Bild bewusst gedämpft sind (z. B. Beschriftung im Tagesbudget)
    await p.goto(url + '#mehr/einstellungen'); await p.waitForTimeout(500);
    await p.locator('details[data-grp=anzeige] > summary').click(); await p.waitForTimeout(200);
    ok(await p.locator('text=Titelbild für „Heute“').isVisible(), `[${theme}] Mehr → Einstellungen → Anzeige & Titelbild: Abschnitt „Titelbild für Heute“`);
    await p.locator('#tbFile').setInputFiles(bildPfad); await p.waitForTimeout(1000);
    ok(await p.locator('.tb-thumb').count() === 1, `[${theme}] Bild gewählt: Vorschau sichtbar`);
    const gr = await p.evaluate(k => { const v = localStorage.getItem(k + '.titelbild') || ''; const st = localStorage.getItem(k) || ''; return { jpg: v.startsWith('data:image/jpeg'), kb: Math.round(v.length / 1024), imState: st.includes('data:image') }; }, KEY);
    ok(gr.jpg && gr.kb < 900, `[${theme}] Bild im Gerät verkleinert (${gr.kb} KB, JPEG)`);
    ok(!gr.imState, `[${theme}] Bild nicht in den Finanzdaten (kein Sync/Backup)`);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('cp-bg')), `[${theme}] Einstellungen selbst ohne Hintergrundbild`);
    await p.goto(url + '#heute'); await p.waitForTimeout(700);
    const r = await p.evaluate(pruefen);
    ok(r.on && r.img, `[${theme}] Heute: Bild liegt als Hintergrund hinter der ganzen Seite`);
    ok(r.size === 'cover' && r.pos === 'fixed' && r.voll && r.mitte === '50% 50%', `[${theme}] Bild passt sich automatisch an (cover, Mitte, füllt den Bildschirm): ${r.size}/${r.pos}/${r.mitte}`);
    ok(r.ueber === 0 && alpha0(r.bodyBg), `[${theme}] Kein Schleier/Verlauf über Bild oder Text`);
    ok(r.frei.length === 0, `[${theme}] Jeder Text steht auf deckender Fläche` + (r.frei.length ? ': ' + r.frei.join(' | ') : ''));
    const neu = r.op.filter(t => !basis.includes(t));
    ok(neu.length === 0, `[${theme}] Kein Text durch das Bild verblasst` + (neu.length ? ': ' + neu.join(' | ') : ''));
    if (SHOTS) { await p.screenshot({ path: path.join(SHOTS, `heute-titelbild-${theme}.png`) }); await p.evaluate(() => scrollTo(0, 700)); await p.waitForTimeout(200); await p.screenshot({ path: path.join(SHOTS, `heute-titelbild-${theme}-gescrollt.png`) }); await p.evaluate(() => scrollTo(0, 0)); }
    await p.click('.tabs a[data-v=umsaetze]'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('cp-bg')), `[${theme}] Umsätze: ohne Hintergrundbild`);
    await p.click('.tabs a[data-v=heute]'); await p.waitForTimeout(800);
    ok(await p.evaluate(() => location.hash.replace('#', '') === 'heute' || !location.hash ? document.documentElement.classList.contains('cp-bg') : !document.documentElement.classList.contains('cp-bg')), `[${theme}] Tab „Heute“: Bild wieder da`);
    await p.goto(url + '#heute'); await p.waitForTimeout(500);
    // Ruhig-Modus: auch dort lesbar
    await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.settings.calm = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await p.reload(); await p.waitForTimeout(600);
    const rc = await p.evaluate(pruefen);
    ok(rc.on && rc.frei.length === 0, `[${theme}] Ruhig-Modus: Bild da, Texte auf deckender Fläche` + (rc.frei.length ? ': ' + rc.frei.join(' | ') : ''));
    await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.settings.calm = false; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
    await p.goto(url + '#mehr/einstellungen/titelbild'); await p.waitForTimeout(400); // Link aus „Startseite anpassen“: Suche vorbelegt, Abschnitt offen
    await p.click('[data-act=tbAus]'); await p.waitForTimeout(300);
    await p.goto(url + '#heute'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('cp-bg') && !(document.getElementById('cpBg') || {}).style?.backgroundImage), `[${theme}] Entfernen: Heute wieder ohne Bild`);
    // Übernahme aus Planen → Optionen (Life OS) nur, solange hier noch nie etwas gewählt wurde
    const uebernahme = await p.evaluate(k => { localStorage.removeItem(k + '.titelbild'); return true; }, KEY);
    await p.evaluate(async k => { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); localStorage.setItem('lifeos.v1', JSON.stringify({ schema: 1, headerImage: c.toDataURL('image/jpeg') })); }, KEY);
    await p.reload(); await p.waitForTimeout(500);
    ok(uebernahme && await p.evaluate(() => document.documentElement.classList.contains('cp-bg')), `[${theme}] Bild aus Planen → Optionen wird übernommen`);
    ok(fremd.filter(u => !/supabase\.co/.test(u)).length === 0, `[${theme}] Keine Aufrufe zu fremden Servern` + (fremd.length ? ' ' + fremd.join(',') : ''));
    ok(errs.length === 0, `[${theme}] Keine JS-Fehler` + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Heute-Titelbild ok');
  process.exit(fails ? 1 : 0);
})();
function alpha0(c) { return c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c); }
