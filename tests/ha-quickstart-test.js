const assert = require('node:assert/strict');
const HA = require('../smart-home.js');
const {chromium,devices} = require('playwright');
const app = new URL(process.argv[2] || 'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(app.hostname));
const base = 'https://home.example.invalid';
const link = HA.setupLink(base,app.href+'?ignored=yes#old');
assert.equal(link,app.href+'#mehr/smarthome?ha=https%3A%2F%2Fhome.example.invalid');
for (const value of ['http://bad.invalid','https://a:b@bad.invalid','https://bad.invalid/path',
  base+'?key=value',base+'#x',base+'/..',base+'\\@other.invalid',base+'%2F','https://127.1']) {
  assert.throws(()=>HA.setupLink(value,app.href));
}
for (const tail of ['&ha=x','&token=x','%23x','%3Fsecret','%']) {
  assert.throws(()=>HA.setupFromHash(new URL(link).hash+tail,app.origin));
}
assert.throws(()=>HA.setupFromHash(new URL(link).hash,base));
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try {
  const p=await browser.newPage({...devices['iPhone 13'],viewport:{width:393,height:852},serviceWorkers:'block',colorScheme:'light'});
  const calls=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}}));
  await p.route('**/*',r=>{
    const q=r.request(), u=new URL(q.url());
    if(u.origin===app.origin)return r.continue();
    if(u.origin!==base)return r.abort();
    const headers={'access-control-allow-origin':app.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,GET,OPTIONS'};
    if (q.method()==='OPTIONS')return r.fulfill({headers,status:204});
    calls.push([q.method(),u.pathname]);
    if (q.method()==='GET' && u.pathname==='/api/states/light.sample')
      return r.fulfill({headers,json:{entity_id:'light.sample',state:'off',attributes:{friendly_name:'Beispiellicht'}}});
    if (q.method()==='POST' && u.pathname==='/api/services/todo/get_items')
      return r.fulfill({headers,json:{service_response:{'todo.sample':{items:[]}}}});
    return r.abort();
  });
  await p.goto(app.href);
  await p.evaluate(()=>{
    const s=MP.demoState();s.demo=s.welcome=s.settings.calm=false;s.settings.viewChosen=true;
    localStorage.setItem('moneypilot.v1',JSON.stringify(s));
  });
  await p.reload();
  const finance=()=>p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
  const before=await finance();
  const click=s=>p.locator(s).first().tap();
  const shots=async name=>{
    if(!process.env.HA_SHOTS)return;
    await p.evaluate(()=>scrollTo(0,0));
    for (const colorScheme of ['light','dark']) {
      await p.emulateMedia({colorScheme});
      await p.waitForTimeout(300);
      await p.screenshot({path:process.env.HA_SHOTS+'/'+name+'-'+colorScheme+'.png'});
    }
  };
  await p.goto(link);
  await p.waitForSelector('#shAccept');
  assert.equal(p.url(),app.href+'#mehr/smarthome');
  assert.equal(await p.locator('[name=token]').count(),0);
  await shots('address');
  await click('#shAccept');
  assert.equal(await p.inputValue('[name=url]'),base);
  await p.fill('[name=entities]','camera.denied');
  await p.fill('[name=token]','synthetic-key');
  await click('#shCopy');
  assert.equal(await p.evaluate(()=>window.copied),link);
  await click('#shConnect button');
  assert.equal(await p.inputValue('[name=token]'),'');
  assert.deepEqual(calls,[]);
  await p.fill('[name=entities]','light.sample');
  await p.fill('[name=token]','synthetic-key');
  await p.check('[name=remember]');
  await click('#shConnect button');
  await p.waitForSelector('#shEnable');
  assert.equal(await p.isDisabled('[data-sh-state=on]'),true);
  await click('.tabs [data-v=heute]');
  await click('.day-orange');
  await p.waitForSelector('#shEnable');
  assert.deepEqual(calls,[['GET','/api/states/light.sample']]);
  await p.reload();
  await p.waitForSelector('#shConnect');
  assert.equal(await p.inputValue('[name=token]'),'');
  await shots('saved');
  await p.goto(HA.setupLink('https://other.example.invalid',app.href));
  await p.waitForSelector('.sh-note:not(:empty)');
  assert.equal(await p.inputValue('[name=url]'),base);
  await p.goto(app.href+'#mehr/einkauf');
  await p.click('#basketConnection summary');
  await p.fill('#basketConnect [name=url]',base);
  await p.fill('#basketConnect [name=token]','synthetic-key');
  await p.fill('#basketConnect [name=entity]','todo.sample');
  await click('#basketConnect button');
  await p.waitForSelector('#basketAllow:enabled');
  await click('.tabs [data-v=heute]');
  await click('.day-orange');
  assert.equal(await p.locator('#shConnect [name=token]').count(),0);
  assert.equal(await p.innerText('.sh-note'),'');
  await shots('shared');
  for(const width of [320,390,393]){
    await p.setViewportSize({width,height:852});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await click('#shConnect button');
  await p.waitForSelector('#shEnable');
  assert.equal(await p.isDisabled('[data-sh-state=on]'),true);
  assert.deepEqual(calls.slice(1),[['POST','/api/services/todo/get_items'],['GET','/api/states/light.sample']]);
  await click('#shDisconnect');
  assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage,history.state,location.href]).includes('synthetic-key')),false);
  assert.ok(before===await finance());
  assert.deepEqual(errors,[]);
  console.log('PASS address-only link, explicit consent, camera blocked, saved origin, session reuse, read only, no token persisted, finance unchanged, responsive');
 } finally { await browser.close(); }
})();
