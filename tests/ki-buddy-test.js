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
    assert.equal(await page.locator('.kb-card .kb-pawvi image[href="icons/pawvi.png"]').count(),1,'Original-Pawvi für frische Einrichtung');
    await page.waitForFunction(()=>document.querySelector('#kiState')?.textContent.includes('Diesen Monat'));
    assert.equal(await page.locator('.kb-compact').count(),1);
    assert.equal(await page.isHidden('#kcPreferences'),true,'settings collapsed by default');
    assert.equal(await page.getAttribute('#kcPrefsToggle','aria-expanded'),'false');
    assert.equal(await page.isVisible('#kcQ'),true,'composer is present immediately');
    await page.click('#kcPrefsToggle');
    assert.equal(await page.isVisible('#kcPreferences'),true);
    assert.equal(await page.isVisible('.kc-pref-link[href="#mehr/assistent"]'),true);
    await page.click('#kcPrivacy summary');
    assert.equal(await page.isVisible('#kcPrivacy p'),true);
    await page.click('#kcPrefsToggle');assert.equal(await page.isHidden('#kcPreferences'),true);
    assert.equal(await page.locator('#kcConnections[open]').count(),0,'mail/calendar collapsed by default');
    assert.equal(await page.locator('.kc-chips .pchip').count(),4);
    assert.equal(await page.locator('.kb-work').count(),0,'no empty work banner');
    for(const width of [320,393]){
      await page.setViewportSize({width,height:844});
      for(const colorScheme of ['light','dark']){
        await page.emulateMedia({colorScheme,reducedMotion:'reduce'});
        const layout=await page.evaluate(()=>{
          const card=document.querySelector('.kb-card'),art=card.querySelector('.kb-art');
          return {overflow:document.documentElement.scrollWidth>innerWidth+1,
            art:art.getBoundingClientRect().width,header:card.getBoundingClientRect().height,button:document.querySelector('#kbEdit').getBoundingClientRect().height,prefs:document.querySelector('#kcPrefsToggle').getBoundingClientRect().height,
            quick:[...document.querySelectorAll('.kc-chips .pchip')].every(x=>x.getBoundingClientRect().height>=44)};
        });
        assert.equal(layout.overflow,false,colorScheme+' '+width);
        assert.ok(layout.art>=44&&layout.header<=105&&layout.button>=44&&layout.prefs>=44&&layout.quick,'readable companion and touch targets');
      }
    }
    await page.setViewportSize({width:320,height:568});
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});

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
    // The async status response redraws the chat, replacing the SVG. Query
    // the current attached nodes in one browser operation, after readiness.
    // Test the actual blinking eyes as well as the pet, and a positive control
    // so a missing stylesheet/animation cannot make this check pass.
    await page.waitForFunction(()=>document.querySelector('#kiState')?.textContent.includes('Diesen Monat'));
    const motionIs=expected=>page.waitForFunction(expected=>{
      const card=document.querySelector('.kb-card[data-phase="bereit"]');
      const pet=card?.querySelector('.kb-pet'),eyes=card?.querySelector('.kb-eyes');
      if(!pet?.isConnected||!eyes?.isConnected||!pet.getBoundingClientRect().width)return false;
      return getComputedStyle(pet).animationName==='none'&&getComputedStyle(eyes).animationName===expected;
    },expected,{timeout:5000});
    assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),true);
    await motionIs('none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await motionIs('kbBlink');
    await page.emulateMedia({reducedMotion:'reduce'});
    await motionIs('none');
    await page.click('#kbEdit');await page.uncheck('#kbForm [name=enabled]');await page.click('#kbForm button[type=submit]');
    assert.equal(await page.locator('.kb-card .kb-pet').count(),0);
    assert.equal(calls,0,'customization must not call a model');
    assert.deepEqual(errors,[]);
    console.log('KI companion: local customization, preview, randomization, reload, reduced motion, opt-out and no model calls OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
