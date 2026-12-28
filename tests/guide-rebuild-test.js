const {chromium,devices}=require('playwright'),assert=require('node:assert/strict');
const url=new URL(process.argv[2]||'http://127.0.0.1:9087/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 for(const width of [393,320,390,1366]){
   const mobile=width<500, shots=process.env.SHOTS;
   const p=await b.newPage({...(mobile?devices['iPhone 13']:{}),viewport:{width,height:width===320?568:mobile?852:900},
     deviceScaleFactor:mobile?2:1,colorScheme:'light',serviceWorkers:'block',
     ...(shots&&width===393?{recordVideo:{dir:shots,size:{width:394,height:852}}}:{})});
   p.setDefaultTimeout(12000);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
   const press=async s=>{if(shots&&width===393)await p.waitForTimeout(480);await (mobile?p.tap(s):p.click(s));};
   const choice=v=>press('[data-choice="'+v+'"]');
   const next=()=>press('[data-do=next]');
   const check=async name=>{
     await p.waitForTimeout(230);
     assert.ok(await p.evaluate(()=>{const d=document.querySelector('.cpGuide');return d.scrollWidth<=d.clientWidth&&[...d.querySelectorAll('button')].every(b=>b.offsetHeight>=44);}),width+' '+name);
     if(shots&&[393,1366].includes(width))await p.screenshot({path:shots+'/'+width+name+'.png'});
   };
   const data=()=>p.evaluate(()=>['','.geraet','.home'].map(s=>localStorage.getItem('moneypilot.v1'+s)));
   await p.goto(url.href);
   const original=await data();
   await press('[data-w=style]');await check('light');
   await choice('dunkel');await choice('violett');await check('dark');
   assert.equal(await p.getAttribute('html','data-theme'),'dark');
   await next();await choice('s');await choice('todo');await check('cards');
   await press('[data-do=exit]');await p.waitForSelector('#setupForm');
   assert.deepEqual(await data(),original);
   await p.evaluate(()=>{const s=MP.demoState();s.welcome=s.demo=false;s.settings.viewChosen=true;
     localStorage.setItem('moneypilot.v1',JSON.stringify(s));
     localStorage.setItem('moneypilot.v1.geraet',JSON.stringify({fs:'gross',kontrast:true,theme:'hell'}));location.hash='mehr/einstellungen';});
   await p.reload();
   const saved=await data();
   await press('[data-act=guide]');await choice('auto');await p.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await choice('rosa');
   assert.equal(await p.evaluate(()=>document.querySelector('.cpGuide section').getAnimations().length),0);
   await p.keyboard.press('Escape');assert.deepEqual(await data(),saved);
   await press('[data-act=guide]');await choice('dunkel');await choice('violett');await choice('aus');await check('contrast');
   await next();await choice('s');await choice('todo');await check('large');
   assert.deepEqual(await data(),saved);
   await next();
   assert.equal(await p.evaluate(()=>document.activeElement.dataset.act),'guide','Return focus to Stil & Karten after applying');
   await p.keyboard.press('Tab');
   assert.equal(await p.evaluate(()=>document.activeElement.id),'setQ','Continue to settings search');
   const [finance,g,h]=await data();
   assert.ok(finance===saved[0]);assert.equal(JSON.parse(g).fs,'gross');assert.equal(JSON.parse(g).kontrast,true);
   assert.equal(JSON.parse(g).bewegung,true);assert.ok(JSON.parse(h).hidden.includes('todo'));
   await p.reload();await press('[data-act=guide]');await choice('hell');await press('[data-do=exit]');
   assert.equal(await p.getAttribute('html','data-theme'),'dark');
   assert.deepEqual(errors,[]);
   console.log(width,'PASS first launch/skip, keyboard cancel, reduced motion, accessible layout, save/reload with unchanged finance');
   await p.close();
 }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
