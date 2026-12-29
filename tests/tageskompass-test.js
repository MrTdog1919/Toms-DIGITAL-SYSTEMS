(function test(){
const assert=require('node:assert/strict'),MP=require('../core.js');
const now='2026-12-29', state=MP.emptyState();
state.recurring=[{id:'one',name:'Beispiel Abo',amount:12,first:now,type:'Abo',interval:1}];
const fc=[{name:'Beispiel Abo',type:'Abo',amount:-12,date:now,late:false}];
const ev=(key,t,von,bis,q='p')=>({key,t,von,bis,q});
const task=(id,title,due=now,done=false)=>({id,title,due,done});
const events=[ev('a','Abgelaufen','08:00','09:00'),ev('b','Laufend','09:30','11:00'),ev('c','Nächster','10:20','11:20'),ev('g','Nächster','10:20','11:20','g'),ev('d','Ganztägig','',''),ev('task:z','Zeitaufgabe','10:10','','a')];
const tasks=[task('old','Überfällig','2026-12-27'),task('today','Heute'),task('done','Erledigt',now,true),task('future','Morgen','2026-12-30')];
const base={now,time:'10:00',events,tasks,forecast:fc};
let orig=JSON.stringify(state);
assert.deepEqual(MP.tagesKompass(state,base).map(r=>r.title),['Laufend','Nächster','Überfällig']);
assert.equal(JSON.stringify(state),orig);
const noEvents=MP.tagesKompass(state,{...base,events:[]});
assert.deepEqual(noEvents.map(r=>r.kind),['task','money','task']);
assert.match(noEvents[1].reason,/Umsatzstand prüfen/);
assert.equal(noEvents[1].amount,12);
state.tx.push({id:'paid',date:now,payee:'Beispiel Abo',amount:-12});
assert.ok(!MP.tagesKompass(state,{...base,events:[]}).some(r=>r.kind==='money'));
state.tx=[];state.recurring[0].active=false;
assert.ok(!MP.tagesKompass(state,{...base,events:[]}).some(r=>r.kind==='money'));
state.recurring[0].active=true;
assert.ok(!MP.tagesKompass(state,{...base,forecast:[{...fc[0],late:true}],events:[]}).some(r=>r.kind==='money'));
assert.ok(!MP.tagesKompass(state,{...base,forecast:[{...fc[0],amount:NaN}],events:[]}).some(r=>r.kind==='money'));
state.recurring.push({...state.recurring[0],id:'dup'});
assert.ok(!MP.tagesKompass(state,{...base,events:[]}).some(r=>r.kind==='money'));
assert.equal(MP.tagesKompass(state,{now,time:'10:00',events:[events[0]],tasks:[]}).length,0);
assert.match(MP.tagesKompass(state,{now,time:'10:00',events:[events[4]],tasks:[]})[0].reason,/Ganztägig/);
assert.deepEqual(MP.tagesKompass(state,{now:'2026-02-31',time:'10:00'}),[]);
const alert={id:'a',name:'Doppeldienst',kind:'doppelt'};
assert.equal(MP.tagesKompass(state,{now,time:'10:00',radar:{alerts:[alert]}}).length,0);
state.tx=[{id:'fresh',date:now,payee:'Beispiel',amount:-4}];
assert.equal(MP.tagesKompass(state,{now,time:'10:00',radar:{alerts:[alert]}})[0].kind,'radar');
console.log('PASS Tageskompass core: date, priority, deduplication, paid/paused/ambiguous, data freshness, no writes');
if(process.argv[2]) (async()=>{
 const {chromium,devices}=require('playwright');const url=new URL(process.argv[2]);assert.equal(url.hostname,'localhost');const key=process.argv[3]||'moneypilot.v1';
 const b=await chromium.launch();
 try{
  for(const [width,height] of [[320,568],[393,852],[1280,900]]){
   const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[],external=[];
   await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===url.origin&&['GET','HEAD'].includes(r.request().method()))return r.continue();external.push(r.request().url());return r.abort();});
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url.href);
   await p.evaluate(k=>{
    const s=MP.emptyState();s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;
    const d=LP.empty(), today=MP.localToday();
    s.recurring=[{id:'bill',name:'Beispiel Rechnung',amount:42.75,type:'Fixkosten',first:today,interval:12}];
    const current=LP.addTask(d,{title:'Musteraufgabe',due:today});
    LP.addTask(d,{title:'Muster überfällig',due:MP.addDays(today,-1)});
    LP.addTask(d,{title:'Nicht heute',due:MP.addDays(today,1)});
    localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus');localStorage.setItem('lifeos.v1',LP.serialize(d));
   },key);await p.goto(url.href+'#heute');await p.reload();
   await p.locator('#dayCompass .cp-next-task').waitFor();
   assert.match(await p.locator('#dayCompass .cp-next-task').innerText(),/Muster überfällig/);
   assert.equal(await p.locator('#dayCompass .cp-compass-more a').count(),2);
   assert.match(await p.locator('#dayCompass').innerText(),/Beispiel Rechnung/);
   assert.match(await p.locator('#dayCompass').innerText(),/Musteraufgabe/);
   assert.doesNotMatch(await p.locator('[data-hb=tag]').innerText(),/Muster überfällig|Musteraufgabe/);
   await p.locator('[data-hb=tag] details.tg-more').first().locator('summary').click();
   assert.match(await p.locator('[data-hb=tag]').innerText(),/Musteraufgabe/);
   const before=await p.evaluate(k=>[localStorage.getItem(k),localStorage.getItem('lifeos.v1')],key);
   await p.keyboard.press('v');assert.match(await p.locator('#dayCompass').innerText(),/Betrag verborgen/);assert.doesNotMatch(await p.locator('#dayCompass').innerText(),/42,75/);
   await p.keyboard.press('v');
   assert.ok(await p.locator('#dayCompass a').evaluateAll(a=>a.every(x=>x.getBoundingClientRect().height>=44)));
   for(const colorScheme of ['dark','light']){
     await p.emulateMedia({colorScheme,reducedMotion:'reduce'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
   await p.goto(url.href+'#ki');await p.locator('.kc-compass').waitFor();assert.match(await p.locator('.kc-compass').innerText(),/Muster überfällig/);
   assert.equal(await p.locator('.kc-compass a').getAttribute('href'),'#planen/aufgaben');
   assert.equal(await p.locator('#kcForm').isHidden(),true);
   assert.deepEqual(await p.evaluate(k=>[localStorage.getItem(k),localStorage.getItem('lifeos.v1')],key),before);
   await p.goto(url.href+'#heute');await p.evaluate(k=>localStorage.setItem(k+'.home',JSON.stringify({v2:true,hidden:['tag','wetter','soon'],items:[['budget','l'],['fold']]})),key);await p.reload();
   assert.equal(await p.locator('#dayCompass').count(),0);
   await p.evaluate(k=>{localStorage.removeItem(k+'.home');localStorage.setItem(k+'.geraet',JSON.stringify({theme:'hell',kontrast:true,fs:'gross',bewegung:true}));},key);await p.reload();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);await ctx.close();
   console.log('PASS Tageskompass browser '+width);
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
})();
