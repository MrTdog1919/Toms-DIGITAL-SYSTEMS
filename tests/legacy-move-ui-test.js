const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.argv[2]||'http://localhost:8000/';
(async()=>{
 const b=await chromium.launch();
 try {
  for(const [dir,key] of [['dev','centpilot.dev.v1'],['freund','centpilot.freund.v1']]){
   const ctx=await b.newContext({...devices['iPhone 13'],serviceWorkers:'block',acceptDownloads:true});
   await ctx.route(u=>new URL(u).origin!==new URL(base).origin,r=>r.abort());
   const page=await ctx.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+dir+'/lifeos/');
   assert.equal(await page.locator('#move').getAttribute('href'),'../');
   await page.click('#move');
   await page.waitForURL(base+dir+'/');
   await page.evaluate(k=>{
    localStorage.setItem('moneypilot.v1',JSON.stringify({sentinel:'REAL_UNTOUCHED'}));
    localStorage.setItem(k,JSON.stringify({sync:{token:'fiction-test-password'},tx:[{id:'one',name:'TEST_ONLY'},{id:'bank',bankId:'test-bank',name:'BANK_FORBIDDEN'}]}));
    localStorage.setItem(k+'.wissen',JSON.stringify({notes:['fiction-note']}));
    localStorage.setItem(k+'.assistent',JSON.stringify({secret:'NOT_EXPORTED'}));
    navigator.canShare=undefined;
   },key);
   const before=await page.evaluate(()=>JSON.stringify(localStorage));
   assert.equal(await page.locator('#main-app').getAttribute('href'),'../');
   assert.equal(await page.locator('link[rel=manifest]').count(),0);
   const [download]=await Promise.all([page.waitForEvent('download'),page.click('#migration')]);
   const raw=fs.readFileSync(await download.path(),'utf8');
   assert.equal(JSON.parse(raw).enc,'cp1');
   assert.ok(!raw.includes('fiction-test-password')&&!raw.includes('fiction-note'));
   const exported=await page.evaluate(async r=>await MP.unseal(JSON.parse(r),'fiction-test-password'),raw);
   assert.equal(exported.art,'umzug');
   assert.ok(exported.k['.wissen'].includes('fiction-note'));
   assert.ok(!JSON.stringify(exported).includes('BANK_FORBIDDEN')&&!JSON.stringify(exported).includes('NOT_EXPORTED')&&!JSON.stringify(exported).includes('REAL_UNTOUCHED'));
   assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),before);
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log('Beide Umzugsseiten: verschlüsselter Export, kein Datenzugriff auf Haupt-App, keine Änderung.');
 } finally {await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
