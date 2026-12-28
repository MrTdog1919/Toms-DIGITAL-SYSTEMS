// Synthetic credentials only; validate allowlist, encryption and independent merge time.
const assert=require('node:assert/strict'),MP=require('../core');
(async()=>{
 const x={v:1,mt:100,enabled:true,url:'https://demo.ts.net',entities:['light.room','fan.air','light.room'],todo:'todo.shop',aliases:{'light.room':'Sofa','camera.x':'forbidden'},token:'dummy-ha-secret',refresh_token:'dummy-refresh',writes:true};
 const normalized=MP.normalizeSmartHomeSetup(x);
 assert.deepEqual(normalized,{v:1,mt:100,enabled:true,url:'https://demo.ts.net',entities:['light.room','fan.air'],todo:'todo.shop',aliases:{'light.room':'Sofa'}});
 for(const url of ['http://demo.ts.net','https://someone:password@demo.ts.net','https://demo.ts.net/path','https://demo.ts.net/?secret=abc','https://public.example','https://mrtdog1919.github.io']){
   assert.equal(MP.normalizeSmartHomeSetup({...x,url}),null,url);
 }
 for(const entities of [['camera.x'],['switch.bad/path'],Array.from({length:21},(_,i)=>'light.a'+i)])assert.equal(MP.normalizeSmartHomeSetup({...x,entities}),null);
 assert.equal(MP.normalizeSmartHomeSetup({...x,todo:'sensor.x'}),null);
 assert.deepEqual(MP.normalizeSmartHomeSetup({...x,aliases:{'light.room':'<script>'}}).aliases,{});
 const a=MP.emptyState();a.smartHomeSetup=x;a.sync={token:'dummy-sync'};a.mt=10;
 const payload=MP.sharedPart(a);
 assert(!JSON.stringify(payload).match(/dummy-ha-secret|dummy-refresh|dummy-sync|forbidden|"writes"/));
 const cipher=await MP.seal(payload,'example-test-only');
 assert(!JSON.stringify(cipher).includes('demo.ts.net'));
 const remote=await MP.unseal(cipher,'example-test-only');
 assert.deepEqual(remote.smartHomeSetup,normalized);
 await assert.rejects(MP.unseal(cipher,'wrong'));
 const b=MP.emptyState();b.mt=9999;
 assert.deepEqual(MP.mergeState(b,remote).smartHomeSetup,normalized,'unrelated newer finance state does not erase setup');
 const tomb={v:1,mt:101,enabled:false};
 const disabled={...remote,mt:1,smartHomeSetup:tomb};
 assert.deepEqual(MP.mergeState(a,disabled).smartHomeSetup,tomb,'removal survives stale device');
 assert.deepEqual(MP.mergeState(disabled,a).smartHomeSetup,tomb);
 const alias={...normalized,mt:103,aliases:{'light.room':'TV'}};
 assert.deepEqual(MP.mergeState({...b,smartHomeSetup:alias},remote).smartHomeSetup,alias);
 assert.deepEqual(MP.normalizeSmartHomeSetup({...x,enabled:false}),{v:1,mt:100,enabled:false});
 console.log('HA setup: allowlist, no secrets, encrypted two-device transfer, independent merge, deletion and alias changes OK');
})().catch(e=>{console.error(e);process.exit(1)});
