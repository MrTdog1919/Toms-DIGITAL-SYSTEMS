// Dev-only visual regression smoke test. All requests outside localhost blocked.
// node tests/design-preview-test.js http://localhost:8000/dev/
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const url = new URL(process.argv[2] || 'http://localhost:8000/dev/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Nur mit lokalem Testserver ausführen.');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    for (const [name, profile] of [
      ['iPhone SE', devices['iPhone SE']], ['iPhone 13', devices['iPhone 13']],
      ['Ultrawide', { viewport: { width: 2560, height: 1080 } }]
    ]) {
      const ctx = await b.newContext({ ...profile, colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' });
      await ctx.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(url.href);
      await p.evaluate(() => {
        const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true;
        s.betaSince = Date.now(); s.settings.viewChosen = true;
        localStorage.setItem('centpilot.dev.v1', JSON.stringify(s));
      });
      const open = async hash => {
        await p.evaluate(h => { location.hash = h; }, hash);
        await p.waitForTimeout(350);
      };
      for (const theme of [
        {theme:'dunkel'}, {theme:'hell'}, {theme:'dunkel', akzent:'salbei', kontrast:true, fs:'gross', ecken:'eckig', bewegung:true, mehrSpalten:'2'}
      ]) {
        await p.evaluate(g => localStorage.setItem('centpilot.dev.v1.geraet', JSON.stringify(g)), theme);
        await p.reload();
        await open('#heute');
        await p.locator('#homeGrid').waitFor();
        const nav = await p.locator('.tabs a').evaluateAll(nodes => nodes.map(n => [n.dataset.v, n.hidden]));
        assert.deepEqual(nav, ['heute','planen','ki','umsaetze','mehr'].map(n => [n,false]), name + ': fünf feste Plätze');
        assert.equal(await p.locator('.tabs .on').getAttribute('data-v'), 'heute');
        assert.equal(await p.locator('html').evaluate(x => x.classList.contains('kontrast')), !!theme.kontrast);
        assert.equal(await p.locator('html').getAttribute('data-akzent'), theme.akzent || null);
        assert.equal(await p.locator('html').getAttribute('data-theme'), theme.theme === 'hell' ? 'light' : 'dark');
        const colors = await p.locator('html').evaluate(h => [getComputedStyle(h).getPropertyValue('--bg').trim(), getComputedStyle(h).getPropertyValue('--accInk').trim()]);
        if (theme.theme === 'dunkel' && !theme.kontrast) assert.deepEqual(colors, ['#131a21','#8ee4f1']);
        const buy = p.locator('#price');
        await buy.fill('5');
        await p.locator('#verdict').waitFor();
        for (const hash of ['#heute','#mehr','#mehr/einstellungen','#mehr/smarthome']) {
          await open(hash);
          assert.equal(await p.locator('html').evaluate(x => x.scrollWidth > x.clientWidth + 1), false, name + ' overflow ' + hash);
          assert.ok(await p.locator('#view').evaluate(x => x.getBoundingClientRect().width <= 960.5), name + ' Lesebreite ' + hash);
        }
        assert.ok(await p.locator('.sh-command').innerText().then(x => x.includes('Demo')));
        assert.equal(await p.locator('[name=token]').count(), 1);
        await p.locator('[data-sh-id="light.beispiel_wohnzimmer"][data-sh-state="off"]').click();
        assert.ok(await p.locator('.sh-device').first().innerText().then(x => x.includes('Aus')));
      }
      assert.deepEqual(errors, [], name + ': keine JS-Fehler');
      await ctx.close();
      console.log('PASS ' + name + ': hell/dunkel, Salbei+Kontrast, feste Plätze, Layout, Kaufcheck, Smart Home Demo');
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
