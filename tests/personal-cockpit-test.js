// Browser test for project focus, privacy and PWA installation guidance. No external traffic.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const URL=new global.URL(process.argv[2]||'http://localhost:8000/');
const dev=URL.pathname.endsWith('/dev/'), beta=URL.pathname.endsWith('/freund/');
const KEY=dev?'centpilot.dev.v1':beta?'centpilot.freund.v1':'moneypilot.v1';
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try{
  const c=await b.newContext({...devices['iPhone SE'],colorScheme:'dark',serviceWorkers:'block',acceptDownloads:true});
  await c.route('**/*',r=>new global.URL(r.request().url()).origin===URL.origin?r.continue():r.abort());
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.goto(URL.href);
  await p.evaluate(k=>{const s=MP.demoState();s.welcome=false;s.demo=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;s.settings.calm=false;localStorage.setItem(k,JSON.stringify(s));localStorage.setItem('centpilot.dev.v1',JSON.stringify(s));},KEY);
  await p.reload();
  const open=async h=>{await p.evaluate(h=>location.hash=h,h);await p.waitForTimeout(200);};
  await open('#mehr/installieren');
  assert.match(await p.locator('#view').innerText(),/Home-Bildschirm/);
  assert.match(await p.locator('#view').innerText(),/keine App-Store-Installation/);
  const manifest=await p.evaluate(async()=>await (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.equal(manifest.display,'standalone');assert.ok(manifest.icons.some(i=>i.sizes==='512x512'));
  await open('#mehr/projekte');
  if(!dev){assert.equal(await p.locator('#pjForm').count(),0);if(beta){assert.deepEqual(errors,[]);console.log('PASS Beta: install help, cockpit hidden');return;}}
  if(!dev){await p.evaluate(()=>localStorage.setItem('centpilot.testmodus','an'));await p.reload();}
  await p.locator('#pjForm').waitFor();
  assert.match(await p.locator('#view').innerText(),/0\/3/);
  assert.equal(await p.locator('a[href="#mehr/smarthome"]').count(),0,'No retired device route in project shortcuts');
  const before=await p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
  const create=async(title,next,status)=>{await p.locator('#pjForm [name=title]').fill(title);await p.locator('#pjForm [name=next]').fill(next);await p.locator('#pjForm [name=status]').selectOption(status);await p.locator('#pjForm button[type=submit]').click();await p.waitForTimeout(100);};
  await create('Muster A','Ein Ziel','active');await create('Muster B','Warten','blocked');await create('Muster C','Neuer Schritt','active');
  assert.match(await p.locator('.pj-meter').innerText(),/3\/3/);
  await create('Muster D','Nicht anfangen','active');assert.match(await p.locator('#pjError').innerText(),/drei Projekte/);
  assert.equal(await p.locator('.pj-project').count(),3);
  await p.locator('#pjForm [name=status]').selectOption('parked');await p.locator('#pjForm button[type=submit]').click();
  assert.equal(await p.locator('.pj-project').count(),4);assert.ok(await p.locator('.pj-project',{hasText:'Muster D'}).locator('[data-pj-set=active]').isDisabled());
  await p.locator('.pj-project',{hasText:'Muster A'}).locator('[data-pj-set=done]').click();
  await p.locator('.pj-project',{hasText:'Muster D'}).locator('[data-pj-set=active]').click();assert.match(await p.locator('.pj-meter').innerText(),/3\/3/);
  await p.locator('.pj-project',{hasText:'Muster D'}).locator('[data-pj-edit]').click();
  assert.equal(await p.locator('#pjTitle').inputValue(),'Muster D');
  await p.locator('#pjTitle').fill('<img src=x onerror=alert(1)>');
  await p.locator('#pjForm button[type=submit]').click();
  assert.equal(await p.locator('.pj-project img').count(),0);
  await p.reload();await p.locator('#pjForm').waitFor();assert.match(await p.locator('#view').innerText(),/<img src=x/);
  const d=await p.waitForFunction(()=>localStorage.getItem('centpilot.dev.v1.projekte')!==null);assert.ok(d);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('centpilot.dev.v1.projekte')).length),4);
  assert.equal(await p.evaluate(()=>localStorage.getItem('moneypilot.v1.projekte')),null);
  if(!dev) assert.equal(await p.evaluate(()=>localStorage.getItem('moneypilot.v1')),before);
  const dl=p.waitForEvent('download');await p.locator('#pjExport').click();assert.match((await dl).suggestedFilename(),/^CentPilot-Projekte/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no horizontal overflow 320px');
  if(!dev){await p.evaluate(()=>localStorage.removeItem('centpilot.testmodus'));await p.reload();assert.equal(await p.locator('#pjForm').count(),0);}
  assert.deepEqual(errors,[]);console.log('PASS Cockpit: 3 max, blocked counts, park/finish, edit, escape, local persistence, export, main/beta separation, responsive and install help');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
