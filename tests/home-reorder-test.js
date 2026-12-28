// Real Chromium touch sequences with synthetic local fixtures. No external network.
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const url=new URL(process.argv[2]||'http://127.0.0.1:9087/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const key=process.argv[3]||'moneypilot.v1';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const [width,height] of [[393,852],[320,568],[1024,900]]){
   const reducedMotion=width===320?'reduce':'no-preference';
   const p=await b.newPage({...devices['iPhone 13'],viewport:{width,height},reducedMotion,serviceWorkers:'block'});
   p.setDefaultTimeout(6000);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
   await p.goto(url.href);
   await p.evaluate(k=>{
     const s=MP.demoState();s.demo=s.welcome=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;
     localStorage.setItem(k,JSON.stringify(s));
   },key);
   await p.addInitScript(()=>{
     window.gridBuilds=0;
     new MutationObserver(entries=>{
       for(const entry of entries)for(const n of entry.addedNodes){
         if(n.id==='homeGrid'||n.querySelector?.('#homeGrid')){
           window.gridBuilds++;
           if(!window.firstGrid)window.firstGrid=Math.round(performance.now());
         }
       }
     }).observe(document,{subtree:true,childList:true});
   });
   await p.reload();
   const client=await p.context().newCDPSession(p);
   const send=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y,id:1}]:[]});
   const at=async selector=>{
     const el=p.locator(selector);
     await el.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
     await p.waitForTimeout(250);
     const r=await el.boundingBox();
     return [r.x+r.width/2,r.y+r.height/2];
   };
   const ids=()=>p.locator('#homeGrid [data-hb]').evaluateAll(rows=>rows.map(el=>el.dataset.hb));
   const read=()=>p.evaluate(k=>localStorage.getItem(k+'.home'),key);
   const finance=await p.evaluate(k=>localStorage.getItem(k),key);
   const selector='[data-home=planLink]';
   let [x,y]=await at(selector);
   const scroll=await p.evaluate(()=>scrollY);
   await send('touchStart',x,y);await send('touchMove',x,y-35);await send('touchMove',x,y-116);await send('touchEnd');
   await p.waitForTimeout(750);
   assert.ok(await p.evaluate(()=>scrollY)>scroll,'Native vertical scroll');
   assert.equal(await p.locator('.hb-tools').count(),0);
   [x,y]=await at(selector);
   await send('touchStart',x,y);await p.waitForSelector('.hb-tools');
   const initial=await ids();
   const metrics=await p.evaluate(()=>{
     const handles=[...document.querySelectorAll('.hb-drag')];
     return {firstGridMs:window.firstGrid,builds:window.gridBuilds,
       minGrip:Math.min(...handles.map(el=>Math.min(el.offsetWidth,el.offsetHeight)))};
   });
   assert.ok(metrics.minGrip>=44);
   const holdY=await p.evaluate(()=>Math.round(document.querySelector('.hb-tools').getBoundingClientRect().top/2));
   await send('touchMove',x+28,holdY);
   await p.waitForSelector('.hb-floating');
   await p.waitForTimeout(180);
   const reads=await p.evaluate(async()=>{
     const el=document.querySelector('.hb-tools'),rect=el.getBoundingClientRect;
     let count=0;
     el.getBoundingClientRect=function(){count++;return rect.call(this);};
     await new Promise(done=>setTimeout(done,500));
     delete el.getBoundingClientRect;
     return count;
   });
   console.log(width,JSON.stringify({...metrics,idleReads:reads}));
   assert.equal(reads,0,'Stationary drag must not keep measuring the toolbar');
   assert.deepEqual(initial.slice(0,3),['budget','planLink','taskLink']);
   const row=p.locator('[data-hb=planLink]');
   const r=await p.locator('[data-hb=budget]').boundingBox();
   await send('touchMove',x,r.y+6);await p.waitForTimeout(140);
   assert.equal((await ids())[0],'planLink','Held card moves before release');
   assert.equal(await p.locator('.hb-floating').evaluate(el=>getComputedStyle(el).position),'fixed');
   assert.ok(await p.locator('[data-act=hbDone]').evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.right-8,b.top+20));}),'Done unobstructed');
   if(process.env.SHOTS&&width===393)await p.screenshot({path:process.env.SHOTS+'/move.png'});
   await send('touchEnd');await p.waitForTimeout(350);
   assert.equal(await read(),null);
   assert.equal(await p.locator('.hb-floating').count(),0);
   if(reducedMotion==='reduce')assert.equal(await row.evaluate(e=>e.getAnimations().length),0);
   if(process.env.SHOTS&&width===393)await p.screenshot({path:process.env.SHOTS+'/edit.png'});
   await p.tap('[data-act=hbDone]');await p.reload();
   assert.equal(JSON.parse(await read()).order[0],'planLink');
   assert.ok(await p.evaluate(()=>document.querySelector('[data-home=planLink]').getBoundingClientRect().top<document.querySelector('[data-hb=budget]').getBoundingClientRect().top));
   const saved=await read();
   await p.tap('[data-act=hbEdit]');
   const grip='[data-hb=taskLink] .hb-drag';
   [x,y]=await at(grip);
   await send('touchStart',x,y);await send('touchMove',x,y-90);await p.waitForTimeout(150);
   assert.notEqual((await ids())[2],'taskLink');
   const startY=await p.evaluate(()=>scrollY);
   const edge=(await p.locator('.hb-tools').boundingBox()).y-6;
   await send('touchMove',x,edge);
   await p.waitForFunction(y=>scrollY>y+16,startY);
   await send('touchCancel');await p.waitForTimeout(300);
   assert.equal((await ids())[2],'taskLink');
   await row.press('Alt+ArrowDown');
   assert.equal((await ids())[1],'planLink');
   await p.tap('[data-act=hbCancel]');
   assert.equal(await read(),saved);
   assert.equal(await p.locator('.hb-tools').count(),0);
   assert.ok(finance===await p.evaluate(k=>localStorage.getItem(k),key));
   await p.tap(selector);await p.waitForURL('**/#planen');
   assert.deepEqual(errors,[]);
   console.log('PASS',width,'scroll, continuous hold and drag, save/reload, touchCancel, keyboard, discard, tap');
   await p.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
