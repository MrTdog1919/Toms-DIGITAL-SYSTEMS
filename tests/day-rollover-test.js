// Real synthetic day rollover on an iPhone-sized native webview. No external traffic or data.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const root=new URL(process.argv[2]||'http://localhost:8000/native/www/');
assert.ok(['127.0.0.1','localhost'].includes(root.hostname));
(async()=>{
  const b=await chromium.launch();
  try {
    const ctx=await b.newContext({...devices['iPhone 13'],timezoneId:'Europe/Berlin',serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===root.origin?r.continue():r.abort());
    await ctx.addInitScript(()=>{
      window.__w=[];
      window.Capacitor={isPluginAvailable:n=>n==='CentPilotWidget',registerPlugin:()=>({update:o=>{window.__w.push(JSON.parse(o.data));return Promise.resolve()}})};
    });
    const p=await ctx.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-28T22:55:00Z'));
    await p.goto(root.href);
    await p.waitForFunction(()=>typeof MP!=='undefined'&&typeof LP!=='undefined');
    await p.evaluate(()=>{
      const s=MP.demoState();
      s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.betaSince=Date.now();s.settings.viewChosen=true;
      localStorage.setItem('moneypilot.v1',JSON.stringify(s));
      const plan=LP.empty();
      LP.addTask(plan,{title:'TOMORROW_TASK',due:'2026-12-29',prio:1});
      LP.addEvent(plan,{title:'TOMORROW_EVENT',date:'2026-12-29',start:'10:00',end:'11:00'});
      localStorage.setItem('lifeos.v1',LP.serialize(plan));
    });
    await p.reload();
    await p.waitForSelector('.basketLink');
    const before=await p.evaluate(()=>({widget:window.__w.at(-1),title:document.querySelector('.h1-tag')?.innerText}));
    assert.match(before.title,/28\./);
    assert.equal(before.widget.plan,'0 Termine \u00b7 0 Aufgaben f\u00e4llig');
    const records=await p.evaluate(()=>['moneypilot.v1','lifeos.v1'].map(k=>localStorage.getItem(k)));
    // Keep an expense form open at midnight: the widget must refresh, the app must not erase the entry.
    await p.locator('#addBtn').click();
    await p.waitForSelector('#sheet:not([hidden])');
    const input=p.locator('#sheet input:not([type=hidden]):not([type=checkbox])').first();
    await input.fill('17');
    await p.clock.setFixedTime(new Date('2026-12-28T23:05:00Z'));
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(()=>window.__w.at(-1)?.plan==='1 Termin \u00b7 1 Aufgabe f\u00e4llig');
    assert.equal(await input.inputValue(),'17');
    assert.ok(await p.locator('#sheet').isVisible());
    assert.match(await p.locator('.h1-tag').innerText(),/28\./);
    // Closing (without saving) and focusing again allows Today to redraw.
    await p.evaluate(()=>{document.activeElement?.blur();document.querySelector('#sheet [data-close]').click();});
    await p.waitForSelector('#sheet',{state:'hidden'});
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await p.waitForFunction(()=>/29\./.test(document.querySelector('.h1-tag')?.innerText||''));
    assert.deepEqual(await p.evaluate(()=>['moneypilot.v1','lifeos.v1'].map(k=>localStorage.getItem(k))),records);
    assert.deepEqual(errors,[]);
    console.log('PASS midnight: fresh widget, unsaved expense preserved, Today refresh, stored records unchanged');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
