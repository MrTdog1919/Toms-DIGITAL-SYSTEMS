// HISTORISCH (bis 0.46.30): Test der entfernten Smart-Home-Gerätesteuerung.
// Nicht gegen die aktive App ausführen; Ersatz: smart-home-ui-test.js (Retirement),
// shopping-ui-test.js und unveränderte Transport-/Sync-Unit-Tests.
// Two isolated iPhones and a fake encrypted sync backend. No real network, accounts or devices.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright'),fs=require('node:fs'),path=require('node:path'),MP=require('../core');
const root=path.resolve(__dirname,'..'),app='https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/',ha='https://home.local',key='moneypilot.v1',password='synthetic-test-sync';
(async()=>{
 const browser=await chromium.launch();
 let ver=1,encrypted=null,authStarts=0,writeCalls=0;
 async function device(){
   const ctx=await browser.newContext({...devices['iPhone SE'],serviceWorkers:'block'});ctx.setDefaultTimeout(15000);
   await ctx.route('**/*',async r=>{
     const req=r.request(),u=new URL(req.url());
     if(u.href.startsWith(app)){const f=path.resolve(root,u.pathname.slice(new URL(app).pathname.length)||'index.html');return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.abort();}
     if(u.pathname.includes('/functions/v1/mp-sync/')){
       const op=u.pathname.split('/').pop(),d=req.postDataJSON()||{};
       if(op==='state-get')return r.fulfill({json:{ok:true,version:ver,data:d.since<ver?encrypted:null}});
       if(op==='state-put'){
         assert.equal(d.data.enc,'cp1');assert.doesNotMatch(JSON.stringify(d.data),/home\.local|mockAccess|mockRefresh|password/);
         if(d.base!==ver&&!d.force)return r.fulfill({status:409,json:{ok:false,conflict:true,version:ver,data:encrypted}});
         encrypted=d.data;ver++;return r.fulfill({json:{ok:true,version:ver}});
       }
       if(op==='tx')return r.fulfill({json:{ok:true,tx:[]}});
       if(op==='status')return r.fulfill({json:{ok:true,banks:[]}});
       return r.abort();
     }
     if(u.origin!==ha)return r.abort();
     const headers={'access-control-allow-origin':new URL(app).origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,GET,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
     if(u.pathname==='/auth/authorize'){authStarts++;const back=app+'ha-callback.html?state='+u.searchParams.get('state')+'&code=mockCode';return r.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(back)+')</script>'});}
     if(u.pathname==='/auth/token')return r.fulfill({headers,json:{access_token:'mockAccess',refresh_token:'mockRefresh',token_type:'Bearer',expires_in:1800}});
     if(u.pathname==='/auth/revoke')return r.fulfill({headers,status:200,body:''});
     assert.equal(req.headers().authorization,'Bearer mockAccess');
     if(u.pathname==='/api/states/light.room')return r.fulfill({headers,json:{entity_id:'light.room',state:'on',attributes:{friendly_name:'Wohnlicht'}}});
     if(u.pathname==='/api/services/todo/get_items')return r.fulfill({headers,json:{service_response:{'todo.shop':{items:[]}}}});
     if(u.pathname.startsWith('/api/services/'))writeCalls++;
     return r.abort();
   });
   await ctx.routeWebSocket('**/*',ws=>{
     assert.equal(ws.url(),'wss://home.local/api/websocket');
     const send=x=>ws.send(JSON.stringify(x));
     ws.onMessage(raw=>{
       const d=JSON.parse(raw);
       if(d.type==='auth')return send({type:'auth_ok'});
       send({type:'result',id:1,success:true});
       if(d.entity_ids)return send({type:'event',id:1,event:{a:{'light.room':{}}}});
       const entry=(friendly_name)=>({a:{friendly_name}});
       send({type:'event',id:1,event:{a:{'light.room':entry('Wohnlicht'),'fan.table':entry('Ventilator'),'todo.shop':entry('Einkaufsliste')}}});
     });send({type:'auth_required'});
   });
   const p=await ctx.newPage();await p.goto(app);return {p,ctx};
 }
 async function seed(p,base){
   await p.evaluate(({key,password,base})=>{const s=MP.demoState();s.demo=s.welcome=false;s.settings.viewChosen=true;s.sync={token:password};s.cloudVer=base;s.cloudDirty=false;localStorage.setItem(key,JSON.stringify(s));}, {key,password,base});
   await p.reload();await p.goto(app+'#mehr/smarthome');await p.waitForSelector('#shLogin');
 }
 async function connect(p,select){
   await p.click('#shLogin button');await p.waitForSelector('#shPick');
   if(select){await p.check('[value="light.room"]');await p.check('[value="todo.shop"]');}
   else{assert.equal(await p.isChecked('[value="light.room"]'),true);assert.equal(await p.isChecked('[value="todo.shop"]'),true);assert.equal(await p.isChecked('[value="fan.table"]'),false);}
   await p.click('#shPick button');await p.waitForSelector('#shEnable');
 }
 try{
   const first=await device();await seed(first.p,1);
   await first.p.fill('#shLogin input',ha);await connect(first.p,true);
   await first.p.click('[data-rename]');await first.p.fill('#lampName input','Sofa');await first.p.locator('#lampName input').press('Enter');
   assert.equal(await first.p.evaluate(()=>!!JSON.parse(localStorage.getItem('moneypilot.v1')).smartHomeSetup),false,'not shared by default');
   await first.p.click('#shShareSetup');
   const saved=await first.p.evaluate(()=>MP.normalizeSmartHomeSetup(JSON.parse(localStorage.getItem('moneypilot.v1')).smartHomeSetup));
   assert.deepEqual(saved.entities,['light.room']);assert.equal(saved.todo,'todo.shop');assert.equal(saved.aliases['light.room'],'Sofa');
   for(let i=0;i<80;i++){if(encrypted&&(await MP.unseal(encrypted,password)).smartHomeSetup?.enabled)break;await first.p.waitForTimeout(100);}
   const payload=await MP.unseal(encrypted,password);
   assert.equal(payload.smartHomeSetup.url,ha);
   assert.doesNotMatch(JSON.stringify(payload),/mockAccess|mockRefresh|mockCode/);
   const second=await device();await seed(second.p,0);
   await second.p.waitForSelector('#shUseSetup',{timeout:35000});
   assert.equal(authStarts,1,'receiving setup never begins HA authentication');
   await second.p.click('#shUseSetup');assert.equal(await second.p.inputValue('#shLogin input'),ha);
   await connect(second.p,false);
   assert.equal(authStarts,2,'each device independently signs in');
   assert.match(await second.p.textContent('.sh-device-title b'),/Sofa/);
   assert.equal(await second.p.locator('[data-sh-id]:enabled').count(),0);
   second.p.once('dialog',d=>d.accept());await second.p.click('#shRemoveSetup');
   assert.deepEqual(await second.p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('moneypilot.v1')).smartHomeSetup).sort()),['enabled','mt','v']);

   for(let i=0;i<80;i++){const d=await MP.unseal(encrypted,password);if(d.smartHomeSetup?.enabled===false)break;await second.p.waitForTimeout(100);}
   assert.equal((await MP.unseal(encrypted,password)).smartHomeSetup.enabled,false);
   await first.p.waitForFunction(()=>JSON.parse(localStorage.getItem('moneypilot.v1')).smartHomeSetup?.enabled===false,{},{timeout:35000});
   assert.equal(writeCalls,0);console.log('HA setup: two isolated devices, actual encrypted sync, manual login, read-only, preselection, alias and deletion OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
