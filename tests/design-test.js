// Design-Prüfung (Dev): keine Tippfläche unter 40 px Höhe, keine Schrift unter 13 px – auf allen Hauptseiten (iPhone SE).
// node tests/design-test.js http://localhost:8000/dev/ centpilot.dev.v1   (nur Beispieldaten, alles Externe blockiert)
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*', r => /localhost|github\.io/.test(r.request().url()) ? r.continue() : r.abort());
  const p = await ctx.newPage(); await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.reload(); await p.waitForTimeout(800);
  let sumS = 0, sumT = 0;
  for (const h of ['#heute', '#umsaetze', '#ausblick', '#mehr', '#mehr/recurring', '#mehr/statistik', '#woche', '#ki', '#mehr/verbindungen', '#mehr/einstellungen']) {
    await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(500);
    const m = await p.evaluate(() => {
      const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      const d = e => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.parentElement && e.parentElement.className && typeof e.parentElement.className === 'string' ? ' <' + e.parentElement.className.split(' ')[0] : '');
      const small = [...document.querySelectorAll('#view button, #view a, #view summary, #view input, #view select, nav a, nav button')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); const lab = e.closest('label'); return r.height < 40 && !e.closest('p, li.small, .small, small') && !(lab && lab.getBoundingClientRect().height >= 40); }).map(e => d(e) + ' h=' + Math.round(e.getBoundingClientRect().height) + ' "' + (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 20) + '"');
      const tiny = {}; [...document.querySelectorAll('#view *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 13).forEach(e => { const k = d(e) + ' ' + getComputedStyle(e).fontSize; tiny[k] = (tiny[k] || 0) + 1; });
      return { small, tiny, h: document.documentElement.scrollHeight };
    });
    sumS += m.small.length; sumT += Object.values(m.tiny).reduce((a, x) => a + x, 0);
    console.log(`\n${h}  Höhe ${m.h}  kleineTasten ${m.small.length}  kleineSchrift ${Object.values(m.tiny).reduce((a, x) => a + x, 0)}`);
    m.small.slice(0, 12).forEach(x => console.log('  T ' + x));
    Object.entries(m.tiny).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, n]) => console.log(`  S ${n}× ${k}`));
  }
  console.log(`\nSUMME kleineTasten ${sumS} kleineSchrift ${sumT}`);
  await b.close();
  if (sumS || sumT) { console.log('FEHLER Design: zu kleine Tasten oder Schrift (siehe oben)'); process.exit(1); }
  console.log('Design ok');
})();
