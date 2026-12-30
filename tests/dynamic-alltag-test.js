// Synthetic touch navigation and motion matrix. No requests off the local server.
const {chromium, devices} = require('playwright');
const assert = require('node:assert/strict');
const root = new URL(process.argv[2] || 'http://localhost:8000/');
assert.ok(['127.0.0.1','localhost'].includes(root.hostname));
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
  try {
    const page=await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'no-preference'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===root.origin?r.continue():r.abort());
    await page.goto(root.href);
    await page.evaluate(()=>{
      const s=MP.demoState();
      s.demo=s.welcome=s.settings.calm=false;
      s.settings.viewChosen=true;
      localStorage.setItem('moneypilot.v1',JSON.stringify(s));
    });
    await page.reload();
    await page.waitForSelector('.basketLink');
    // Smart Home is deliberately optional: verify a fresh account has no quick switch,
    // then simulate a remembered configuration (no token, no actual network traffic).
    await page.tap('.basketLink');
    assert.equal(await page.locator('#daySwitch a[href="#mehr/smarthome"]').count(),0);
    await page.evaluate(()=>{
      localStorage.setItem('moneypilot.v1.sh-config',JSON.stringify({url:'https://home.example.invalid',entities:'light.test'}));
    });
    await page.goto(root.href+'#heute');
    await page.reload();
    await page.waitForSelector('.basketLink');
    const trace = ()=>{
      const original=Element.prototype.animate;
      window.timings=[];
      Element.prototype.animate=function(frames,options){
        if(this.id==='view') timings.push([options.duration,options.delay||0]);
        return original.call(this,frames,options);
      };
    };
    await page.evaluate(trace);
    const tap=async (selector,hash)=>{
      await page.tap(selector);
      await page.waitForFunction(h=>(location.hash||'#heute')===h,hash);
    };
    await tap('.basketLink','#mehr/einkauf');
    await tap('#daySwitch a[href="#mehr/smarthome"]','#mehr/smarthome');
    assert.equal(await page.getAttribute('.sh-status','data-mode'),'offline');
    await tap('#backBtn','#mehr/einkauf');
    assert.equal(await page.evaluate(()=>document.activeElement.hash),'#mehr/smarthome');
    await tap('#backBtn','#heute');
    assert.equal(await page.evaluate(()=>document.activeElement.hash),'#mehr/einkauf');
    assert.deepEqual(await page.evaluate(()=>timings),Array(4).fill([240,0]));
    await page.tap('.day-eye');
    assert.ok(await page.locator('.day-eye:focus[aria-pressed=true]').count());
    // Same-task changes must take effect without waiting for animationend.
    const burst=await page.evaluate(()=>{
      const start=performance.now();
      const hops=[];
      for(const link of ['.basketLink','.day-switch a[href="#mehr/smarthome"]','.tabs [data-v=heute]']){
        document.querySelector(link).click();
        hops.push(location.hash);
      }
      const active=document.querySelector('#view').getAnimations().length;
      timings.length=0;
      return {hops,active,ms:Math.round(performance.now()-start)};
    });
    assert.deepEqual(burst.hops,['#mehr/einkauf','#mehr/smarthome','#heute']);
    assert.ok(burst.active<=1);
    console.log('Immediate navigation',burst);
    await page.emulateMedia({reducedMotion:'reduce'});
    await tap('.tabs [data-v=umsaetze]','#umsaetze');
    assert.equal(await page.evaluate(()=>timings.length),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    for(const theme of ['hell','dunkel']) for(const large of [false,true]){
      await page.evaluate(({theme,large})=>{
        localStorage.setItem('moneypilot.v1.geraet',JSON.stringify({theme,akzent:large?'salbei':'blau',
          kontrast:large,fs:large?'gross':'normal',bewegung:large,anim:large?'aus':'dezent'}));
      },{theme,large});
      await page.reload();
      await page.waitForSelector('#daySwitch a');
      await page.evaluate(trace);
      for(const size of [320,390,393,1280]){
        await page.setViewportSize({width:size,height:size===320?568:852});
        await page.evaluate(()=>timings.length=0);
        for(const hash of ['#heute','#mehr/einkauf','#mehr/smarthome','#umsaetze','#planen/aufgaben']){
          const info=await page.evaluate(h=>{
            const link = [...document.querySelectorAll('.tabs a,.basketLink,.day-switch a')].find(a=>a.hash===h && a.offsetWidth);
            if(!link) throw new Error(location.hash+' → '+h);
            link.click();
            const bar=document.querySelector('.top-in');
            const links=[...document.querySelectorAll('.day-switch a,.day-apps a,.basketLink,.tabs a,.top-in button')].filter(a=>a.offsetWidth);
            return {overflow:document.documentElement.scrollWidth>innerWidth+1||bar.scrollWidth>bar.clientWidth+12,
              small:links.filter(a=>a.getBoundingClientRect().height<43.9||a.offsetWidth<44).map(a=>a.outerHTML.slice(0,80)),
              current:document.querySelectorAll('.tabs [aria-current=page]').length,
              duplicates:[...document.querySelectorAll('.day-switch a')].some(a=>a.hash===h),
              theme:document.documentElement.dataset.theme};
          },hash);
          assert.deepEqual(info,{overflow:false,small:[],current:1,duplicates:false,theme:theme==='hell'?'light':'dark'},JSON.stringify({size,theme,large,hash,info}));
        }
        assert.deepEqual(await page.evaluate(()=>timings),large?[]:Array(5).fill([150,0]));
        await page.evaluate(()=>document.querySelector('.tabs [data-v=umsaetze]').click());
        await page.waitForFunction(()=>location.hash==='#umsaetze');
        console.log('PASS',size,theme,large?'Kontrast/Groß/aus':'Standard/dezent');
      }
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})();
