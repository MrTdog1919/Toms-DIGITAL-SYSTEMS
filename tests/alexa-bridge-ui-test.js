// HISTORISCH (bis 0.46.30): Test der entfernten Smart-Home-Gerätesteuerung.
// Nicht gegen die aktive App ausführen; Ersatz: smart-home-ui-test.js (Retirement),
// shopping-ui-test.js und unveränderte Transport-/Sync-Unit-Tests.
(async function run(){
   const {chromium,devices}=require('playwright');
   const assert=require('node:assert/strict');
   const root=new URL(process.argv[2]||'http://localhost:8000/');
   assert.ok(['127.0.0.1','localhost'].includes(root.hostname));
   const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
   try{
     const p=await browser.newPage({...devices['iPhone 13'],viewport:{width:393,height:852},serviceWorkers:'block'});
     const errors=[],calls=[],host='https://home.example.invalid',echo='a'.repeat(32);
     p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
     await p.route('**/*',async r=>{
       const req=r.request(),url=new URL(req.url());
       if(url.origin===root.origin)return r.continue();
       if(url.origin!==host)return r.abort();
       const headers={'access-control-allow-origin':root.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
       if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
       assert.equal(req.headers().authorization,'Bearer fake-token');calls.push({path:url.pathname,method:req.method(),body:req.postDataJSON()});
       if(url.pathname==='/api/services')return r.fulfill({headers,json:[{domain:'alexa_devices',services:{send_text_command:{}}}]});
       if(url.pathname==='/api/services/alexa_devices/send_text_command')return r.fulfill({headers,json:[]});
       assert.equal(url.pathname,'/api/states/light.test');return r.fulfill({headers,json:{entity_id:'light.test',state:'off',attributes:{friendly_name:'Testlicht'}}});
     });
     await p.addInitScript(()=>{
       window.WebSocket=class {
         constructor(url){if(url!=='wss://home.example.invalid/api/websocket')throw Error('wrong websocket');setTimeout(()=>this.onmessage?.({data:'{"type":"auth_required"}'}),5);}
         emit(data){setTimeout(()=>this.onmessage?.({data:JSON.stringify(data)}),5);}
         send(s){const m=JSON.parse(s);if(m.type==='auth')this.emit({type:'auth_ok'});
           else if(m.type==='config/device_registry/list')this.emit({id:1,type:'result',success:true,result:[{id:'a'.repeat(32),model:'Echo Dot',name:'Test-Echo',identifiers:[['alexa_devices','dummy']]},{id:'b'.repeat(32),model:'Camera',name:'Not Echo',identifiers:[['alexa_devices','dummy']]}]});}
         close(){}
       };
     });
     await p.goto(root.href);
     await p.evaluate(()=>{const s=MP.demoState();s.welcome=s.demo=s.settings.calm=false;s.settings.viewChosen=true;localStorage.setItem('moneypilot.v1',JSON.stringify(s));});
     await p.goto(new URL('#mehr/smarthome',root).href);await p.reload();
     const finance=await p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
     assert.equal(await p.locator('#shAlexa').count(),0);
     await p.goto(new URL('#mehr/smarthome?voice=1',root).href);
     await p.waitForFunction(()=>document.querySelector('#shVoice')?.open===true);
     assert.equal(calls.length,0);
     await p.goto(new URL('#mehr/einkauf',root).href);
     await p.goto(new URL('#mehr/smarthome',root).href);
     await p.fill('#shConnect [name=url]',host);
     await p.fill('#shConnect [name=token]','fake-token');
     await p.fill('#shConnect [name=entities]','light.test');
     await p.click('#shConnect button');
     await p.locator('#shEchoDiscover').waitFor();
     assert.equal(calls.length,1);
     await p.click('#shEchoDiscover');
     await p.locator('#shEchoSelect').waitFor();
     assert.equal(await p.locator('#shEchoSelect option').count(),2);
     await p.selectOption('#shEchoSelect',echo);
     assert.equal(await p.locator('[data-alexa-action]').count(),4);
     assert.ok(await p.isDisabled('[data-alexa-action=tvQuieter]'));
     assert.equal(calls.filter(c=>c.method==='POST').length,0);
     await p.click('#shEnable');
     assert.equal(await p.isDisabled('[data-alexa-action=tvQuieter]'),false);
     await p.click('[data-alexa-action=tvQuieter]');
     await p.locator('#shAlexaStatus',{hasText:'nicht bestätigt'}).waitFor();
     assert.deepEqual(calls.at(-1),{method:'POST',path:'/api/services/alexa_devices/send_text_command',body:{device_id:echo,text_command:'Fernseher leiser'}});
     await p.click('#shVoice summary');
     assert.ok(await p.locator('#shVoice').innerText().then(x=>x.includes('light.test')&&x.includes('Fernseher leiser')&&!x.includes('fake-token')));
     for(const width of [320,393,1280]){
        await p.setViewportSize({width,height:852});
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+width);
     }
     await p.selectOption('#shEchoSelect','');
     assert.equal(await p.locator('[data-alexa-action]').count(),0);
     await p.click('#shDisconnect');
     assert.equal(await p.locator('#shAlexa').count(),0);
     assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('fake-token')),false);
     assert.equal(await p.evaluate(()=>localStorage.getItem('moneypilot.v1')),finance);
     assert.deepEqual(errors,[]);
     console.log('PASS isolated 320/393/desktop Alexa UI, explicit choice and grant, no false state, Siri guidance, unchanged finance');
   }finally{await browser.close();}
 })().catch(e=>{console.error(e);process.exit(1)});
