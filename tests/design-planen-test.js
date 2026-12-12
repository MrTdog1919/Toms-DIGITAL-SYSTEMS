// Design-Prüfung (Dev) im Bereich Planen (Life OS im iframe) und Baukasten: Tippflächen ≥ 40 px, Schrift ≥ 13 px.
// node tests/design-planen-test.js http://localhost:8000/dev/ centpilot.dev.v1
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
const fn = () => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const d = e => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.parentElement && typeof e.parentElement.className === 'string' && e.parentElement.className ? ' <' + e.parentElement.className.split(' ')[0] : '');
  const small = [...document.querySelectorAll('button, a, summary, input, select')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); const lab = e.closest('label'); return r.height < 40 && !e.closest('p, .small, small') && !(lab && lab.getBoundingClientRect().height >= 40) && e.type !== 'hidden'; }).map(e => d(e) + ' h=' + Math.round(e.getBoundingClientRect().height) + ' "' + (e.innerText || e.getAttribute('aria-label') || e.value || '').trim().slice(0, 18) + '"');
  const tiny = {}; [...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 13).forEach(e => { const k = d(e) + ' ' + getComputedStyle(e).fontSize; tiny[k] = (tiny[k] || 0) + 1; });
  return { small, tiny };
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*', r => /localhost|github\.io/.test(r.request().url()) ? r.continue() : r.abort());
  const p = await ctx.newPage(); await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); const st = LP.empty(); const h = MP.compute(s).now; LP.addEvent(st, { title: 'Arzt', date: h, start: '10:00', end: '11:00' }); LP.addTask(st, { title: 'Einkaufen', due: h, prio: 1 }); LP.addTask(st, { title: 'Steuer', due: null, prio: 2 }); localStorage.setItem('lifeos.v1', LP.serialize(st)); }, KEY);
  await p.goto(url + '#planen'); await p.waitForTimeout(1500);
  const fr = p.frames().find(f => /lifeos/.test(f.url()));
  let S = 0, T = 0;
  for (const tab of ['heute', 'aufgaben', 'mehr']) {
    await fr.evaluate(t => { const a = document.querySelector(`nav.tabs a[data-tab=${t}]`); if (a) a.click(); }, tab); await p.waitForTimeout(500);
    const m = await fr.evaluate(fn); S += m.small.length; const t = Object.values(m.tiny).reduce((a, x) => a + x, 0); T += t;
    console.log(`\nPlanen/${tab}  kleineTasten ${m.small.length}  kleineSchrift ${t}`);
    m.small.slice(0, 14).forEach(x => console.log('  T ' + x));
    Object.entries(m.tiny).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, n]) => console.log(`  S ${n}× ${k}`));
  }
  await p.goto(url + '#baukasten'); await p.waitForTimeout(600);
  const m = await p.evaluate(fn); S += m.small.length; const t = Object.values(m.tiny).reduce((a, x) => a + x, 0); T += t;
  console.log(`\n#baukasten  kleineTasten ${m.small.length}  kleineSchrift ${t}`); m.small.slice(0, 10).forEach(x => console.log('  T ' + x)); Object.entries(m.tiny).slice(0, 8).forEach(([k, n]) => console.log(`  S ${n}× ${k}`));
  console.log(`\nSUMME kleineTasten ${S} kleineSchrift ${T}`);
  await b.close();
  if (S || T) { console.log('FEHLER Design Planen: zu kleine Tasten oder Schrift'); process.exit(1); }
  console.log('Design Planen ok');
})();
