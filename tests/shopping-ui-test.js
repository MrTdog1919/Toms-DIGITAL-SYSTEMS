const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const root=new URL(process.argv[2]||'http://localhost:8000/');
assert.ok(['127.0.0.1','localhost'].includes(root.hostname));
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try{
 const p=await browser.newPage({...devices['iPhone 13'],viewport:{width:393,height:852},colorScheme:'light',serviceWorkers:'block'});
 const host='https://home.example.invalid', entity='todo.test_list', calls=[], errors=[];
 const rows=['Milch','Brot','Äpfel'].map((summary,i)=>({uid:String(i+1),summary,status:'needs_action'}));
 let fail=0;
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',d=>d.accept());
 await p.route('**/*',async r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin===root.origin)return r.continue();
   if(u.origin!==host)return r.abort();
   const headers={'access-control-allow-origin':root.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
   if(q.method()==='OPTIONS')return r.fulfill({headers,status:204});
   assert.equal(q.method(),'POST');
   assert.equal(q.headers().authorization,'Bearer fake-test-secret');
   const data=q.postDataJSON();
   assert.equal(data.entity_id,entity);
   const action=u.pathname+u.search;
   calls.push(action);
   if(fail===1)return r.abort();
   if(fail)return r.fulfill({headers,status:fail});
   if(action==='/api/services/todo/get_items?return_response')return r.fulfill({headers,json:{service_response:{[entity]:{items:rows}}}});
   if(action==='/api/services/todo/add_item')rows.push({uid:'99',summary:data.item,status:'needs_action'});
   else {
     assert.equal(action,'/api/services/todo/update_item');
     assert.equal(data.status,'completed');
     rows.find(i=>i.uid===data.item).status=data.status;
   }
   return r.fulfill({headers,json:[]});
 });
 await p.addInitScript(()=>{
   const interval=window.setInterval;
   window.setInterval=(fn,ms,...args)=>{
     if(ms===15000 && String(fn).includes('basketVisible')) window.testPoll=fn;
     return interval(fn,ms,...args);
   };
 });
 await p.goto(root.href);
 await p.evaluate(()=>{const s=MP.demoState();s.welcome=s.demo=s.settings.calm=false;s.settings.viewChosen=true;localStorage.setItem('moneypilot.v1',JSON.stringify(s));});
 await p.reload();
 await p.click('.basketLink');
 assert.equal(await p.isVisible('#basketConnect'),false);
 await p.fill('#localBasketItem','Lokale Haferflocken');
 await p.click('#localBasketAdd button');
 await p.getByRole('button',{name:'Lokale Haferflocken'}).waitFor();
 await p.getByRole('button',{name:'Lokale Haferflocken'}).click();
 assert.equal(await p.getByRole('button',{name:'Lokale Haferflocken'}).getAttribute('aria-pressed'),'true');
 await p.reload();
 await p.getByRole('button',{name:'Lokale Haferflocken'}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Lokale Haferflocken'}).getAttribute('aria-pressed'),'true');
 assert.equal(calls.length,0);
 await p.getByRole('button',{name:'Lokale Haferflocken'}).click();
 assert.equal(await p.getByRole('button',{name:'Lokale Haferflocken'}).getAttribute('aria-pressed'),'false');
 await p.getByRole('button',{name:'Lokale Haferflocken'}).click();
 await p.click('[data-local-clear]');
 assert.equal(await p.getByRole('button',{name:'Lokale Haferflocken'}).count(),0);
 assert.equal(calls.length,0);
 await p.click('#basketConnection summary');
  await p.fill('#basketConnect [name=url]',host);
 await p.fill('[name=token]','fake-test-secret');
 await p.fill('[name=entity]',entity);
 await p.click('#basketConnect button');
 const info=t=>p.locator('#basketInfo',{hasText:t}).waitFor();
 await info('Nur lesen');
 await p.locator('#basketVoice summary').click();
 assert.ok(await p.locator('#basketVoice').getByText(entity,{exact:true}).isVisible());
 assert.equal(await p.locator('#basketVoice a[href="shortcuts://create-shortcut"]').count(),1);
 assert.ok(await p.locator('#basketVoice').innerText().then(x=>x.includes('todo.add_item')&&!x.includes('fake-test-secret')));
 await p.locator('#basketVoice summary').click();
 assert.ok(await p.isDisabled('[data-buy="0"]'));
 const count=calls.length;
 await p.evaluate(()=>{
   Object.defineProperty(document,'hidden',{value:true,configurable:true});
   window.testPoll();
   delete document.hidden;
 });
 await p.waitForTimeout(100);
 assert.equal(calls.length,count);
 rows.push({uid:'spoken',summary:'Käse',status:'needs_action'});
 await p.evaluate(()=>window.testPoll());
 await p.getByText('Käse',{exact:true}).waitFor();
 await p.click('#basketAllow');
 for(const width of [320,390,393]){
   await p.setViewportSize({width,height:852});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 if(process.env.SHOP_SHOT)await p.screenshot({path:process.env.SHOP_SHOT});
 await p.click('[data-buy="3"]');
 await info('Schreiben aktiv');
 assert.equal(rows[3].status,'completed');
 assert.match(calls.at(-1),/get_items/);
 const add=async name=>{await p.fill('#basketAdd input',name);await p.click('#basketAdd button');};
 await add('Eier');
 await p.getByText('Eier',{exact:true}).waitFor();
 await add(' eier ');
 await info('Schon auf');
 assert.equal(calls.filter(x=>x.endsWith('add_item')).length,1);
 fail=1;await p.click('#basketRefresh');await info('nicht erreichbar');
 assert.ok(await p.isDisabled('#basketAdd button'));
 fail=401;await p.click('#basketRefresh');await info('Zugriff abgelehnt');
 assert.ok(await p.isVisible('#basketConnect'));
 assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('fake-test-secret')),false);
 await p.goto(new URL('freund/#mehr/einkauf',root).href);
 await p.waitForSelector('#view');
 assert.equal(await p.locator('#basketConnect,#basketRows,.basketLink').count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS Alexa simulation, manual refresh, read-only, UID check, add, duplicate, network loss, auth, storage, 320/390/393');
 }finally{await browser.close()}
})();
