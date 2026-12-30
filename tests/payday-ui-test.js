const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const url=new URL(process.argv[2]||'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
(async()=>{const b=await chromium.launch();try{
 for(const width of [320,393,1280]){
  const p=await b.newPage({...devices['iPhone 13'],viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
  await p.goto(url.href);await p.waitForFunction(()=>typeof MP!=='undefined');
  await p.evaluate(()=>{const s=MP.emptyState();s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;s.settings.testDate='2026-12-30';s.settings.startDate='2026-12-01';s.settings.startBalance=1500;s.tx=['2026-08-31','2026-09-30','2026-10-30','2026-11-30','2026-12-30'].map((date,i)=>({id:String(i),date,payee:'Musterarbeitgeber',purpose:'Gehalt',amount:2000,ownCat:'Gehalt'}));s.recurring=[{name:'Miete',amount:700,first:'2026-12-01',interval:1,type:'Fixkosten'}];localStorage.setItem('moneypilot.v1',JSON.stringify(s));localStorage.setItem('moneypilot.v1.logos','aus')});
  await p.reload();await p.locator('.cp-budget').waitFor();
  assert.match(await p.locator('.cp-budget .lbl').first().innerText(),/bis zum Gehalt/);
  assert.match(await p.locator('.payday-note').innerText(),/Gehalt erwartet:.*30\.01\./s);
  assert.match(await p.locator('.payday-note').innerText(),/Budget vorsichtig bis/);
  assert.ok(await p.locator('.payday-note').evaluate(e=>getComputedStyle(e).gridColumnStart==='1'&&getComputedStyle(e).gridColumnEnd==='-1'));
  for(const colorScheme of ['light','dark']){await p.emulateMedia({colorScheme});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.deepEqual(errors,[]);await p.close();console.log('PASS Gehaltsbudget '+width);
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
