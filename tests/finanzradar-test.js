// Read-only Finanzradar fixtures; no real inbox or bank account is used.
const assert=require('node:assert/strict');
const MP=require('../core.js');
const NOW='2026-12-29';
const s=MP.emptyState();let i=0;
function rec(name,amount,first,interval=1,cancelled=''){const r={id:'rec'+(++i),name,amount,first,interval,cancelled,type:'Abo',cat:'Streaming & Abos'};s.recurring.push(r);return r;}
function tx(date,payee,amount,ownRef='',ownCat=''){s.tx.push({id:'tx'+(++i),date,payee,amount,ownRef,ownCat,purpose:'',note:''});return s.tx.at(-1);}
const stale=rec('Lesewelt',12,'2026-08-03');
tx('2026-08-03','Lesewelt',-12,stale.name);tx('2026-09-03','Lesewelt',-12,stale.name);
const annual=rec('Jahresdienst',100,'2026-02-04',12);tx('2026-02-04','Jahresdienst',-100,annual.name);
const closed=rec('Beendet',10,'2026-08-08',1,'2026-11-08');
tx('2026-10-08','Beendet',-10,closed.name);tx('2026-12-08','Beendet',-10,closed.name);
const upcoming=rec('Neustart',6,'2027-01-03');const future=rec('Bald endet',5,'2026-12-20',1,'2027-01-20');
const price=rec('Podcast Welt',14,'2026-08-01');
tx('2026-08-01','Podcast Welt',-14,price.name);tx('2026-09-01','Podcast Welt',-14,price.name);tx('2026-10-01','Podcast Welt',-18);tx('2026-11-01','Podcast Welt',-18);tx('2026-12-01','Podcast Welt',-18);
const duplicate=rec('Video Plus',15,'2026-09-16');
tx('2026-10-16','Video Plus',-15,duplicate.name);tx('2026-11-16','Video Plus',-15,duplicate.name);tx('2026-12-16','Video Plus',-15,duplicate.name);tx('2026-12-16','Video Plus',-15,duplicate.name);
tx('2026-12-16','Video Plus',15,duplicate.name); // refund not debit
tx('2026-12-16','Umbuchung',-50,'','Umbuchung');
tx('2026-12-16','Umbuchung',50,'','Umbuchung');
tx('2026-12-20','Einmalshop',-200);tx('2026-12-20','Einmalshop',-200);
tx('2027-01-01','Zukunft',-1);tx('2026-02-31','Ungültig',10);
for(const day of ['2026-10-12','2026-11-12','2026-12-12'])tx(day,'Spotify',-9.99);
const sug=MP.detectRecurring(s,NOW);const sp=sug.find(x=>x.kind==='neu'&&x.name==='Spotify');assert.ok(sp,'actual recurring detection for Spotify');assert.ok(sug.some(x=>x.kind==='preis'&&x.name===price.name),'actual price detection');
const mail=(ref,name,day,amount,interval=1,currency='EUR',status='Neu')=>({ref,name,day,amount,interval,currency,status,kind:'abo',source:'beispiel.example',received:1});
const m1=mail('abcdef123','Spotify','2026-12-12',9.99);
const m2=mail('abcdef124',annual.name,'2026-02-04',100,12);
const wrong=mail('abcdef125','Spotify','2026-12-12',9.99,1,'USD');
const wrongDay=mail('abcdef126','Spotify','2026-10-01',9.99);
const cancel=mail('abcdef127','Lesewelt','2026-12-12',12,1,'EUR','Storno');
const secondPlan=mail('abcdef128','Spotify','2026-12-12',14.99);
const wrongCadence=mail('abcdef129','Spotify','2026-12-12',9.99,12);
const paypal=mail('abcdef12a','PayPal','2026-12-12',9.99);
const generic={...sp,sig:'generic',name:'PayPal',key:'paypal'};
const old=JSON.stringify(s);
const rad=MP.finanzRadar(s,NOW,[...sug,generic],[m1,m1,m2,wrong,wrongDay,cancel,secondPlan,wrongCadence,paypal],{[sp.sig]:'2027-01-05'});
assert.equal(JSON.stringify(s),old,'radar never changes state');
assert.equal(rad.lastObserved,'2026-12-20','date is last available actual transaction, never future/invalid');
assert.equal(rad.known.find(x=>x.id===stale.id).status,'prüfen');
assert.equal(rad.known.find(x=>x.id===annual.id).status,'belegt');
assert.equal(rad.known.find(x=>x.id===upcoming.id).status,'eingetragen');
assert.equal(rad.known.find(x=>x.id===future.id).status,'gekündigt');
assert.equal(rad.known.find(x=>x.id===closed.id).status,'beendet');
assert.ok(rad.alerts.some(x=>x.id===closed.id&&x.kind==='nachEnde'));
assert.ok(rad.alerts.some(x=>x.id===stale.id&&x.kind==='fehlt'));
assert.equal(rad.alerts.filter(x=>x.kind==='doppelt').length,1);
assert.ok(rad.alerts.some(x=>x.kind==='doppelt'&&x.name===duplicate.name));
assert.equal(rad.mailBy.get('vorschlag:'+sp.sig).length,1,'same mail appears once and not as distinct proposal');
assert.equal(rad.mailBy.get('vertrag:'+annual.id).length,1);
assert.deepEqual(rad.unmatched.map(x=>x.ref),[wrong,wrongDay,cancel,secondPlan,wrongCadence,paypal].map(x=>x.ref));
assert.ok(rad.candidate.find(x=>x.sig===sp.sig).snoozed);
assert.equal(MP.finanzRadar(s,'2027-01-05',sug,[],{[sp.sig]:'2027-01-05'}).candidate.find(x=>x.sig===sp.sig).snoozed,false);
const oldSync=MP.finanzRadar({...s,tx:s.tx.filter(t=>t.date<='2026-09-04')},NOW);
assert.equal(oldSync.known.find(x=>x.id===stale.id).status,'datenalt','stale transactions do not establish nonpayment');
assert.equal(oldSync.alerts.some(x=>x.id===stale.id),false);
assert.equal(MP.finanzRadar(MP.emptyState(),NOW).lastObserved,'');
const ambiguous=MP.finanzRadar(s,NOW,[sp,{...sp,sig:'second'}],[m1]);assert.equal(ambiguous.mailBy.size,0);assert.equal(ambiguous.unmatched.length,1);

const collision=MP.emptyState();collision.recurring=[
  {id:'plan-a',name:'Doppeltname',type:'Abo',amount:10,interval:1,first:'2026-09-01',cancelled:'2026-11-01'},
  {id:'plan-b',name:'Doppeltname',type:'Abo',amount:20,interval:1,first:'2026-09-01'},
  {id:'paused',name:'Pausiert',type:'Abo',amount:8,interval:1,first:'2026-09-01',active:false}
];
collision.tx=[
  {id:'a',payee:'Doppeltname',amount:-10,date:'2026-12-01',ownRef:'Doppeltname'},
  {id:'b',payee:'Doppeltname',amount:-10,date:'2026-12-01',ownRef:'Doppeltname'},
  {id:'c',payee:'Pausiert',amount:-8,date:'2026-09-01',ownRef:'Pausiert'}
];
const guarded=MP.finanzRadar(collision,NOW,[{kind:'preis',name:'Doppeltname',sig:'ambiguous'},{kind:'preis',name:'Pausiert',sig:'paused'}]);
assert.equal(guarded.known.find(x=>x.id==='plan-a').last,'');
assert.equal(guarded.known.find(x=>x.id==='plan-b').next,'');
assert.equal(guarded.known.find(x=>x.id==='plan-b').status,'zuordnung');
assert.equal(guarded.known.find(x=>x.id==='paused').status,'pausiert');
assert.deepEqual(guarded.alerts,[]);
assert.ok(guarded.candidate.every(x=>x.blockedReason));
console.log('PASS Finanzradar: provenance, no automatic changes, price, overdue, annual, expiry, duplicate, refund, transfer, exact currency/interval/date, cancellation and snooze');

if(process.argv[2]) (async()=>{
 const {chromium,devices}=require('playwright');const url=new URL(process.argv[2]);assert.equal(url.hostname,'localhost');const key=process.argv[3]||'moneypilot.v1';
 const b=await chromium.launch();
 try{
  for(const [width,height] of [[320,568],[393,852],[1280,900]]){
   const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'}), requests=[], errors=[];const mailCase=width===393;
   const today=new Date().toISOString().slice(0,10);
   await ctx.route('**/*',r=>{
     const u=new URL(r.request().url());if(u.origin===url.origin)return r.continue();
     if(!mailCase)return r.abort();
     const req=JSON.parse(r.request().postData()||'{}');
     if(u.pathname.endsWith('/gmail')){
       requests.push(req);
       if(req.op==='status')return r.fulfill({json:{ok:true,configured:true,connected:true}});
       if(req.op==='suggestions')return r.fulfill({json:{ok:true,limited:false,items:[
         {kind:'abo',ref:'abcdef1111',source:'stream.example',name:'Spotify',status:'Neu',day:today,amount:9.99,currency:'EUR',interval:1,received:req.until},
         {kind:'abo',ref:'abcdef2222',source:'other.example',name:'NurMailBeispiel',status:'Storno',day:today,amount:12,currency:'EUR',interval:1,received:req.until}
       ]}});
     }
     if(u.pathname.endsWith('/gcal'))return r.fulfill({json:{ok:true,configured:true,connected:true,events:[]}});
     if(u.pathname.endsWith('/ki-chat'))return r.fulfill({json:{ok:true,ready:true,model:'fixture',usedUsd:0,limitUsd:1}});
     return r.abort();
   });
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url.href);
   await p.evaluate(({key,mailCase,today})=>{
     const s=MP.emptyState();s.welcome=s.demo=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;
     s.settings.testDate=MP.localToday();
     if(mailCase)s.sync={token:'synthetisch-test'};
     s.recurring=[{id:'one',name:'Jahresdienst',amount:90,first:MP.addMonths(today,-2),interval:12,type:'Abo',cat:'Streaming & Abos',cancelled:''},{id:'planned',name:'MorgenAbo',amount:6,first:MP.addDays(today,2),interval:1,type:'Abo',cat:'Streaming & Abos',cancelled:''},{id:'dup',name:'Doppeldienst',amount:7,first:MP.addMonths(today,-2),interval:1,type:'Abo',cat:'Streaming & Abos',cancelled:''}];
     for(let i=0;i<2;i++)s.tx.push({id:'double'+i,date:today,amount:-7,payee:'Doppeldienst',ownRef:'Doppeldienst',ownCat:'Streaming & Abos'});
     for(let i=0;i<3;i++)s.tx.push({id:'a'+i,date:MP.addMonths(today,-i),amount:-9.99,payee:'Spotify',purpose:'Monatsabo',ownRef:'',ownCat:'Streaming & Abos'});
     s.tx.push({id:'year',date:MP.addMonths(today,-2),amount:-90,payee:'Jahresdienst',purpose:'Abo',ownRef:'Jahresdienst',ownCat:'Streaming & Abos'});
     localStorage.setItem(key,JSON.stringify(s));localStorage.setItem(key+'.logos','aus');
   },{key,mailCase,today});
   await p.goto(url.href+'#mehr/recurring');await p.reload();
   await p.locator('#radarTitle').waitFor();
   assert.match(await p.innerText('.radar-fresh'),/Letzter vorhandener Umsatz/);
   assert.match(await p.innerText('.radar-week'),/1 geplante Abo-Abbuchung/);
   const warning=p.locator('.radar-item').filter({hasText:'Mögliche Doppelzahlung'});await warning.waitFor();
   await p.keyboard.press('v');assert.ok(await warning.locator('.eur').count()>0,'bank warning amount masked');
   await p.keyboard.press('v');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'radar overflow '+width);
   const find=()=>p.locator('.erk').filter({hasText:'Spotify'});
   await find().waitFor();
   assert.ok(await find().locator('[data-act=erkLater]').evaluate(e=>e.getBoundingClientRect().height>=44));
   await find().locator('[data-act=erkLater]').click();await p.locator('[data-act=erkLaterReset]').waitFor();
   assert.equal(await find().count(),0);
   await p.reload();await p.locator('[data-act=erkLaterReset]').waitFor();assert.equal(await find().count(),0,'snooze survives reload');
   await p.locator('[data-act=erkLaterReset]').click();await find().waitFor();
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).recurring.length,key),3,'snooze did not create an Abo');
   if(mailCase){
      await p.locator('[data-act=radarMail]').first().click();await p.locator('#kcConnections summary').waitFor();
      assert.notEqual(await p.getAttribute('#kcConnections','open'),null,'radar links directly to the Gmail section');
      await p.locator('[data-act=pfBegin]').waitFor();assert.ok(!requests.some(r=>r.op==='suggestions'));
      await p.locator('[data-act=pfBegin]').click();await p.waitForTimeout(100);
      await p.locator('[data-act=pfScan]').click();await p.locator('.pf-review-row').filter({hasText:'NurMailBeispiel'}).waitFor();
      await p.goto(url.href+'#mehr/recurring');await p.locator('.radar-item').filter({hasText:'NurMailBeispiel'}).waitFor();
      assert.match(await find().innerText(),/Gmail-Hinweis passt/);
      assert.equal(await p.locator('.radar-item').filter({hasText:'Spotify'}).count(),0,'matched mail does not form a separate Abo proposal');
      const cancel=p.locator('.radar-item').filter({hasText:'NurMailBeispiel'});
      assert.equal(await cancel.locator('[data-act=pfReview]').count(),0,'Storno never applied automatically');
      assert.ok(await p.evaluate(()=>!Object.values(localStorage).some(x=>x.includes('abcdef2222')||x.includes('NurMailBeispiel'))),'mail metadata is session-only');
      await p.keyboard.press('v');
      assert.match(await cancel.innerText(),/Betrag verborgen/);assert.doesNotMatch(await cancel.innerText(),/12,00/);
      await p.keyboard.press('v');
      await cancel.locator('[data-act=pfReject]').click();await p.waitForFunction(()=>!document.querySelector('.radar').innerText.includes('NurMailBeispiel'));
      assert.ok(requests.every(x=>['status','suggestions'].includes(x.op)),'no mailbox mutations');
   }
   if(process.env.CP_RADAR_SHOTS&&width===393){await p.waitForTimeout(2200);await p.locator('.radar').scrollIntoViewIfNeeded();await p.screenshot({path:process.env.CP_RADAR_SHOTS});}
   await find().locator('[data-act=erkYes]').click();
   await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).recurring.some(a=>a.name==='Spotify'),key);
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).recurring.filter(a=>a.name==='Spotify').length,key),1);
   assert.equal(await find().count(),0,'accepted proposal deduplicated');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
   if(mailCase){
     await p.goto(url.href+'#ki');if(await p.getAttribute('#kcConnections','open')===null)await p.click('#kcConnections summary');
     await p.locator('[data-act=pfReview][data-arg=abcdef1111]').click();await p.waitForURL(/#mehr\/recurring$/);assert.equal(await p.locator('#entForm').count(),0,'matched mail still cannot create duplicate after bank acceptance');
   }
   await ctx.close();console.log('PASS Finance radar browser '+width);
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
