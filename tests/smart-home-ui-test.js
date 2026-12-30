// Device controls retired from CentPilot. Legacy setup data stays intact,
// old links return to Mehr, and opening any view never contacts devices.
// All data is synthetic; no real service or network requests leave the local test origin.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const app=new URL(process.argv[2]||'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(app.hostname));
const key=app.pathname.endsWith('/dev/')?'centpilot.dev.v1':app.pathname.endsWith('/freund/')?'centpilot.freund.v1':'moneypilot.v1';
const beta=key==='centpilot.freund.v1';
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try {
  for(const [width,height,colorScheme] of [[320,568,'light'],[393,852,'dark'],[1280,900,'light']]){
   const c=await b.newContext(width<500?{...devices['iPhone 13'],viewport:{width,height},colorScheme,serviceWorkers:'block',reducedMotion:'reduce'}:{viewport:{width,height},colorScheme,serviceWorkers:'block',reducedMotion:'reduce'});
   const blocked=[], errors=[], sockets=[];
   c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
   await c.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin===app.origin)return r.continue();
     blocked.push([r.request().method(),u.origin,u.pathname]);return r.abort();
   });
   await c.routeWebSocket('**/*',ws=>{sockets.push(ws.url());ws.close();});
   const p=await c.newPage();
   await p.goto(app.href);
   await p.evaluate(k=>{
     const s=MP.demoState();
     s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;
     s.smartHomeSetup={v:1,mt:12345,enabled:true,url:'https://home.example.invalid',entities:['light.synthetic'],todo:'todo.synthetic',aliases:{'light.synthetic':'Testlampe'}};
     localStorage.setItem(k,JSON.stringify(s));
     localStorage.setItem(k+'.sh-config',JSON.stringify({url:'https://home.example.invalid',entities:'light.synthetic'}));
     localStorage.setItem(k+'.mehr',JSON.stringify({v5:true,v6:true,v7:true,order:['smarthome','einstellungen','recurring','einkauf'],hidden:[]}));
     localStorage.setItem(k+'.logos','aus');
   },key);
   await p.goto(app.href+'#heute');await p.reload();
   await p.waitForSelector('.day-apps');
   const worker=await p.evaluate(async()=>await (await fetch('sw.js')).text());
   assert.doesNotMatch(worker,/['"]smart-home\.js['"]/,'Device-control module no longer precached for offline use');
   assert.match(worker,/['"]shopping-list\.js['"]/,'List-only module is available offline');
   const saved=()=>p.evaluate(k=>({state:localStorage.getItem(k),config:localStorage.getItem(k+'.sh-config')}),key);
   const before=await saved();
   assert.equal(await p.locator('[data-home=houseLink]').getAttribute('href'),'#ausblick');
   const assertNoControls=async()=>{
    assert.equal(await p.locator('script[src*="smart-home.js"]').count(),0,'Device-control module must not be loaded');
    assert.equal(await p.evaluate(()=>typeof window.CPSmartHome),'undefined','No device-control API is exposed');
    assert.equal(await p.evaluate(()=>typeof window.CPShoppingList),'object','Only the list-specific integration is exposed');
    assert.equal(await p.locator('a[href*="smarthome"],[data-id=smarthome],[data-sh-id],[data-sh-state],[data-alexa-action],#shConnect,#shLogin,#shVoice,#shEnable,#shTryDemo').count(),0);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
   };
   await assertNoControls();
   for(const hash of ['#mehr','#mehr/einstellungen','#umsaetze','#planen/aufgaben',...(!beta?['#mehr/einkauf']:[])]){
    await p.goto(app.href+hash);
    await p.waitForFunction(h=>location.hash===h,hash);
    await assertNoControls();
   }
   for(const hash of ['#mehr/smarthome','#mehr/smarthome?voice=1','#mehr/smarthome?ha=https%3A%2F%2Fhome.example.invalid','#mehr/smarthome?ha=invalid%']){
    await p.goto(app.href+hash);
    await p.waitForFunction(()=>location.hash==='#mehr');
    await assertNoControls();
   }
   await p.reload();
   await p.waitForFunction(()=>location.hash==='#mehr');
   assert.equal(await p.locator('a[href="#mehr/einkauf"]').count(),beta?0:1);
   await p.fill('#mkQuery','Smart Home');
   await p.waitForSelector('#mkNoResults:visible');
   await p.fill('#mkQuery','');
   await p.click('#searchBtn');
   await p.fill('#gQ','Smart Home');
   assert.equal(await p.locator('#gList a[href*="smarthome"]').count(),0,'retired page absent from global search');
   await p.click('#sheet [data-close].btn');
   if(!beta){
    await p.goto(app.href+'#mehr/einkauf');
    await p.waitForSelector('#localBasketAdd');
    await p.waitForSelector('#basketConnection summary');
    await p.click('#basketConnection summary');
    assert.ok(await p.locator('#basketConnect [name=entity]').isVisible(),'existing manual list-only integration accessible');
    await assertNoControls();
   }
   assert.deepEqual(await saved(),before,'finance and old setup data unchanged');
   assert.deepEqual(blocked.filter(([,origin,path])=>origin.includes('home.example.invalid')||path.startsWith('/api/states')||path.startsWith('/api/services/')),[],'no device REST requests');
   assert.deepEqual(sockets,[],'no device socket or background polling');
   assert.deepEqual(errors,[]);
   console.log('PASS retired device UI '+width+' '+colorScheme+', legacy setup unchanged, shopping preserved, no device traffic');
   await c.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
