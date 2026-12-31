// Independent product regression. All state is synthetic; no external calls.
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const path=require('node:path');
const url=new URL(process.argv[2]||'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
(async()=>{
 const b=await chromium.launch();
 try{
  for(const [width,height] of [[320,568],[393,852],[1280,900]]){
   const p=await b.newPage({...devices['iPhone 13'],viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
   const key='moneypilot.v1';
   await p.goto(url.href);
   await p.evaluate(k=>{
    const s=MP.demoState();s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;s.debts=[];
    localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus');
    const d=LP.empty();LP.addTask(d,{title:'Musteraufgabe',due:LP.localToday(),prio:1});localStorage.setItem('lifeos.v1',LP.serialize(d));
   },key);
   await p.reload();
   await p.waitForSelector('.cp-next-task');
   const finance=await p.evaluate(k=>localStorage.getItem(k),key);
   assert.match(await p.innerText('.cp-next-task'),/Musteraufgabe/);
   assert.equal(await p.getAttribute('.cp-next-task','href'),'#planen/aufgaben');
   assert.equal(await p.getAttribute('.tabs [data-v=heute]','aria-current'),'page');
   const inspect=async name=>{
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width);
     assert.equal(await p.locator('.tabs [aria-current=page]').count(),1,name+' current navigation');
     if(process.env.CP_PRO_SHOTS&&width===393){await p.waitForTimeout(350);await p.screenshot({path:path.join(process.env.CP_PRO_SHOTS,'cp-pro-after-'+name+'.png')});}
   };
   await inspect('heute');
   assert.ok(await p.locator('header #addBtn').isVisible(),'capture control belongs to header, not floating over content');
   const budgetOrder=await p.locator('.cp-budget').evaluate(e=>e.querySelector('.big').getBoundingClientRect().top<e.querySelector('.hero-konto').getBoundingClientRect().top);
   assert.ok(budgetOrder,'daily available amount takes visual priority over balance');
   assert.ok(await p.locator('.day-apps .pi svg').count()>=3,'consistent vector icons');
   assert.ok(await p.locator('#addBtn').evaluate(e=>e.getBoundingClientRect().height>=44&&getComputedStyle(e).position!=='fixed'));
   const purchase=p.locator('.cp-hero-action[data-arg=buy]');
   assert.ok(await purchase.isVisible(),'Kaufcheck is available from the financial hero');
   assert.ok(await purchase.evaluate(e=>e.getBoundingClientRect().height>=44));
   await purchase.click();await p.locator('#price').waitFor();
   await p.fill('#price','20');assert.ok(await p.locator('#verdict').isVisible());
   await p.fill('#price','');await p.evaluate(()=>scrollTo(0,0));
   await p.locator('#addBtn').click();await p.locator('#txForm').waitFor();
   await p.keyboard.press('Escape');assert.ok(await p.locator('#sheet').isHidden())
   await p.locator('.cp-next-task').click();
   await p.frameLocator('.lo-frame').getByText('Musteraufgabe',{exact:true}).first().waitFor();
   const frameFits=()=>p.evaluate(()=>{const a=document.querySelector('.top').getBoundingClientRect(),b=document.querySelector('.lo-frame').getBoundingClientRect(),c=document.querySelector('nav.tabs').getBoundingClientRect();return b.top>=a.bottom-1&&b.bottom<=c.top+1;});
   assert.ok(await frameFits(),'planner frame is outside both bars');
   await p.frameLocator('.lo-frame').locator('nav.tabs a[data-tab=aufgaben]').click();
   await inspect('planen');
   await p.goto(url.href+'#ki');
   await p.locator('.kc-local-actions').waitFor();
   assert.equal(await p.locator('.kc-chips .pchip').count(),0,'no disabled sample prompts instead of useful local paths');
   assert.equal(await p.isDisabled('#kcQ'),true);
   assert.equal(await p.isHidden('#kcForm'),true,'disconnected composer is not a redundant dead control');
   assert.equal(await p.locator('.kc-local-actions a').count(),3);
   await inspect('ki');
   if(width===393){
     assert.ok(await p.locator('.ki-work-rows').evaluate(e=>{
       const a=[...e.children].map(c=>c.getBoundingClientRect());
       return a.length===4&&Math.abs(a[0].top-a[1].top)<1&&Math.abs(a[2].top-a[3].top)<1&&a[0].top<a[2].top&&a.every(r=>r.height>=44&&r.right<=innerWidth);
     }),'four direct actions form two balanced rows');
     await p.locator('.ki-work-safety summary').click();
     assert.match(await p.locator('.ki-work-safety').innerText(),/nur bei sichtbarer App/);
   }

   await p.locator('.kc-local-actions a[href="#mehr/einkauf"]').click();
   await p.locator('#localBasketItem').waitFor();
   assert.match(await p.innerText('#localBasketProgress'),/0 offen/);
   await p.fill('#localBasketItem','Musterapfel');await p.locator('#localBasketAdd button').click();
   assert.match(await p.innerText('#localBasketProgress'),/1 offen/);
   await p.locator('[data-local-buy]').click();
   assert.match(await p.innerText('#localBasketProgress'),/1 erledigt/);
   await p.reload();assert.match(await p.innerText('#localBasketProgress'),/1 erledigt/);
   await inspect('einkauf');
   await p.goto(url.href+'#mehr');
   assert.equal(await p.locator('#mkFavorite .mkt').count(),4);
   const getLinks=()=>p.locator('#mkFavorite a,.mk-directory a').evaluateAll(a=>a.map(e=>e.getAttribute('href')));
   const links=await getLinks();assert.equal(new Set(links).size,links.length);
   assert.ok(!links.includes('#mehr/goals')&&!links.includes('#mehr/rueckmeldung'),'retired views not in menu');
   for(const [id,title] of [['pilot','Pilot & Wissen'],['assistent','KI-Lernregeln']])assert.ok((await p.locator('.mk-directory [data-id='+id+']').getAttribute('aria-label')).includes(title),'visible label in accessible name');
   for(const h of ['#mehr/assistent','#mehr/pilot','#mehr/einstellungen','#mehr/bank','#mehr/einkauf'])assert.ok(links.includes(h),h+' retained');
   await p.fill('#mkQuery','Verbindungen');assert.ok(await p.isVisible('#view [href="#mehr/verbindungen"]'));await p.fill('#mkQuery','');
   await inspect('mehr');
   if(width===393)assert.ok(await p.locator('#mkFavorite').evaluate(e=>{
     const a=[...e.children].map(c=>c.getBoundingClientRect());
     return a.length===4&&Math.abs(a[0].top-a[1].top)<1&&Math.abs(a[2].top-a[3].top)<1&&a[0].top<a[2].top;
   }),'mobile favorites use two complete rows');

   assert.equal(await p.locator('#mkFavorite .mkt .pi svg').count(),4);
   const financialIcons=await p.locator('.mk-directory [data-id=debts] svg,.mk-directory [data-id=statistik] svg,.mk-directory [data-id=ausblick] svg').evaluateAll(a=>a.map(e=>e.innerHTML));
   assert.equal(new Set(financialIcons).size,3,'distinct financial navigation symbols');
   await p.locator('#mkQuery').blur();
   if(process.env.CP_PRO_SHOTS&&width===393)await p.screenshot({path:path.join(process.env.CP_PRO_SHOTS,'cp-pro-after-mehr.png')});
   // Exactly unchanged legacy defaults migrate; actual customized ordering and hidden selection never do.
   const legacy=['debts','statistik','ausblick','import','categories','rules','profil','konto','tarif','bank'];
   await p.evaluate(([k,h])=>localStorage.setItem(k+'.mehr',JSON.stringify({v5:true,order:[],hidden:h})),[key,legacy]);await p.reload();
   assert.equal(await p.locator('#mkFavorite .mkt').count(),4,'untouched previous default migrated');
   const custom={v5:true,order:['einstellungen','recurring','einkauf'],hidden:['smarthome']};
   await p.evaluate(([k,x])=>localStorage.setItem(k+'.mehr',JSON.stringify(x)),[key,custom]);await p.reload();
   assert.equal(await p.locator('#mkFavorite .mkt').first().getAttribute('data-id'),'einstellungen');
   assert.equal(await p.locator('#view [data-id=smarthome]').count(),0,'Retired shortcut stays absent even in an older custom layout');
   assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k+'.mehr')).hidden,key),custom.hidden);
   assert.equal(await p.locator('#mkFavorite .mkt').count(),4,'custom favorites capped without mutating hidden settings');
   assert.ok(await p.isVisible('.mk-directory [data-id=statistik]'),'overflow favorites remain accessible');
   await p.goto(url.href+'#umsaetze');await p.locator('.cp-tx-overview').waitFor();
   await inspect('umsaetze');
   await p.goto(url.href+'#mehr/smarthome?voice=1');
   await p.waitForFunction(()=>location.hash==='#mehr');
   assert.equal(await p.locator('#shVoice,[data-sh-id]').count(),0);
   await inspect('retired-device-link');
   for(const colorScheme of ['dark','light']){
     await p.emulateMedia({colorScheme,reducedMotion:'reduce'});
     await p.goto(url.href+'#heute');await p.locator('.cp-next').waitFor();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     if(process.env.CP_PRO_SHOTS&&width===393)await p.screenshot({path:path.join(process.env.CP_PRO_SHOTS,'cp-pro-after-heute-'+colorScheme+'.png')});
   }
   if(width===393){
     // Priority is based on actual persisted planner data, including the currently running appointment.
     const previous=await p.evaluate(()=>localStorage.getItem('lifeos.v1'));
     await p.evaluate(()=>{const d=LP.empty();LP.addTask(d,{title:'Muster überfällig',due:MP.addDays(LP.localToday(),-1)});LP.addEvent(d,{title:'Mustertermin',date:LP.localToday(),start:'00:00',end:'23:59'});localStorage.setItem('lifeos.v1',LP.serialize(d));});
     await p.reload();assert.match(await p.innerText('.cp-next-plan'),/Mustertermin/);
     await p.evaluate(()=>{const d=LP.empty();LP.addTask(d,{title:'Muster überfällig',due:MP.addDays(LP.localToday(),-1)});localStorage.setItem('lifeos.v1',LP.serialize(d));});
     await p.reload();assert.match(await p.innerText('.cp-next-task'),/überfällig/);
     await p.evaluate(k=>localStorage.setItem(k+'.home',JSON.stringify({v2:true,hidden:['tag','wetter','soon'],items:[['budget','l'],['fold']]})),key);await p.reload();
     assert.equal(await p.locator('.cp-next').count(),0,'hidden agenda remains hidden');
     await p.evaluate(([k,v])=>{localStorage.removeItem(k+'.home');localStorage.setItem('lifeos.v1',v)},[key,previous]);await p.reload();
   }
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),finance,'display and shopping never mutate finance state');
   // Calm mode suppresses the custom next-action helper.
   await p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));s.settings.calm=true;localStorage.setItem(k,JSON.stringify(s));},key);await p.reload();
   assert.equal(await p.locator('.cp-next').count(),0);
   // High contrast is forwarded to the real embedded planner, not just the parent shell.
   await p.evaluate(k=>localStorage.setItem(k+'.geraet',JSON.stringify({theme:'hell',kontrast:true,fs:'gross'})),key);
   await p.goto(url.href+'#planen/aufgaben');await p.reload();
   await p.frameLocator('.lo-frame').locator('html.cp-contrast.lt').waitFor();
   assert.ok(await frameFits(),'large-text high contrast frame is not covered');
   await p.frameLocator('.lo-frame').locator('nav.tabs a[data-tab=aufgaben]').click();
   assert.ok(await p.frameLocator('.lo-frame').locator('html').evaluate(x=>getComputedStyle(x).getPropertyValue('--text').trim()==='#101010'&&x.scrollWidth<=x.clientWidth+1));
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await p.close();console.log('PASS premium product paths, legacy preference migration, local shopping, planner and voice guide at '+width+'px');
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
