// Run with the historical release commit in Git history and OpenSSL available.
// HTTPS on loopback exercises the real registration, cache and update path.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'), https=require('node:https'), http=require('node:http'), net=require('node:net'), path=require('node:path'), os=require('node:os');
const root=path.resolve(__dirname,'..');
const from=process.argv.includes('--from-04631')?'0.46.31':process.argv.includes('--from-04630')?'0.46.30':process.argv.includes('--from-0465')?'0.46.5':'0.46.6';
const release={
  '0.46.5':'49fd27115863d576e23cd02bc573b658bab823f3',
  '0.46.6':'f2aafadc4d12d9a1579e1d6d18078e6769b96afc',
  '0.46.30':'35240f4449283d216fd32b0610f42d72192dbf18',
  '0.46.31':'5e7375175316d25959d0d2f67eb83d03019640ea'
}[from];
const target=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/app\.js\?v=([\d.]+)/)?.[1];
assert.ok(target,'Current app version missing');
const prefix='/Toms-DIGITAL-SYSTEMS/';
const types={js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',webmanifest:'application/manifest+json',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml'};
const old=new Map();
for(const name of execFileSync('git',['ls-tree','-r','--name-only',release],{cwd:root,encoding:'utf8'}).split('\n')){
  if(/^(?:icons\/|fonts\/|lifeos\/)?[a-z0-9_.-]+$/i.test(name)&&Object.hasOwn(types,name.split('.').pop()))old.set(name,null);
}
let updated=false,offline=false,serverRequests=0;
function serve(req,res){
  if(offline){req.socket.destroy();return;}
  serverRequests++;
  const pathname=new URL(req.url,'https://localhost').pathname;
  const name=pathname.slice(prefix.length)||'index.html';
  const filename=path.join(root,name);
  // Real release assets may be added or removed between versions. Serve only known
  // static files within the release root, including the new shopping adapter.
  const validTarget=updated && /^(?:icons\/|fonts\/|lifeos\/)?[a-z0-9_.-]+$/i.test(name)
    && Object.hasOwn(types,name.split('.').pop()) && fs.existsSync(filename) && fs.statSync(filename).isFile();
  if(!pathname.startsWith(prefix)||!(updated?validTarget:old.has(name))){res.writeHead(404);res.end();return;}
  if(!updated&&!old.get(name))old.set(name,execFileSync('git',['show',release+':'+name],{cwd:root,maxBuffer:8e6}));
  res.writeHead(200,{'content-type':types[name.split('.').pop()],'cache-control':'no-cache'});
  res.end(updated?fs.readFileSync(path.join(root,name)):old.get(name));
}
(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cp-upgrade-'));
  let server,blockProxy,b;
  const tunnels=new Set();
  try{
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{cwd:tmp,stdio:'ignore'});
    server=https.createServer({key:fs.readFileSync(path.join(tmp,'key.pem')),cert:fs.readFileSync(path.join(tmp,'cert.pem'))},serve);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='https://127.0.0.1:'+server.address().port;
    // Isolate external requests at the browser transport rather than intercepting
    // every local request via CDP. Route interception can race service-worker
    // reloads; the HTTPS server and actual worker must handle local traffic unmocked.
    blockProxy=http.createServer((req,res)=>{res.writeHead(403);res.end();});
    blockProxy.on('connect',(req,socket,head)=>{
      if(offline){socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;}
      if(req.url!=='127.0.0.1:'+server.address().port){
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
      }
      const upstream=net.connect(server.address().port,'127.0.0.1');
      tunnels.add(socket);tunnels.add(upstream);
      socket.on('close',()=>{tunnels.delete(socket);upstream.destroy()});
      upstream.on('close',()=>{tunnels.delete(upstream);socket.destroy()});
      socket.on('error',()=>upstream.destroy());upstream.on('error',()=>socket.destroy());
      upstream.on('connect',()=>{socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);socket.pipe(upstream).pipe(socket)});
    });
    await new Promise(resolve=>blockProxy.listen(0,'127.0.0.1',resolve));
    b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
      proxy:{server:'http://127.0.0.1:'+blockProxy.address().port,bypass:'<-loopback>'},
      args:['--ignore-certificate-errors','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    const context=await b.newContext({...devices['iPhone 13'],viewport:{width:393,height:852},ignoreHTTPSErrors:true});
    const page=await context.newPage(),p=page, errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    const active=version=>p.waitForFunction(async v=>navigator.serviceWorker.controller &&
      (await caches.keys()).includes('mp-v'+v) &&
      (await caches.keys()).filter(k=>k.startsWith('mp-v')).length===1 &&
      (await caches.match('app.js',{ignoreSearch:true}))?.text().then(t=>t.includes('CentPilot v'+v)),version);
    const verify=async (version,p=page)=>{
      await p.tap('#setBtn');
      await p.waitForSelector('[data-act=guide]',{state:'attached'});
      // The guide moved into the intentionally collapsed advanced settings.
      const advanced=p.locator('.set-advanced');
      if(await advanced.count()) await advanced.locator('summary').click();
      await p.waitForSelector('[data-act=guide]:visible');
      if(version!==from) {
        assert.equal(await p.evaluate(()=>typeof window.CPShoppingList),'object','New shopping-list asset available after update');
        assert.equal(await p.evaluate(()=>typeof window.CPSmartHome),'undefined','Retired device control not loaded');
      }
      await p.tap('.tabs [data-v=mehr]');
      await p.waitForSelector('.mk-head');
      await p.waitForFunction(v=>document.querySelector('#view')?.innerText.includes('CentPilot v'+v),version);
      assert.ok((await p.innerText('#view')).includes('CentPilot v'+version));
      assert.equal(await p.locator('script[src^="app.js"]').getAttribute('src'),'app.js?v='+version);
    };
    const snapshot=(p=page)=>p.evaluate(()=>['','.geraet','.home','.einricht'].map(s=>localStorage.getItem('moneypilot.v1'+s)));
    await p.goto(origin+prefix);
    await active(from);
    await p.evaluate(()=>{
      const s=MP.demoState();s.demo=s.welcome=false;s.settings.viewChosen=true;
      if(!s.tx.length)throw Error('Missing synthetic transactions');
      localStorage.setItem('moneypilot.v1',JSON.stringify(s));
      localStorage.setItem('moneypilot.v1.geraet',JSON.stringify({theme:'dunkel',akzent:'violett',verbergen:true,bewegung:true}));
      localStorage.setItem('moneypilot.v1.home',JSON.stringify({v:1,v2:true,items:[['budget','s'],['fold']],hidden:['goals']}));
      localStorage.setItem('moneypilot.v1.einricht',JSON.stringify({fertig:true}));
    });
    await p.reload();await verify(from);
    const before=await snapshot();
    assert.ok(before.every(Boolean));
    updated=true;
    await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update();});
    await active(target);
    await p.goto(origin+prefix);
    await p.reload();await verify(target);
    assert.ok(JSON.stringify(before)===JSON.stringify(await snapshot()),'Storage changed on upgrade');
    assert.equal(await p.getAttribute('html','data-theme'),'dark');
    assert.ok(await p.evaluate(()=>document.documentElement.classList.contains('verbergen')));
    const pending=new Set();
    p.on('request',req=>pending.add(req));
    p.on('requestfinished',req=>pending.delete(req));
    p.on('requestfailed',req=>pending.delete(req));
    // Cut the actual browser transport, not just page-level CDP emulation,
    // which can leave the service worker's own network connection online.
    offline=true;
    for(const socket of tunnels)socket.destroy();
    server.closeAllConnections();
    const offlineRequests=serverRequests;
    try {
      // Trigger a real document reload from the page rather than CDP Page.reload.
      // Assert that it actually navigated and was served by the active worker.
      const [response]=await Promise.all([
        p.waitForNavigation({waitUntil:'load',timeout:15000}),
        p.evaluate(()=>{setTimeout(()=>location.reload(),0)})
      ]);
      assert.ok(response?.fromServiceWorker(),'Offline document reload must come from the service worker');
      assert.equal(await p.evaluate(()=>performance.getEntriesByType('navigation')[0]?.type),'reload');
    } catch(error) {
      console.error('Offline reload pending:',[...pending].map(req=>({type:req.resourceType(),url:req.url()})));
      throw error;
    }
    await verify(target);
    assert.ok(JSON.stringify(before)===JSON.stringify(await snapshot()),'Storage changed offline');
    // Also verify a freshly opened page offline, not just the existing tab.
    const reopened=await context.newPage();
    reopened.on('pageerror',e=>errors.push(e.message));
    reopened.setDefaultTimeout(15000);
    const offlinePage=await reopened.goto(origin+prefix,{waitUntil:'load',timeout:15000});
    assert.ok(offlinePage?.fromServiceWorker(),'Offline launch must come from the service worker');
    await verify(target,reopened);
    assert.ok(JSON.stringify(before)===JSON.stringify(await snapshot(reopened)),'Storage changed on offline launch');
    await reopened.close();
    assert.equal(serverRequests,offlineRequests,'Offline reload unexpectedly used the live HTTPS server');
    assert.deepEqual(errors,[]);
    console.log('PASS HTTPS '+from+' -> '+target+', controller, cache replacement, offline reload, 4 storage records byte-identical');
  }finally{
    await b?.close();for(const socket of tunnels)socket.destroy();server?.close();server?.closeAllConnections();blockProxy?.close();blockProxy?.closeAllConnections();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
