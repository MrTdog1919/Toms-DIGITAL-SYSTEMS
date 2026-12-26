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
  console.log('Smart Home: URL, Allowlist, Demo, Read-only, opt-in, service calls, confirmed state, failures and disconnect passed.');
})().catch(e=>{console.error(e);process.exit(1);});
