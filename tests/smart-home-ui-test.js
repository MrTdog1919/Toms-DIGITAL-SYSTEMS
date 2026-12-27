// Browser test: fake entities only, no external accounts or real device actions.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const URL = process.argv[2] || 'http://localhost:8000/';
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const ctx = await b.newContext({ ...devices['iPhone 13'], ...(process.env.HOME_SHOTS?{viewport:{width:393,height:852}}:{}), serviceWorkers: 'block' });
    await ctx.route('**/*supabase.co/**', r => r.abort());
    const p = await ctx.newPage(), errors = [], calls = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.accept());
    let state = 'off', color = [0,0,0];
    await ctx.route('https://home.example.invalid/**', async r => {
      const q = r.request(), path = new global.URL(q.url()).pathname;
      const headers = { 'access-control-allow-origin': new global.URL(URL).origin, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
      calls.push({ method: q.method(), path, token: q.headers().authorization, body: q.postData() });
      if (q.method() === 'POST') { state = path.endsWith('turn_on') ? 'on' : 'off'; if(q.postDataJSON().rgb_color)color=q.postDataJSON().rgb_color; return r.fulfill({ json: [], headers }); }
      return r.fulfill({ json: { entity_id: 'light.test', state, attributes: { friendly_name: 'Testlicht', supported_color_modes:['rgb'],rgb_color:color } }, headers });
    });
    await p.goto(URL);
    await p.evaluate(() => {
      const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
      localStorage.setItem('moneypilot.v1', JSON.stringify(s));
      localStorage.setItem('centpilot.dev.v1', JSON.stringify(s));
    });
    await p.goto(URL + '#mehr'); await p.reload();
    await p.locator('.cp-quick .cp-home-link').click();
    await p.waitForSelector('#view h1');
    await p.locator('#view h1', { hasText: 'Smart Home' }).waitFor();
    assert.equal(await p.locator('html').evaluate(x=>x.classList.contains('testmodus')),false,'normal main app, no finance test mode');
    assert.equal(await p.evaluate(()=>localStorage.getItem('centpilot.testmodus')),null);
    assert.equal(await p.locator('[data-sh-id]').count(),0,'no fake devices on main start');
    assert.equal(calls.length,0,'opening Smart Home does not contact HA');
    assert.equal(await p.locator('.sh-status').getAttribute('data-mode'),'offline');
    assert.equal(await p.locator('.sh-setup-help').evaluate(e=>e.open),false);
    assert.ok(await p.locator('#shConnect').evaluate(e=>e.compareDocumentPosition(document.querySelector('#shTryDemo')) & Node.DOCUMENT_POSITION_FOLLOWING));
    const financeBefore=await p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
    await p.locator('#shTryDemo').click();
    const light=p.locator('[data-level]').first();
    assert.equal(await light.inputValue(),'72');
    await light.press('ArrowRight');
    assert.equal(await light.inputValue(),'73');
    const fan=p.locator('[data-level]').last();
    assert.ok(await fan.isDisabled());
    await p.locator('[data-sh-id="fan.beispiel_luftreiniger"][data-sh-state="on"]').click();
    await fan.press('ArrowRight');
    assert.equal(await fan.inputValue(),'41');
    if(process.env.HOME_SHOTS){
      for(const colorScheme of ['light','dark']){
        await p.emulateMedia({colorScheme});
        await p.waitForTimeout(400);
        await p.evaluate(()=>window.scrollTo({top:document.querySelector('.sh-device').getBoundingClientRect().top+scrollY-80,behavior:'instant'}));
        await p.waitForTimeout(250);
        await p.screenshot({path:process.env.HOME_SHOTS+'/demo-'+colorScheme+'.png'});
      }
    }
    await p.locator('[data-sh-id="light.beispiel_wohnzimmer"][data-sh-state="off"]').click();
    assert.equal(calls.length, 0, 'demo does not contact HA');
    await p.locator('#shEndDemo').click();
    assert.equal(await p.locator('[data-sh-id]').count(),0);
    assert.equal(calls.length,0);
    assert.ok(await p.locator('details:has(#shConnect)').evaluate(e=>e.open));
    await p.locator('#shConnect [name=url]').fill('https://home.example.invalid');
    await p.locator('#shConnect [name=token]').fill('fake-token');
    await p.locator('#shConnect [name=entities]').fill('light.test');
    await p.locator('#shConnect [name=remember]').check();
    await p.locator('#shConnect button').click();
    await p.locator('#shEnable').waitFor();
    assert.equal(await p.locator('.sh-status').getAttribute('data-mode'),'live');
    assert.equal(await p.locator('.sh-device-state').innerText(),'Aus');
    assert.ok(await p.locator('.sh-session').evaluate(e=>e.compareDocumentPosition(document.querySelector('.sh-device')) & Node.DOCUMENT_POSITION_FOLLOWING));
    assert.equal(await p.locator('[data-sh-id="light.test"][data-sh-state=on]').isDisabled(), true);
    assert.deepEqual(calls.map(x => x.method), ['GET']);
    await p.locator('#shEnable').click();
    await p.locator('[data-sh-id="light.test"][data-sh-state=on]').click();
    await p.locator('[role=status]', { hasText: 'Gerätestatus bestätigt' }).waitFor();
    assert.deepEqual(calls.map(x => x.method), ['GET','GET','POST','GET']);
    assert.equal(calls[2].path, '/api/services/light/turn_on');
    assert.deepEqual(JSON.parse(calls[2].body), { entity_id: 'light.test' });
    assert.ok(calls.every(x => x.token === 'Bearer fake-token'));
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('fake-token') || JSON.stringify(sessionStorage).includes('fake-token')), false);
    await p.locator('[data-sh-extra-id="light.test"][data-sh-color="1"]').click();
    await p.locator('[role=status]', {hasText:'Gerätestatus bestätigt'}).waitFor();
    assert.deepEqual(JSON.parse(calls.filter(x=>x.method==='POST').at(-1).body),{entity_id:'light.test',rgb_color:[255,0,255]});
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('moneypilot.v1.sh-config')).entities),'light.test');
    await p.locator('#shDisconnect').click();
    await p.locator('details:has(#shConnect)').waitFor();
    assert.equal(await p.locator('[name=token]').inputValue(), '');
    assert.equal(await p.locator('[name=url]').inputValue(),'https://home.example.invalid');
    await p.locator('#shForget').click();
    assert.equal(await p.locator('[data-sh-id]').count(),0,'disconnect returns to offline, not demo');
    assert.equal(await p.evaluate(()=>localStorage.getItem('moneypilot.v1.sh-config')),null);
    assert.equal(await p.evaluate(()=>JSON.stringify(localStorage).includes('fake-token') || JSON.stringify(sessionStorage).includes('fake-token')),false);
    assert.equal(await p.evaluate(()=>localStorage.getItem('moneypilot.v1')),financeBefore,'main financial state unchanged');
    assert.equal(await p.evaluate(()=>localStorage.getItem('centpilot.testmodus')),null,'finance test mode never enabled');
    assert.deepEqual(errors, [], 'no JS errors');
    console.log('PASS Smart Home UI: normal main, initial offline, explicit demo, read-only, explicit writes, confirmed state, finance unchanged, no stored token');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
