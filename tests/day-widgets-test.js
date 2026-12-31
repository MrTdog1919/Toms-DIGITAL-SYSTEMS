// Five simulated paths, no external traffic or real accounts.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const url=new URL(process.argv[2]||'http://127.0.0.1:8000/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try {
  const p=await b.newPage({...devices['iPhone 13'],viewport:{width:393,height:852},serviceWorkers:'block',reducedMotion:'reduce'});
  await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url.href);
  await p.evaluate(()=>{
   const s=MP.demoState();
   s.demo=s.welcome=s.settings.calm=false;
   s.settings.viewChosen=true;
   localStorage.setItem('moneypilot.v1',JSON.stringify(s));
   const day=LP.empty();
   LP.addTask(day,{title:'Pflanzen gießen',due:LP.localToday()});
   localStorage.setItem('lifeos.v1',LP.serialize(day));
  });
  const click=q=>p.locator(q).first().click();
  const home=async()=>{await click('.tabs [data-v=heute]');await p.waitForSelector('.day-apps')};
  const data=()=>p.evaluate(()=>localStorage.getItem('moneypilot.v1'));
  await p.reload();
  await p.waitForSelector('.day-apps');
  const before=await data();
  for(const q of ['.hero-konto','.hero .big']){
   assert.match(await p.innerText(q),/€/);
   assert.ok(await p.locator(q).evaluate(e=>e.getBoundingClientRect().bottom<innerHeight));
  }
  assert.ok(await p.locator('.hero-konto .pi svg').count()>0);
  assert.ok(await p.locator('.hero .pi svg').count()>0);
  console.log('1 Budget und Konto sichtbar');
  assert.match(await p.innerText('.day-green'),/1 heute fällig/);
  await click('.day-green');
  await p.frameLocator('.lo-frame').getByText('Pflanzen gießen',{exact:true}).first().waitFor();
  await home();
  const hide=await p.addStyleTag({content:'.day-apps b,.day-apps small{visibility:hidden}'});
  assert.ok(await p.locator('.day-date').isVisible());
  assert.ok(await p.locator('.day-blue').getAttribute('aria-label'));
  await click('.day-date');
  await p.waitForSelector('iframe[src$="#heute"]');
  await hide.evaluate(e=>e.remove());
  await home();
  console.log('2 Fällige Aufgabe und Kalender');
  await p.evaluate(()=>localStorage.setItem('moneypilot.v1.geraet',JSON.stringify({kontrast:true,fs:'gross'})));
  await p.reload();
  await p.waitForSelector('html.kontrast.fs-gross .day-apps');
  await click('.cp-hero-action[href="#ausblick"]');
  await p.locator('#view h1').filter({hasText:'Ausblick'}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await home();
  console.log('3 Ausblick');
  await p.evaluate(()=>localStorage.setItem('moneypilot.v1.sh-config',JSON.stringify({url:'https://home.example.invalid',entities:'light.test'})));
  await p.reload();
  await p.waitForSelector('.day-orange');
  assert.equal(await p.locator('.day-orange').getAttribute('href'),'#ausblick','Ausblick bleibt auch bei alter Smart-Home-Konfiguration der Shortcut');
  await click('.tabs [data-v=mehr]');
  assert.equal(await p.locator('#view a[href*="smarthome"]').count(),0);
  await p.goto(url.href+'#mehr/smarthome');
  await p.waitForFunction(()=>location.hash==='#mehr');
  assert.equal(await p.locator('[data-sh-id]').count(),0);
  await home();
  console.log('4 Alter Gerätesetup-Link führt zu Mehr');
  await click('.day-eye');
  await p.waitForSelector('html.verbergen .hero .eur');
  await click('.tabs [data-v=umsaetze]');
  await p.waitForSelector('#view .eur');
  await home();
  await p.waitForSelector('.day-eye[aria-pressed=true]');
  assert.equal(before===await data(),true,'Finanzspeicher unverändert');
  assert.deepEqual(errors,[]);
  console.log('5 Privatsphäre und Finanzspeicher');
 } finally {await b.close()}
})();
