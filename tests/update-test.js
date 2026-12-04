// App-Update-Hinweis (nur App): node tests/update-test.js http://localhost:8000/native/www/
// Spielt die GitHub-Freigabe „app-dev“ nach. Ohne Capacitor (Web) erscheint nie ein Hinweis.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/native/www/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
async function run(platform, stand) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  let asked = 0;
  await ctx.route('https://api.github.com/**', r => { asked++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ body: 'Stand: ' + stand, html_url: 'https://github.com/x', assets: [{ name: 'CentPilot-Dev.apk', browser_download_url: 'https://example.invalid/CentPilot-Dev.apk' }, { name: 'CentPilot-Dev-unsigniert.ipa', browser_download_url: 'https://example.invalid/x.ipa' }] }) }); });
  if (platform) await ctx.addInitScript(p => { window.Capacitor = { getPlatform: () => p, isPluginAvailable: () => false }; }, platform);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(3800);
  const bar = await p.$('#updBar');
  const r = { asked, bar: !!bar, href: bar ? await bar.getAttribute('href') : '', errs };
  await b.close(); return r;
}
(async () => {
  let r = await run('android', '0.99.0-dev.209912312359');
  ok(r.bar && r.href.endsWith('.apk'), 'Android: Hinweis mit Link zur neuen APK');
  ok(!r.errs.length, 'Android: keine Fehler ' + r.errs.join(' | '));
  r = await run('ios', '0.99.0-dev.209912312359');
  ok(r.bar && r.href.endsWith('.ipa'), 'iPhone: Hinweis mit Link zur neuen IPA');
  r = await run('android', '0.1.0-dev.200001010000');
  ok(r.asked === 1 && !r.bar, 'Älterer Stand: kein Hinweis');
  r = await run(null, '0.99.0-dev.209912312359');
  ok(r.asked === 0 && !r.bar, 'Web-Version fragt nie nach App-Updates');
  process.exit(fails ? 1 : 0);
})();
