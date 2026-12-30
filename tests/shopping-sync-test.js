(async function syncTest(){
   const assert=require('node:assert/strict');
   for(const [adapter,HA] of [['legacy transport',require('../smart-home.js')],['list-only',require('../shopping-list.js')]]){
   const entity='todo.synthetic', list=[],calls=[];let offline=false,uid=0;
   const fetcher=async(url,opt)=>{
     if(offline)throw Error('offline');
     const data=JSON.parse(opt.body);assert.equal(data.entity_id,entity);
     calls.push({url,token:opt.headers.Authorization,data});
     if(url.includes('get_items'))return {ok:true,json:async()=>({service_response:{[entity]:{items:structuredClone(list)}}})};
     if(url.endsWith('add_item'))list.push({uid:String(++uid),summary:data.item,status:'needs_action'});
     else if(url.endsWith('update_item'))list.find(i=>i.uid===data.item).status=data.status;
     else throw Error('unexpected service');
     return {ok:true};
   };
   const one=HA.create({fetcher}),two=HA.create({fetcher}),url='https://home.example.invalid';
   const a=one.shopping({entity,url,token:'iphone-test'}),b=two.shopping({entity,url,token:'watch-test'});
   await a.read();await b.read();a.allow();b.allow();
   await a.add('Milch');assert.equal((await b.read())[0].name,'Milch');
   await b.complete('1');assert.equal((await a.read())[0].done,true);
   // Siri/Alexa user action simulated independently of CentPilot.
   list.push({uid:'spoken',summary:'Brot',status:'needs_action'});
   assert.equal((await a.read()).at(-1).name,'Brot');await assert.rejects(b.add('  brot  '),/Schon auf/);
   offline=true;const n=calls.length;await assert.rejects(a.add('Eier'),/nicht erreichbar/);assert.equal(calls.length,n);
   offline=false;await assert.rejects(a.add('Eier'),/aktualisieren/);await a.read();assert.equal(list.some(i=>i.summary==='Eier'),false);
   assert.equal(calls.filter(c=>c.url.endsWith('add_item')).length,1);
   a.close();await assert.rejects(a.read(),/getrennt/);assert.equal((await b.read()).length,2);
   console.log('PASS '+adapter+': two isolated shopping sessions, shared Alexa list, simulated Siri update, duplicate prevention, no offline auto-write');
   }
 })().catch(e=>{console.error(e);process.exit(1)});
