// Visual regression smoke test for the shared design across app versions. All requests outside localhost blocked.
// node tests/design-preview-test.js http://localhost:8000/dev/
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const url = new URL(process.argv[2] || 'http://localhost:8000/dev/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Nur mit lokalem Testserver ausführen.');
const dev = url.pathname.endsWith('/dev/'), beta = url.pathname.endsWith('/freund/');
const key = dev ? 'centpilot.dev.v1' : beta ? 'centpilot.freund.v1' : 'moneypilot.v1';
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    for (const [name, profile] of [
      ['iPhone SE', devices['iPhone SE']], ['iPhone 13', devices['iPhone 13']], ['iPhone 15 Pro', {...devices['iPhone 13'], viewport:{width:393,height:852}}],
      ['Ultrawide', { viewport: { width: 2560, height: 1080 } }]
    ]) {
      const ctx = await b.newContext({ ...profile, colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' });
      await ctx.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(url.href);
      await p.evaluate(k => {
        const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true;
        s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.calm = false;
        localStorage.setItem(k, JSON.stringify(s));
      }, key);
      const open = async hash => {
        await p.evaluate(h => { location.hash = h; }, hash);
        await p.waitForTimeout(350);
      };
      for (const theme of [
        {theme:'dunkel'}, {theme:'hell'}, {theme:'dunkel', akzent:'salbei', kontrast:true, fs:'gross', ecken:'eckig', bewegung:true, mehrSpalten:'2'}
      ]) {
        await p.evaluate(({k,g}) => localStorage.setItem(k + '.geraet', JSON.stringify(g)), {k:key,g:theme});
        await p.reload();
        await open('#heute');
        await p.locator('#homeGrid').waitFor();
        const nav = await p.locator('.tabs a').evaluateAll(nodes => nodes.map(n => [n.dataset.v, n.hidden]));
        assert.deepEqual(nav, ['heute','planen','ki','umsaetze','mehr'].map(n => [n,beta && n === 'ki']), name + ': fünf feste Plätze');
        assert.equal(await p.locator('.tabs .on').getAttribute('data-v'), 'heute');
        assert.equal(await p.locator('html').evaluate(x => x.classList.contains('kontrast')), !!theme.kontrast);
        assert.equal(await p.locator('html').getAttribute('data-akzent'), theme.akzent || null);
        assert.equal(await p.locator('html').getAttribute('data-theme'), theme.theme === 'hell' ? 'light' : 'dark');
        const colors = await p.locator('html').evaluate(h => [getComputedStyle(h).getPropertyValue('--bg').trim(), getComputedStyle(h).getPropertyValue('--accInk').trim()]);
        if (theme.theme === 'dunkel' && !theme.kontrast) assert.deepEqual(colors, ['#080f17','#7ce6ee']);
        // Studio: visible redesign while preserving the navigation, settings and data.
        assert.ok(await p.locator('.hero .big').count(), name + ' daily budget');
        if (await p.locator('.hero-konto').count()) {
          assert.ok(await p.locator('.hero .big').evaluate(e => e.compareDocumentPosition(document.querySelector('.hero-konto')) & Node.DOCUMENT_POSITION_FOLLOWING), name + ' daily budget before balance');
        }
        if (!theme.kontrast) {
          const studio = await p.locator('.hero').evaluate(e => ({background:getComputedStyle(e).backgroundImage, left:e.getBoundingClientRect().left}));
          assert.ok(studio.background.includes('gradient'), name + ' Studio finance card');
          assert.ok(studio.left > 0, name + ' separate finance card');
          const tab = await p.locator('.tabs a.on svg').evaluate(e => getComputedStyle(e).backgroundColor);
          assert.notEqual(tab, 'rgba(0, 0, 0, 0)', name + ' visible active tab');
        }
        const buy = p.locator('#price');
        await buy.fill('5');
        await p.locator('#verdict').waitFor();
        for (const hash of ['#heute','#mehr','#mehr/einstellungen', ...(!beta ? ['#mehr/smarthome'] : [])]) {
          await open(hash);
          assert.equal(await p.locator('html').evaluate(x => x.scrollWidth > x.clientWidth + 1), false, name + ' overflow ' + hash);
          assert.ok(await p.locator('#view').evaluate(x => x.getBoundingClientRect().width <= 960.5), name + ' Lesebreite ' + hash);
        }
        await open('#mehr');
        assert.equal(await p.locator('.cp-quick .cp-home-link').count(),dev||beta?0:1);
        if (!dev && !beta) { assert.ok(await p.locator('.cp-quick .cp-home-link').evaluate(e=>e.getBoundingClientRect().height>=44)); }
        if (!beta) await open('#mehr/smarthome');
        if (!dev && !beta) { assert.ok(await p.locator('.sh-command').innerText().then(x=>x.includes('Nicht verbunden'))); assert.equal(await p.locator('[data-sh-id]').count(),0); assert.equal(await p.locator('[name=token]').count(),1); }
        if (dev) {
          assert.ok(await p.locator('.sh-command').innerText().then(x => x.includes('Demo')));
          assert.equal(await p.locator('[name=token]').count(), 1);
          await p.locator('[data-sh-id="light.beispiel_wohnzimmer"][data-sh-state="off"]').click();
          assert.ok(await p.locator('.sh-device').first().innerText().then(x => x.includes('Aus')));
        }
      }
      assert.deepEqual(errors, [], name + ': keine JS-Fehler');
      await ctx.close();
      console.log('PASS ' + name + ': hell/dunkel, Salbei+Kontrast, feste Plätze, Layout, Kaufcheck, Smart Home Haupt-App offline, DEV-Demo, Beta ohne');
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
