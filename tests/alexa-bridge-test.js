(async function testAlexa(){
  const assert=require('node:assert/strict');
  const HA=require('../smart-home.js');
  const echo='a'.repeat(32), other='b'.repeat(32), disabled='c'.repeat(32), foreign='d'.repeat(32);
  const registry=[
    {id:echo,model:'Echo Dot',name:'Wohnzimmer',identifiers:[['alexa_devices','do-not-retain']]},
    {id:other,model:'Echo Dot',name:'Zweiter Echo',identifiers:[['alexa_devices','private-id']]},
    {id:disabled,model:'Echo Dot',disabled_by:'user',identifiers:[['alexa_devices','x']]},
    {id:foreign,model:'Echo',name:'Nicht Alexa',identifiers:[['other','x']]},
    {id:'e'.repeat(32),model:'Camera',name:'Nicht Echo',identifiers:[['alexa_devices','x']]}
  ];
  let calls=[],sock=[],failed=false,service=true,hold=false,pending;
  class MockWS{
    constructor(url){assert.equal(url,'wss://home.example.invalid/api/websocket');sock.push(this);setImmediate(()=>this.onmessage?.({data:JSON.stringify({type:'auth_required'})}));}
    emit(v){setImmediate(()=>this.onmessage?.({data:JSON.stringify(v)}));}
    send(s){const m=JSON.parse(s);if(m.type==='auth'){assert.equal(m.access_token,'synthetic');this.emit({type:'auth_ok'});}
      else{assert.equal(m.type,'config/device_registry/list');this.emit({id:1,type:'result',success:true,result:registry});}}
    close(){this.closed=true;}
  }
  global.WebSocket=MockWS;
  const client=HA.create({timeoutMs:1000,fetcher:async(url,opts)=>{
    calls.push({url,method:opts.method,body:opts.body});
    assert.equal(opts.headers.Authorization,'Bearer synthetic');
    assert.equal(opts.redirect,'error');
    if(url.endsWith('/api/services'))return {ok:true,json:async()=>service?[{domain:'alexa_devices',services:{send_text_command:{}}}]:[]};
    if(url.endsWith('/api/states/light.test'))return {ok:true,json:async()=>({entity_id:'light.test',state:'off'})};
    assert.ok(url.endsWith('/api/services/alexa_devices/send_text_command'));
    if(hold)await new Promise(r=>pending=r);
    if(failed)return {ok:false,status:503};
    return {ok:true,json:async()=>{throw Error('must not read response states');}};
  }});
  await client.connect({url:'https://home.example.invalid',token:'synthetic',entities:'light.test'});
  assert.equal(calls.length,1); await assert.rejects(client.sendAlexa('tvQuieter'));
  assert.deepEqual(await client.discoverEchoes(),[{id:echo,name:'Wohnzimmer'},{id:other,name:'Zweiter Echo'}]);
  assert.ok(sock[0].closed);assert.throws(()=>client.selectEcho(disabled));assert.throws(()=>client.selectEcho(foreign));
  client.selectEcho(echo);await assert.rejects(client.sendAlexa('tvQuieter'));client.enableWrites();
  for(const action of ['__proto__','buy','camera','Fernseher leiser'])await assert.rejects(client.sendAlexa(action));
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
  assert.deepEqual(await client.sendAlexa('tvQuieter'),{sent:true,confirmed:false});
  assert.deepEqual(JSON.parse(calls.at(-1).body),{device_id:echo,text_command:'Fernseher leiser'});
  client.selectEcho('');await assert.rejects(client.sendAlexa('tvQuieter'));client.selectEcho(other);
  failed=true;const n=calls.length;await assert.rejects(client.sendAlexa('tvOff'),/503/);assert.equal(calls.length,n+1);
  failed=false;hold=true;const promise=client.sendAlexa('tvOn');await assert.rejects(client.sendAlexa('tvOn'),/läuft/);pending();await promise;hold=false;
  service=false;await assert.rejects(client.discoverEchoes(),/nicht verfügbar/);await assert.rejects(client.sendAlexa('tvQuieter'));
  client.disconnect();await assert.rejects(client.sendAlexa('tvOff'));
  console.log('PASS explicit Echo choice, registry privacy, fixed action allowlist, write grant, no retries, errors, disconnect and honest acknowledgement');
 })().catch(e=>{console.error(e);process.exit(1)});
