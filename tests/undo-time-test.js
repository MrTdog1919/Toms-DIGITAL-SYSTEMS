const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch();
 try{
  for(const old of [10,20]){
   const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:old===20?'reduce':'no-preference'});
   await p.route('**/*',r=>r.request().url().startsWith(process.argv[2])?r.continue():r.abort());
   await p.goto(process.argv[2]);
   await p.evaluate(v=>{
    const s=MP.demoState();s.demo=s.welcome=s.settings.calm=false;s.settings.viewChosen=true;s.settings.undoSec=v;
    localStorage.setItem('moneypilot.v1',JSON.stringify(s));
   },old);
   await p.reload();await p.click('[data-act=hbEdit]');
   const button=p.locator('#toast .undo');
   await p.click('[data-act=hbReset]');await p.mouse.move(0,0);
   await p.waitForTimeout(1700);assert.ok(await button.isVisible());
   await p.waitForTimeout(650);assert.ok(await button.isHidden());
   await p.click('[data-act=hbReset]');
   if(old===20){await p.mouse.move(0,0);await button.focus();}else await button.hover();
   await p.waitForTimeout(2300);assert.ok(await button.isVisible());
   if(old===20)assert.ok(await button.evaluate(el=>document.activeElement===el));
   await button.press('Enter');assert.ok(await button.isHidden());
   console.log('PASS',old,'legacy seconds, timed hide and interaction');
   await p.close();
  }
 }finally{await b.close();}
})();
