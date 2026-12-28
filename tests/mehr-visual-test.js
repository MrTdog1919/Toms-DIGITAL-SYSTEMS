// Mobile regression for the visual More menu; only synthetic local data.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://localhost:8000/';
const key = process.argv[3] || 'moneypilot.v1';
(async () => {
  const b = await chromium.launch();
  try {
    let links;
    for (const [width, height, theme] of [[320, 568, 'hell'], [393, 852, 'hell'], [393, 852, 'dunkel']]) {
      const p = await b.newPage({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
      await p.goto(url);
      await p.evaluate(([key, theme]) => {
        const s = MP.demoState();
        s.welcome = s.demo = s.settings.calm = false;
        s.betaOk = true;
        s.settings.viewChosen = true;
        localStorage.setItem(key, JSON.stringify(s));
        localStorage.setItem(key + '.geraet', JSON.stringify({ theme }));
        localStorage.setItem(key + '.logos', 'aus');
      }, [key, theme]);
      await p.goto(url + '#mehr');
      await p.reload();
      await p.waitForSelector('.mk-section');
      const result = await p.evaluate(() => ({
        groups: [...document.querySelectorAll('.mk-section h2')].map(e => e.textContent),
        links: [...document.querySelectorAll('.mk-section a')].map(a => a.getAttribute('href')),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        clipped: [...document.querySelectorAll('.mk-section .mkt b')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent),
        small: [...document.querySelectorAll('.mk-search,.mk-quick a,.mk-auch a')].filter(e => e.getBoundingClientRect().height < 43).map(e => e.textContent),
        theme: document.documentElement.dataset.theme
      }));
      assert.deepEqual(result.groups, ['Geld', 'Alltag', 'Wissen & Hilfe', 'Konto & Einstellungen']);
      assert.equal(result.theme, theme === 'hell' ? 'light' : 'dark');
      assert.equal(result.links.length, 21, 'all existing menu links remain available');
      assert.ok(!result.overflow, JSON.stringify(result));
      assert.equal(result.clipped.length, 0, JSON.stringify(result));
      assert.equal(result.small.length, 0, JSON.stringify(result));
      if (links) assert.deepEqual(result.links, links); else links = result.links;
      assert.equal(await p.locator('.mk-quick [href="#mehr/einkauf"]').count(), 1);
      await p.click('.mk-search');
      await p.fill('#gQ', 'Einstellungen');
      await p.waitForSelector('#gList a[href="#mehr/einstellungen"]');
      assert.equal(errors.length, 0, JSON.stringify(errors));
      console.log('PASS', width, theme, result.links.length, 'links', result.theme);
      await p.close();
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
