// Synthetic iPhone companion test, no real model or account access.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const url=process.argv[2]||'http://localhost:18751/',key=process.argv[3]||'moneypilot.v1';
(async()=>{
  const browser=await chromium.launch();
  try{
    const ctx=await browser.newContext({...devices['iPhone SE'],reducedMotion:'reduce',serviceWorkers:'block'});
    let calls=0;
    await ctx.route(/^https?:\/\/(?!localhost)/,r=>{
      if(r.request().url().endsWith('/functions/v1/ki-chat')){
        const d=JSON.parse(r.request().postData()||'{}');
        if(d.check)return r.fulfill({json:{ok:true,ready:true,usedUsd:0,limitUsd:1}});
        calls++;return r.fulfill({json:{ok:true,reply:'Beispielantwort',actions:[],usage:{in:0,out:0},usedUsd:0,limitUsd:1}});
      }
      return r.abort();
    });
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);await page.waitForFunction(()=>typeof MP!=='undefined');
    await page.evaluate(k=>{const s=MP.demoState();s.welcome=false;s.demo=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;s.sync={token:'Test-only'};localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus');},key);
    await page.goto(url+'#ki');await page.reload();
    await page.waitForSelector('#kbEdit');
    assert.equal(await page.locator('.kb-card .kb-pet').count(),1);
    await page.click('#kbEdit');await page.waitForSelector('#kbForm');
    await page.fill('#kbForm [name=name]','Paw-Test');
    await page.selectOption('#kbForm [name=type]','roboter');
    await page.selectOption('#kbForm [name=color]','meer');
    assert.equal(await page.locator('.kb-preview svg').count(),1);
    await page.click('#kbRandom');
    assert.notEqual(await page.inputValue('#kbForm [name=type]'),'roboter');
    await page.selectOption('#kbForm [name=type]','roboter');
    await page.selectOption('#kbForm [name=color]','meer');
    await page.click('#kbForm button[type=submit]');
    await page.waitForFunction(()=>document.querySelector('.kb-card')?.textContent.includes('Paw-Test'));
    assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k+'.ki-buddy')).type,key),'roboter');
    await page.reload();await page.waitForSelector('#kbEdit');
    assert.match(await page.textContent('.kb-card'),/Paw-Test/);
    const anim=await page.locator('.kb-pet').first().evaluate(e=>getComputedStyle(e).animationName);
    assert.equal(anim,'none');
    await page.click('#kbEdit');await page.uncheck('#kbForm [name=enabled]');await page.click('#kbForm button[type=submit]');
    assert.equal(await page.locator('.kb-card .kb-pet').count(),0);
    assert.equal(calls,0,'customization must not call a model');
    assert.deepEqual(errors,[]);
    console.log('KI companion: local customization, preview, randomization, reload, reduced motion, opt-out and no model calls OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
