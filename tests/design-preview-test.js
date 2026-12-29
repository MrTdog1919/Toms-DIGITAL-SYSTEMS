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
        if (theme.theme === 'dunkel' && !theme.kontrast) assert.deepEqual(colors, ['#111319','#bac7ff']);
        if (theme.theme === 'hell') assert.deepEqual(colors, ['#f4f4f7','#3e51a6']);
        const apps = p.locator('.day-apps a');
        assert.deepEqual(await apps.evaluateAll(nodes => nodes.map(n => n.hash)),
          ['#planen','#planen/aufgaben',...(beta ? ['#mehr/goals','#umsaetze'] : ['#mehr/goals','#ki'])]);
        assert.ok(await apps.evaluateAll(nodes => nodes.every(n => n.scrollWidth <= n.clientWidth + 1 &&
          n.offsetHeight >= 44 && n.querySelector('span').offsetHeight >= 32 && n.getAttribute('aria-label'))));
        if(beta && name==='iPhone SE' && theme.kontrast){
          // A wider platform font / translated build badge must not push
          // capture, search or settings outside the 320px toolbar.
          const stress=await p.addStyleTag({content:'.top-in>.tag.dev{min-width:76px!important;font-family:monospace!important}.top-in>b{font-family:monospace!important}'});
          assert.ok(await p.evaluate(()=>{const h=document.querySelector('.top-in');return h.scrollWidth<=h.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1&&['#addBtn','#searchBtn','#setBtn'].every(q=>{const r=document.querySelector(q).getBoundingClientRect();return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth+1;});}),'Beta with wide badge: no overflow or lost capture/search/settings');
          await stress.evaluate(e=>e.remove());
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
        assert.equal(await p.locator('.cp-quick .cp-home-link').count(),0, 'Unconfigured Smart Home stays optional');
        if (!beta) { assert.ok(await p.locator('a[href="#mehr/smarthome"]').first().evaluate(e=>e.getBoundingClientRect().height>=44)); }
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
