// Run with the historical release commit in Git history and OpenSSL available.
// HTTPS on loopback exercises the real registration, cache and update path.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'), https=require('node:https'), path=require('node:path'), os=require('node:os');
const root=path.resolve(__dirname,'..');
const from=process.argv.includes('--from-04630')?'0.46.30':process.argv.includes('--from-0465')?'0.46.5':'0.46.6';
const release={
  '0.46.5':'49fd27115863d576e23cd02bc573b658bab823f3',
  '0.46.6':'f2aafadc4d12d9a1579e1d6d18078e6769b96afc',
  '0.46.30':'35240f4449283d216fd32b0610f42d72192dbf18'
}[from];
const target=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/app\.js\?v=([\d.]+)/)?.[1];
assert.ok(target,'Current app version missing');
const prefix='/Toms-DIGITAL-SYSTEMS/';
const types={js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',webmanifest:'application/manifest+json',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml'};
const old=new Map();
for(const name of execFileSync('git',['ls-tree','-r','--name-only',release],{cwd:root,encoding:'utf8'}).split('\n')){
  if(/^(?:icons\/|fonts\/|lifeos\/)?[a-z0-9_.-]+$/i.test(name)&&Object.hasOwn(types,name.split('.').pop()))old.set(name,null);
}
let updated=false;
function serve(req,res){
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
  let server,b;
  try{
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{cwd:tmp,stdio:'ignore'});
    server=https.createServer({key:fs.readFileSync(path.join(tmp,'key.pem')),cert:fs.readFileSync(path.join(tmp,'cert.pem'))},serve);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='https://127.0.0.1:'+server.address().port;
    b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--ignore-certificate-errors','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    const context=await b.newContext({...devices['iPhone 13'],viewport:{width:393,height:852},ignoreHTTPSErrors:true});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const p=await context.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    const active=version=>p.waitForFunction(async v=>navigator.serviceWorker.controller &&
      (await caches.keys()).includes('mp-v'+v) &&
      (await caches.keys()).filter(k=>k.startsWith('mp-v')).length===1 &&
      (await caches.match('app.js',{ignoreSearch:true}))?.text().then(t=>t.includes('CentPilot v'+v)),version);
    const verify=async version=>{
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
    const snapshot=()=>p.evaluate(()=>['','.geraet','.home','.einricht'].map(s=>localStorage.getItem('moneypilot.v1'+s)));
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
    await context.setOffline(true);
    await p.reload();await verify(target);
    assert.ok(JSON.stringify(before)===JSON.stringify(await snapshot()),'Storage changed offline');
    assert.deepEqual(errors,[]);
    console.log('PASS HTTPS '+from+' -> '+target+', controller, cache replacement, offline reload, 4 storage records byte-identical');
  }finally{
    await b?.close();server?.close();server?.closeAllConnections();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
