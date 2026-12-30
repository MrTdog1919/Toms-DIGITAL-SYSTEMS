// KI work center on synthetic data; every remote request is stubbed.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const url=process.argv[2]||'http://localhost:18754/';
const key=process.argv[3]||'moneypilot.v1';
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [320,393,1280]){
   const ctx=await browser.newContext({...devices['iPhone SE'],viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
   const requests=[], model=[], errors=[];
   await ctx.route(/^https?:\/\/(?!localhost)/,route=>{
    const u=route.request().url();
    let d={};try{d=JSON.parse(route.request().postData()||'{}')}catch{}
    if(u.endsWith('/functions/v1/ki-chat')){model.push(d);return route.fulfill({json:{ok:true,ready:false}})}
    if(u.endsWith('/functions/v1/gcal'))return route.fulfill({json:{ok:true,configured:true,connected:false}});
    if(u.endsWith('/functions/v1/gmail')){
     requests.push(d);
     if(d.op==='status')return route.fulfill({json:{ok:true,configured:true,connected:true,autoCleanup:true}});
     if(d.op==='overview')return route.fulfill({json:{ok:true,counts:{posteingang:25,ungelesen:2},vorschlaege:[{id:'m1',gruppe:{art:'kategorie',kategorie:'werbung',tage:30},titel:'Werbung alt',anzahl:3,grund:'Meist erledigt.'}]}});
     if(d.op==='suggestions')return route.fulfill({json:{ok:true,limited:false,items:[{ref:'abc123abcdef',kind:'event',source:'booking.example',name:'Mustertermin',day:'2027-01-19',time:'10:00',place:'Musterort',status:'Neu',received:d.until}]}});
     if(d.op==='autoCleanup')return route.fulfill({json:{ok:true,moved:1,ids:['a123bcdef123']}});
     if(d.op==='undo')return route.fulfill({json:{ok:true,back:d.ids.length}});
    }
    return route.abort();
   });
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url);await p.waitForFunction(()=>typeof MP!=='undefined');
   await p.evaluate(k=>{const s=MP.demoState();s.welcome=false;s.demo=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;s.settings.testDate='';
    s.sync={token:'Test-only'};localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus')},key);
   await p.goto(url+'#ki');await p.reload();
   await p.locator('[data-ki-work="auto"]').waitFor(); // Gmail accessible even with Claude unavailable.
   const rows=p.locator('.ki-work-row');
   assert.equal(await rows.count(),4);
   assert.ok(await p.locator('#kiWorkTitle').evaluate(e=>e.getBoundingClientRect().top<document.querySelector('.ki-secondary-chat').getBoundingClientRect().top));
   // Take one live DOM/layout snapshot, not handles that an async status redraw can detach.
   assert.ok(await p.evaluate(()=>{const a=[...document.querySelectorAll('.ki-work-row')];return a.length===4&&a.every(x=>x.getBoundingClientRect().height>=44)}));
   assert.ok(!requests.some(r=>['overview','suggestions','cleanup','autoCleanup'].includes(r.op)),'opening KI never reads or changes mailbox');
   assert.ok(model.every(r=>r.check),'no AI conversation');
   for(const colorScheme of ['light','dark']){
    await p.emulateMedia({colorScheme,reducedMotion:'reduce'});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width+' '+colorScheme);
   }
   await p.locator('[data-ki-work="contracts"]').click();await p.waitForURL(/#vertraege$/);await p.getByText('Fristen im Blick',{exact:true}).waitFor();
   await p.goto(url+'#ki');await p.locator('[data-ki-work="subscriptions"]').click();
   await p.waitForURL(/#mehr\/recurring$/);await p.locator('#radarTitle').waitFor();
   await p.goto(url+'#ki');await p.locator('[data-ki-work="gmail"]').click();await p.getByText('Werbung alt',{exact:true}).waitFor();
   assert.ok(requests.some(d=>d.op==='overview'));
   assert.ok(!requests.some(d=>['cleanup','autoCleanup','suggestions'].includes(d.op)));
   assert.notEqual(await p.getAttribute('#kcConnections','open'),null);
   await p.locator('[data-ki-work="recognition"]').click();await p.locator('.pf-review-row').filter({hasText:'Mustertermin'}).waitFor();
   const scan=requests.find(d=>d.op==='suggestions');
   assert.ok(scan.until>scan.since&&scan.until-scan.since<=86400000,'bounded recent scan');
   assert.ok(!await p.evaluate(()=>Object.values(localStorage).some(x=>x.includes('Mustertermin'))),'suggestion not saved automatically');
   await p.locator('[data-act=pfReview]').click();await p.locator('#mailEvent').waitFor();
   assert.equal(await p.inputValue('#mailEvent input[name=time]'),'10:00');
   await p.locator('#mailEvent [data-close]').click();
   await p.locator('[data-act=pfStop]').click();
   assert.equal(await p.locator('.pf-review-row').count(),0);
   await p.locator('[data-ki-work="auto"]').click();
   await p.waitForFunction(()=>document.querySelector('.ki-work-auto-status')?.textContent.includes('archiviert'));
   assert.equal(requests.filter(d=>d.op==='autoCleanup').length,1);
   await p.locator('.ki-work-auto [data-arg="autoUndo"]').click();
   await p.waitForFunction(()=>document.querySelector('.ki-work-auto-status')?.textContent.includes('zurück'));
   assert.ok(requests.some(d=>d.op==='undo'&&d.ids[0]==='a123bcdef123'));
   await p.reload();await p.locator('[data-ki-work="recognition"]').waitFor();
   assert.equal(requests.filter(d=>d.op==='suggestions').length,1,'recognition does not silently restart on reload');
   assert.equal(requests.filter(d=>d.op==='autoCleanup').length,1,'archive opt-in ends on reload');
   assert.ok(model.every(r=>r.check));
   assert.deepEqual(errors,[]);
   await ctx.close();console.log('PASS KI-Arbeitszentrale '+width);
  }
  // Existing authenticated Google access is not enough if this device denies mail reading.
  const ctx=await browser.newContext({serviceWorkers:'block'}), ops=[];
  await ctx.route(/^https?:\/\/(?!localhost)/,r=>{if(r.request().url().endsWith('/functions/v1/gmail'))ops.push(JSON.parse(r.request().postData()||'{}').op);return r.abort()});
  const p=await ctx.newPage();await p.goto(url);await p.waitForFunction(()=>typeof MP!=='undefined');
  await p.evaluate(k=>{const s=MP.demoState();s.welcome=false;s.demo=false;s.settings.viewChosen=true;s.sync={token:'Test-only'};localStorage.setItem(k,JSON.stringify(s));CPP.create({prefix:k}).anlegen({name:'Test',einwilligungen:{postfach:false}});},key);
  await p.goto(url+'#ki');await p.reload();await p.locator('[data-ki-work="recognition"]').click();
  assert.ok(!ops.some(op=>['suggestions','overview','cleanup','autoCleanup'].includes(op)));
  await ctx.close();console.log('PASS KI-Arbeitszentrale ohne Postfach-Einwilligung');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
