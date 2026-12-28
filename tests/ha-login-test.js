// Entirely intercepted production origin, no upstream requests or physical devices.
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const {createHash}=require('node:crypto');
const path=require('node:path'), fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const app='https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/', ha='https://home.local';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const c=await browser.newContext({...devices['iPhone 13'],viewport:{width:393,height:852},serviceWorkers:'block',colorScheme:'light'});
    c.setDefaultTimeout(12000); c.setDefaultNavigationTimeout(60000);
    let lamp='on',late=false,stream,feeds=0,brightness=128,mode='ok', challenge, tokens=0, revokes=0, lastState;
    const calls=[],errors=[];
    c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    await c.route('**/*',async r=>{
      const req=r.request(), u=new URL(req.url());
      if(u.href.startsWith(app)){
        if(mode==='callback' && u.pathname.endsWith('/ha-callback.html')){
          const channel=JSON.stringify('centpilot-ha-'+lastState);
          return r.fulfill({contentType:'text/html',body:'<script>new BroadcastChannel('+channel+').postMessage({callback:"https://wrong.invalid/",state:'+JSON.stringify(lastState)+',code:"mockCode"})</script>'});
        }
        const file=path.resolve(root,u.pathname.slice(new URL(app).pathname.length)||'index.html');
        return file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?r.fulfill({path:file}):r.abort();
      }
      if(u.origin!==ha)return r.abort();
      const headers={'access-control-allow-origin':new URL(app).origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,GET,OPTIONS'};
      if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
      if(u.pathname==='/auth/authorize'){
        const q=u.searchParams, state=q.get('state');
        assert.match(state,/^[0-9a-f]{64}$/);
        assert.notEqual(lastState,state);lastState=state;
        assert.equal(q.get('client_id'),app);
        assert.equal(q.get('redirect_uri'),app+'ha-callback.html');
        assert.equal(q.get('code_challenge_method'),'S256');
        challenge=q.get('code_challenge');
        const back=app+'ha-callback.html?state='+(mode==='state'?'f'.repeat(64):state)+
          (mode==='cancel'?'&error=access_denied':'&code=mockCode')+(mode==='duplicate'?'&code=second':'');
        return r.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(back)+')</script>'});
      }
      if(u.pathname==='/auth/token'){
        tokens++;
        const b=new URLSearchParams(req.postData());
        assert.equal(b.get('code'),'mockCode');
        assert.equal(b.get('client_id'),app);
        assert.equal(createHash('sha256').update(b.get('code_verifier')).digest('base64url'),challenge);
        if(mode==='offline')return r.abort();
        if(mode==='error')return r.fulfill({headers,status:401});
        if(mode==='redirect')return r.fulfill({headers:{...headers,location:'https://wrong.invalid/'},status:307});
        return r.fulfill({headers,json:{access_token:'mockAccess',refresh_token:'mockRefresh',token_type:'Bearer',expires_in:mode==='expire'?3:1800}});
      }
      if(u.pathname==='/auth/revoke'){revokes++;return r.fulfill({headers,status:200,body:''});}
      calls.push([req.method(),u.pathname]);
      assert.equal(req.headers().authorization,'Bearer mockAccess');
      if(u.pathname==='/api/services/light/turn_off'){
        assert.deepEqual(req.postDataJSON(),{entity_id:'light.room'});
        setTimeout(()=>{lamp='off';},500); // delayed device, no WS event
        return r.fulfill({headers,json:[]});
      }
      if(u.pathname==='/api/states/light.room'&&late){
        late=false;
        await new Promise(done=>setTimeout(done,2100));
        return r.fulfill({headers,json:{entity_id:'light.room',state:'on',attributes:{}}});
      }
      if(u.pathname==='/api/states/light.room')return r.fulfill({headers,json:{entity_id:'light.room',state:lamp,attributes:{friendly_name:'Leselampe',supported_color_modes:['rgb'],brightness}}});
      if(u.pathname==='/api/services/todo/get_items')return r.fulfill({headers,json:{service_response:{'todo.shop':{items:[]}}}});
      return r.abort();
    });
    await c.routeWebSocket('**/*',ws=>{
      assert.equal(ws.url(),'wss://home.local/api/websocket');
      const send=m=>ws.send(JSON.stringify(m));
      ws.onMessage(raw=>{
        const msg=JSON.parse(raw);
        if(msg.type==='auth'){assert.equal(msg.access_token,'mockAccess');return send({type:'auth_ok'});}
        if(msg.entity_ids){
          assert.deepEqual(msg,{id:1,type:'subscribe_entities',entity_ids:['light.room']});
          stream=ws;feeds++;
          send({type:'result',id:1,success:true});
          send({type:'event',id:1,event:{a:{'light.room':{}}}});
          return;
        }
        assert.deepEqual(msg,{id:1,type:'subscribe_entities',include:{domains:['light','switch','fan','todo']}});
        send({type:'result',id:1,success:true});
        const entry=(friendly_name,device_class)=>({a:{friendly_name,device_class}});
        send({type:'event',id:1,event:{a:{'light.room':entry('Leselampe'),'fan.table':entry('Ventilator'),
          'switch.plug':entry('Steckdose','outlet'),'todo.shop':entry('Einkaufsliste'),
          'camera.test':entry('Gesperrt'),'switch.camera':entry('Gesperrt','switch'),'microphone.test':entry('Gesperrt')}}});
      });
      send({type:'auth_required'});
    });
    const p=await c.newPage();
    await p.goto(app);
    await p.evaluate(()=>{
      const s=MP.demoState();s.demo=s.welcome=s.settings.calm=false;s.settings.viewChosen=true;
      localStorage.setItem('moneypilot.v1',JSON.stringify(s));
    });
    await p.reload();
    const finance=()=>p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
    const before=await finance();
    await p.goto(app+'#mehr/smarthome');
    const tap=s=>p.locator(s).first().tap();
    const shot=async name=>{
      for(const colorScheme of ['light','dark']){
        await p.emulateMedia({colorScheme});
        await p.waitForTimeout(280);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'-'+colorScheme+'.png'});
      }
    };
    const start=async (m,url=ha)=>{
      mode=m; console.log(m);
      await p.fill('#shLogin input',url);

      await tap('#shLogin button');
    };
    await p.fill('#shLogin input',ha);
    await p.locator('#shLogin input').blur();
    await shot('login');
    for(const m of ['host','state','callback','duplicate','cancel','error','offline','redirect']){
      const n=tokens;
      await start(m,m==='host'?'https://wrong.invalid':ha);
      await p.waitForSelector('#shLogin');
      assert.ok(await p.innerText('.sh-note'));
      assert.equal(tokens,n+Number(['error','offline','redirect'].includes(m)));
    }
    await start('ok');
    await p.waitForSelector('#shPick');
    assert.equal(await p.locator('#shPick input').count(),4);
    assert.equal(await p.locator('#shPick :checked').count(),0);
    assert.deepEqual(calls,[]);
    await shot('choose');
    await tap('[value="light.room"]');await tap('[value="todo.shop"]');await tap('#shPick button');
    await p.waitForSelector('#shEnable');
    assert.equal(await p.locator('[data-sh-id]:enabled').count(),0);
    const live=()=>p.waitForFunction(()=>document.querySelector('#shStream')?.textContent==='Live');
    await live();
    assert.equal(await p.locator('[data-level]').isDisabled(),true);
    stream.send(JSON.stringify({type:'event',id:1,event:{c:{'camera.test':{},'light.foreign':{}}}}));
    await p.waitForTimeout(350);
    assert.equal(calls.length,2);
    await tap('[data-rename]');
    const alias=p.locator('#lampName input');
    await alias.fill('<script>');
    await alias.press('Enter');
    await p.waitForSelector('#lampName [role=alert]:not(:empty)');
    await alias.fill(' Sofa  links ');
    await alias.press('Enter');
    const name=()=>p.innerText('.sh-device-title b');
    assert.match(await name(),/Sofa links/);
    assert.equal(calls.length,2);
    brightness=204;
    stream.send(JSON.stringify({type:'event',id:1,event:{c:{'light.room':{s:'off',a:{brightness:0}}}}}));
    await p.waitForFunction(()=>document.querySelector('[data-level]')?.value==='80');
    assert.equal(await p.innerText('.sh-device-state'),'An');
    stream.close();
    await p.waitForFunction(()=>document.querySelector('#shStream')?.textContent.includes('Offline'));
    assert.doesNotMatch(await p.innerText('.sh-status'),/verbunden/i);
    assert.equal(await p.inputValue('[data-level]'),'80','Last confirmed value while offline');
    brightness=153;
    await live();
    assert.equal(feeds,2);
    assert.match(await name(),/Sofa links/);
    assert.match(await p.innerText('.sh-status'),/verbunden/i);
    assert.equal(await p.inputValue('[data-level]'),'60');
    if(process.env.SHOTS)await shot('live');
    await tap('#view a[href="#mehr/einkauf"]');
    await p.waitForSelector('#basketAllow:enabled');
    assert.deepEqual(calls,[...Array(4).fill(['GET','/api/states/light.room']),['POST','/api/services/todo/get_items']]);
    await p.goBack();await live();
    p.once('dialog',d=>d.accept());
    await tap('#shEnable');
    late=true;
    stream.send(JSON.stringify({type:'event',id:1,event:{c:{'light.room':{'+':{s:'on'}}}}}));
    for(let n=0;late&&n<30;n++)await p.waitForTimeout(30);
    assert.equal(late,false);
    await tap('[data-sh-state=off]');
    await p.waitForTimeout(250);
    assert.doesNotMatch(await p.innerText('#view'),/Gerätestatus bestätigt/);
    await p.waitForTimeout(2300);
    assert.equal(lamp,'off');
    assert.equal(await p.innerText('.sh-device-state'),'Aus','Delayed state without push and late old GET');
    assert.equal(calls.filter(([,url])=>url.endsWith('/turn_off')).length,1);
    assert.equal(await p.isEnabled('[data-sh-state=on]'),true);
    await tap('#view a[href="#mehr/einkauf"]');await p.waitForSelector('#basketAllow:enabled');
    assert.doesNotMatch(await p.evaluate(()=>JSON.stringify([sessionStorage,localStorage,location.href])),/mockAccess|mockRefresh|mockCode/);
    assert.ok(before===await finance());
    await p.goto(app+'#mehr/smarthome');
    await p.reload();await p.waitForSelector('#shLogin');
    await start('ok');await tap('[value="light.room"]');await tap('[value="todo.shop"]');await tap('#shPick button');await live();
    assert.equal(await p.locator('[data-sh-id]:enabled').count(),0,'No write permission after restart');
    await tap('#view a[href="#mehr/einkauf"]');await p.waitForSelector('#basketAllow:enabled');
    assert.equal(await p.innerText('#basketAllow'),'Schreiben freigeben');
    await p.goBack();await live();
    assert.match(await name(),/Sofa links/);
    await tap('[data-rename]');await tap('#lampReset');
    assert.match(await name(),/Leselampe/);
    await p.reload();await p.waitForSelector('#shLogin');
    await start('expire');await p.waitForSelector('#shPick');await p.waitForSelector('#shLogin');
    assert.ok(revokes>=1);
    assert.ok(before===await finance());
    assert.deepEqual(errors,[]);
    console.log('PASS isolated iPhone login, PKCE, state, host, duplicate, cancel, auth failure, offline, redirect, selection, permissions, storage, finances, reload, expiry');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
