const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=new URL(process.argv[2]||'http://127.0.0.1:8000/');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const key=process.argv[3]||'moneypilot.v1';
const pages=['mehr/recurring','mehr/incomes','mehr/debts','mehr/rules','mehr/goals','mehr/categories','ausblick','konten','vertraege','woche','mehr/statistik','mehr/verbindungen','mehr/kochen','mehr/unterwegs','mehr/fokus','mehr/gewohnheiten','mehr/assistent','mehr/tarif','mehr/profil','mehr/konto','mehr/rueckmeldung','mehr/pilot','mehr/einstellungen','mehr/bank','mehr/daten','mehr/einkauf','mehr/installieren','import','baukasten',...['anzeige','verbindungen','daten','konto','bedienung','fokus','geld','hinweise'].map(x=>'mehr/einstellungen/@'+x)];
(async()=>{const b=await chromium.launch();try{
 for(const [width,height] of [[320,568],[393,852],[1280,900]]){
  const p=await b.newPage({...devices['iPhone 13'],viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
  await p.goto(base.href);await p.evaluate(k=>{const s=MP.emptyState();s.welcome=s.demo=false;s.betaOk=true;s.betaSince=Date.now();s.settings.calm=false;s.settings.viewChosen=true;
   const today=MP.localToday(),old=MP.addMonths(today,-2);
   s.recurring=[['Muster Miete','Fixkosten',450,1,''],['Muster Musik','Abo',12,1,''],['Muster Jahresdienst','Abo',120,12,''],['Altes Abo','Abo',100,1,old]].map(([name,type,amount,interval,cancelled],i)=>({id:'m'+i,name,type,amount,interval,cancelled,first:old,cat:'Wohnen'}));
   s.incomes=[{id:'salary',name:'Muster Gehalt',cat:'Gehalt',amount:2000,first:today,interval:1}];
   s.debts=[{id:'debt',name:'Muster Kredit',principal:3500,rate:100,firstRate:today}];
   s.goals=[{id:'goal',name:'Muster Urlaub',target:1000,saved:250,due:MP.addMonths(today,6)}];
   s.categories.push({name:'Inaktives Muster',type:'out',active:false});s.rules.push({word:'Muster',cat:'Wohnen'});
   localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus');
  },key);await p.goto(base.href+'#mehr/recurring');await p.reload();
  await p.locator('.ar-finance-hero').waitFor();
  const original=await p.evaluate(k=>JSON.stringify(JSON.parse(localStorage.getItem(k)).recurring),key);
  assert.match(await p.innerText('.ar-hero-number'),/472,00/);
  assert.match(await p.locator('.ar-hero-metrics').innerText(),/264,00/);
  assert.deepEqual(await p.locator('.ar-entity-group h2').allTextContents(),['Fixkosten1','Abonnements2','Beendete Einträge1']);
  assert.deepEqual(await p.locator('.ar-entity-row').evaluateAll(xs=>xs.map(x=>x.dataset.arg)),['recurring|0','recurring|1','recurring|2','recurring|3']);
  await p.locator('[data-act=recRadar]').click();assert.equal(await p.evaluate(()=>document.activeElement.id),'radarTitle');
  await p.locator('[data-arg="recurring|1"]').click();assert.ok(await p.locator('input[name=name]').count(),'edit sheet');
  await p.reload();
  for(const route of pages){
   await p.goto(base.href+'#'+route);await p.waitForTimeout(70);
   assert.equal(await p.locator('#view').getAttribute('data-aurora-subpage'),route.replace('mehr/','').split('/')[0],route);
   assert.ok(!(await p.locator('#view').innerText()).includes('Diese Seite konnte nicht angezeigt werden'),route);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+route+' overflow');
   if(width===393 && ['mehr/recurring','mehr/incomes','mehr/debts','mehr/statistik','mehr/einstellungen'].includes(route)&&process.env.AURORA_SHOTS)await p.screenshot({path:process.env.AURORA_SHOTS+'/'+route.replace('/','-')+'.png',fullPage:false});
  }
  assert.equal(await p.evaluate(k=>JSON.stringify(JSON.parse(localStorage.getItem(k)).recurring),key),original,'viewing leaves recurring entries unchanged');
  await p.goto(base.href+'#mehr/categories');assert.match(await p.locator('.ar-entity-row').filter({hasText:'Inaktives Muster'}).innerText(),/inaktiv/);
  await p.goto(base.href+'#mehr/recurring');
  for(const theme of ['dark','light']){await p.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  await p.evaluate(()=>document.documentElement.classList.add('kontrast'));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'high contrast');await p.evaluate(()=>document.documentElement.classList.remove('kontrast'));
  await p.evaluate(()=>document.documentElement.classList.add('fs-sehrgross'));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'large text');
  await p.goto(base.href+'#planen/aufgaben');await p.locator('.lo-frame').waitFor();assert.match(await p.locator('.lo-frame').getAttribute('src'),/#aufgaben$/);
  await p.goto(base.href+'#mehr/smarthome');await p.waitForURL('**/#mehr');assert.ok(p.url().endsWith('#mehr'));assert.equal(await p.locator('#view').getAttribute('data-aurora-subpage'),null);
  assert.deepEqual(errors,[]);await p.close();console.log(width+'px: '+pages.length+' routes');
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
