const assert = require('node:assert/strict');
const SH = require('../smart-home.js');
(async () => {
  const base = 'https://home.example.invalid';
  for (const url of ['http://192.0.2.1', 'https://a.example.invalid/api', 'https://u:p@a.example.invalid', 'https://a.example.invalid/?q=1', 'https://a.example.invalid/#foo', 'https://app.example.invalid']) assert.throws(() => SH.origin(url, 'https://app.example.invalid'));
  assert.equal(SH.origin(base + '/'), base);
  assert.deepEqual(SH.ids('light.a, fan.b light.a;switch.c'), ['light.a', 'fan.b', 'switch.c']);
  for (const text of ['camera.b', 'lock.front', 'person.a', 'light.a/../api', 'script.xyz', '', 'light.a?x=1']) assert.throws(() => SH.ids(text));
  const reqs = [], status = { 'light.a': 'off', 'fan.b': 'on' }; let browserFailure = false, responseStatus = 200, ignoreWrite = false;
  const fetcher = async (url, opts) => {
    reqs.push({url, opts});
    if (browserFailure) throw new Error('injected error with private data');
    const path = new URL(url).pathname;
    if (responseStatus !== 200) return {ok:false,status:responseStatus};
    if (opts.method === 'POST') { const raw = JSON.parse(opts.body); if (!ignoreWrite) status[raw.entity_id] = path.endsWith('turn_on') ? 'on' : 'off'; return {ok:true, json:()=>{throw Error('must not consume unrelated service data')}}; }
    const id = decodeURIComponent(path.split('/').pop());
    return {ok:true,json:async()=>({entity_id:id, state:status[id], attributes:{friendly_name:'Test <device>',private:'not returned'}})};
  };
  const c = SH.create({fetcher, appOrigin:'https://app.example.invalid'});
  assert.equal(SH.demo().length,2); assert.equal(reqs.length,0);
  const devices = await c.connect({url:base, token:'fake-test-token', entities:'light.a fan.b'});
  assert.equal(devices[0].state,'off'); assert.equal(devices[1].state,'on'); assert(!('private' in devices[0]));
  assert(reqs.every(r=>r.opts.method==='GET' && r.opts.redirect==='error' && r.opts.cache==='no-store' && r.opts.credentials==='omit' && r.opts.headers.Authorization==='Bearer fake-test-token' && !r.url.includes('fake-test-token')));
  await assert.rejects(c.set('light.a','on'),/nicht freigegeben/);
  c.enableWrites(); await assert.rejects(c.set('switch.c','on'),/ungültig/); await assert.rejects(c.set('light.a','toggle'),/ungültig/);
  assert.equal((await c.set('light.a','on')).state,'on'); assert.equal(reqs.filter(r=>r.opts.method==='POST').length,1); assert.equal(new URL(reqs.find(r=>r.opts.method==='POST').url).pathname,'/api/services/light/turn_on');
  await c.set('light.a','on'); assert.equal(reqs.filter(r=>r.opts.method==='POST').length,1);
  ignoreWrite=true; assert.equal((await c.set('light.a','off')).state,'on'); ignoreWrite=false;
  status['fan.b']='unavailable'; await assert.rejects(c.set('fan.b','off'),/nicht erreichbar/);
  responseStatus=401; assert.equal((await c.refresh())[0].state,'unavailable');
  c.disconnect(); assert(!c.connected()); assert(!c.writesEnabled()); await assert.rejects(c.set('light.a','off'),/nicht freigegeben/);
  browserFailure=true; await assert.rejects(c.connect({url:base,token:'fake-test-token',entities:'light.a'}),e=>e.message.includes('HTTPS')&&!e.message.includes('private data')); assert(!c.connected());
  const calls2=[], attrs={ 'light.color':{friendly_name:'Test',supported_color_modes:['rgb'],rgb_color:[22,33,44]},'light.simple':{supported_color_modes:['brightness']},'fan.purifier':{preset_modes:['auto','low'],preset_mode:'low'} };
  const fetcher2=async(url,o)=>{const path=new URL(url).pathname; calls2.push({path,method:o.method,body:o.body});
    if(o.method==='POST'){const j=JSON.parse(o.body);if(path.endsWith('/turn_on'))attrs[j.entity_id].rgb_color=j.rgb_color;if(path.endsWith('/set_preset_mode'))attrs[j.entity_id].preset_mode=j.preset_mode;return{ok:true};}
    const id=decodeURIComponent(path.split('/').pop());return{ok:true,json:async()=>({entity_id:id,state:'on',attributes:attrs[id]})};};
  const d=SH.create({fetcher:fetcher2});const selected=await d.connect({url:base,token:'fake-color',entities:'light.color light.simple fan.purifier'});
  assert.equal(selected[0].color,true);assert.equal(selected[1].color,undefined);assert.deepEqual(selected[2].presets,['auto','low']);
  await assert.rejects(d.setColor('light.color',[255,0,255]),/freigegeben/);await assert.rejects(d.setPreset('fan.purifier','auto'),/freigegeben/);
  d.enableWrites();
  await assert.rejects(d.setColor('light.color',[256,0,0]),/ungültig/);
  await assert.rejects(d.setColor('light.simple',[255,0,255]),/keine verfügbare/);
  await assert.rejects(d.setPreset('fan.purifier','unknown'),/verfügbaren/);
  assert.equal(calls2.filter(x=>x.method==='POST').length,0);
  assert.deepEqual((await d.setColor('light.color',[255,0,255])).rgb,[255,0,255]);assert.equal((await d.setPreset('fan.purifier','auto')).preset,'auto');
  assert.deepEqual(calls2.filter(x=>x.method==='POST').map(x=>[x.path,JSON.parse(x.body)]),[['/api/services/light/turn_on',{entity_id:'light.color',rgb_color:[255,0,255]}],['/api/services/fan/set_preset_mode',{entity_id:'fan.purifier',preset_mode:'auto'}]]);
  d.disconnect();await assert.rejects(d.setPreset('fan.purifier','low'),/freigegeben/);
  // Synthetic services deliberately ignore requests. Only readback may set the value.
  const posts=[];
  const level=SH.create({fetcher:async(url,opts)=>{
    if(opts.method==='POST'){posts.push([new URL(url).pathname,JSON.parse(opts.body)]);return {ok:true};}
    const id=new URL(url).pathname.split('/').pop();
    const attributes=id==='light.room'?{supported_color_modes:['brightness'],brightness:102}:
      id==='fan.room'?{supported_features:1,percentage:25}:{};
    return {ok:true,json:async()=>({entity_id:id,state:'on',attributes})};
  }});
  await level.connect({url:base,token:'fake',entities:'light.room fan.room switch.plug'});
  await assert.rejects(level.setLevel('light.room',90));
  level.enableWrites();
  for(const [id,v] of [['switch.plug',20],['camera.test',10],['light.foreign',45],['fan.room',101],['fan.room',-1]])
    await assert.rejects(level.setLevel(id,v));
  assert.equal((await level.setLevel('light.room',90)).level,40);
  assert.equal((await level.setLevel('fan.room',70)).level,25);
  assert.deepEqual(posts,[['/api/services/light/turn_on',{entity_id:'light.room',brightness_pct:90}],
    ['/api/services/fan/set_percentage',{entity_id:'fan.room',percentage:70}]]);
  level.disconnect();
  console.log('Smart Home: URL, Allowlist, Demo, Read-only, opt-in, service calls, confirmed state, failures and disconnect passed.');
})().catch(e=>{console.error(e);process.exit(1);});
