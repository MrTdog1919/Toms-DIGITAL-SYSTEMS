// Titelbild als Hintergrund der Heute-Seite (Planen/Life OS, Dev): node tests/titelbild-test.js http://localhost:8000/dev/ [localStorage-Key] [Bildpfad] [Screenshot-Ordner]
// Prüft: Bild unter „Optionen“ wählen → füllt die ganze Heute-Seite (cover, fest), kein Schleier/keine Transparenz über Text,
// Texte stehen auf deckenden Flächen, andere Bereiche ohne Bild, Entfernen geht, keine JS-Fehler, keine fremden Server. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
const SHOTS = process.argv[5] || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
// Testbild ohne Zusatzpakete: kleines PNG (Farbverlauf) per Browser-Canvas erzeugen, wenn kein Pfad angegeben ist
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const fremd = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, r => { fremd.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.reload(); await p.waitForTimeout(500);
  let bild = process.argv[4];
  if (!bild) {
    const b64 = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 600, 400); gr.addColorStop(0, '#f6b73c'); gr.addColorStop(1, '#2a6fdb'); g.fillStyle = gr; g.fillRect(0, 0, 600, 400); return c.toDataURL('image/png').split(',')[1]; });
    bild = path.join(os.tmpdir(), 'cp-titelbild-test.png'); fs.writeFileSync(bild, Buffer.from(b64, 'base64'));
  }
  await p.click('.tabs a[data-v=planen]'); await p.waitForTimeout(1500);
  const fr = p.frameLocator('iframe.lo-frame');
  await fr.locator('#f-title, #hero h1').first().waitFor();
  await fr.locator('nav.tabs a[data-tab=mehr]').click(); await p.waitForTimeout(300);
  ok(await fr.locator('text=Titelbild für „Heute“').count() === 1, 'Optionen: Abschnitt „Titelbild für Heute“ vorhanden');
  await fr.locator('input[type=file][aria-label="Bild wählen"]').setInputFiles(bild); await p.waitForTimeout(800);
  ok(await fr.locator('.thumb').count() === 1, 'Bild gewählt: Vorschau sichtbar');
  ok(await fr.locator('html.bgimg').count() === 0, 'Optionen selbst ohne Hintergrundbild');
  await fr.locator('nav.tabs a[data-tab=heute]').click(); await p.waitForTimeout(500);
  const r = await fr.locator('html').evaluate(() => {
    const bg = document.getElementById('bgimg'), cs = bg && getComputedStyle(bg), rc = bg && bg.getBoundingClientRect();
    const hero = document.getElementById('hero'), before = getComputedStyle(hero, '::before');
    const op = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; };
    const texte = [...document.querySelectorAll('#hero h1, #hero p, main h2, main .item .t, main > p.muted')];
    const flaechen = [document.querySelector('#hero .top'), ...document.querySelectorAll('main h2, main .item, .week button, main > p.muted')].filter(Boolean);
    return { on: document.documentElement.classList.contains('bgimg'), img: cs && cs.backgroundImage.startsWith('url("data:image/'), size: cs && cs.backgroundSize, pos: cs && cs.position,
      cover: rc && rc.width >= innerWidth - 1 && rc.height >= innerHeight - 1, heroBg: getComputedStyle(hero).backgroundImage, overlay: before.content !== 'none' && before.content !== 'normal' ? before.background : '',
      minOp: Math.min(...texte.map(op)), n: texte.length, bgs: flaechen.map(e => getComputedStyle(e).backgroundColor) };
  });
  ok(r.on && r.img, 'Heute: Bild liegt als Hintergrund hinter der ganzen Seite');
  ok(r.size === 'cover' && r.pos === 'fixed' && r.cover, `Bild passt sich automatisch an (cover, füllt den Bildschirm): ${r.size}/${r.pos}`);
  ok(r.heroBg === 'none' && !r.overlay, 'Kein Schleier/Verlauf über Bild oder Text');
  ok(r.n > 3 && r.minOp === 1, `Texte nicht verblasst (Deckkraft ${r.minOp}, ${r.n} Texte geprüft)`);
  ok(r.bgs.length > 3 && r.bgs.every(c => alpha(c) === 1), 'Texte stehen auf deckenden Flächen' + (r.bgs.every(c => alpha(c) === 1) ? '' : ': ' + r.bgs.join(' ')));
  if (SHOTS) { await p.screenshot({ path: path.join(SHOTS, 'titelbild-heute-dunkel.png') }); await fr.locator('html').evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(200); await p.screenshot({ path: path.join(SHOTS, 'titelbild-heute-gescrollt.png') }); }
  await fr.locator('nav.tabs a[data-tab=aufgaben]').click(); await p.waitForTimeout(300);
  ok(await fr.locator('html.bgimg').count() === 0, 'Aufgaben: ohne Hintergrundbild');
  await fr.locator('nav.tabs a[data-tab=mehr]').click(); await p.waitForTimeout(300);
  await fr.locator('button:has-text("Entfernen")').click(); await p.waitForTimeout(300);
  await fr.locator('nav.tabs a[data-tab=heute]').click(); await p.waitForTimeout(300);
  ok(await fr.locator('html.bgimg').count() === 0, 'Entfernen: Heute wieder ohne Bild');
  ok(fremd.filter(u => !/supabase\.co/.test(u)).length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Titelbild ok');
  process.exit(fails ? 1 : 0);
})();
