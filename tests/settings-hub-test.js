// Settings hub: real UI in a fresh browser, synthetic data only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://localhost:8000/';
const key = process.argv[3] || 'moneypilot.v1';
(async () => {
  const b = await chromium.launch();
  try {
    for (const [width, height, theme] of [[320,568,'hell'],[393,852,'hell'],[393,852,'dunkel']]) {
      const p = await b.newPage({ viewport:{width,height}, serviceWorkers:'block', reducedMotion:'reduce' });
      const errs=[], outside=[];
      p.on('pageerror', e => errs.push(e.message));
      await p.route('**/*',r => { if(r.request().url().startsWith(url))return r.continue();outside.push(r.request().url());return r.abort(); });
      await p.route('**/app.js*',async r=>{
        const response=await r.fetch(); const source=await response.text();
        const i=source.lastIndexOf('}');
        await r.fulfill({response,body:source.slice(0,i)+"\n"+"window.__settingsStatusTest=()=\u003e{\n        const save={sync:S.sync,gc:gc.st,pf:pf.st,konto:gc.konto};\n        try {\n          S.sync={token:\u0027dummy-not-real\u0027};\n          gc.st={connected:true};pf.st={abgelaufen:true};gc.konto={};\n          const rows=setConnectionRows();\n          return {calendar:setConnectionStatus(\u0027kalender\u0027),mail:setConnectionStatus(\u0027postfach\u0027),rows,tokenLeaked:rows.includes(\u0027dummy-not-real\u0027)};\n        } finally { S.sync=save.sync;gc.st=save.gc;pf.st=save.pf;gc.konto=save.konto; }\n};"+"\n"+source.slice(i)});
      });
      await p.goto(url);
      await p.evaluate(([key,theme]) => {
        const s=MP.demoState();s.welcome=s.demo=s.settings.calm=false;s.betaOk=true;s.settings.viewChosen=true;
        localStorage.setItem(key,JSON.stringify(s));localStorage.setItem(key+'.geraet',JSON.stringify({theme}));localStorage.setItem(key+'.logos','aus');
      },[key,theme]);
      await p.goto(url+'#mehr/einstellungen');await p.reload();
      await p.waitForSelector('.set-nav-link[data-grp=verbindungen]');
      assert.equal(await p.locator('details[data-grp=daten] a[href="#mehr/assistent"]').count(),1);
      assert.equal(await p.locator('details[data-grp=daten] a[href="#mehr/profil"]').count(),1);
      assert.equal(await p.locator('details[data-grp=daten] a[href="#mehr/daten"]').count(),1);
      const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      if(width===320)assert.ok(await p.evaluate(()=>document.documentElement.scrollHeight<=1000));
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await p.locator('.set-nav-link[data-grp=verbindungen]').click();
      await p.waitForSelector('#view[data-settings-page=verbindungen]');
      assert.equal(await p.locator('details.setgrp:visible').count(),1);
      assert.equal(await p.locator('.set-service').count(),4);
      assert.equal(await p.locator('.set-service small.pos').count(),0);
      assert.equal(await p.locator('#setStatusCheck').count(),0);
      const status=await p.evaluate(()=>window.__settingsStatusTest());
      assert.deepEqual(status.calendar,['Verbunden',true]);
      assert.deepEqual(status.mail,['Anmeldung erneuern',false]);
      assert.ok(!status.tokenLeaked);
      await p.locator('#backBtn').click();
      await p.waitForSelector('#view[data-settings-page=hub]');
      await p.locator('.set-nav-link[data-grp=anzeige]').click();
      await p.waitForSelector('#view[data-settings-page=anzeige]');
      const visual=()=>p.locator('.set-preview-card').evaluate(e=>({color:getComputedStyle(e.querySelector('strong')).color,padding:getComputedStyle(e).padding,bg:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).borderRadius}));
      const a=await visual();await p.locator('[data-set=akzent][value=violett]').click();const z=await visual();assert.notEqual(a.color,z.color);
      await p.locator('[data-set=dichte][value=luftig]').click();assert.notEqual((await visual()).padding,z.padding);
      await p.locator('[data-set=ecken][value=eckig]').click();assert.equal((await visual()).border,'8px');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.deepEqual(after,before,'appearance-only changes must not change synchronized financial data');
      await p.locator('#backBtn').click();
      await p.waitForSelector('#view[data-settings-page=hub]');
      await p.fill('#setQ','face id');await p.waitForSelector('details[data-grp=daten][open]');
      assert.ok(await p.locator('details[data-grp=daten] a[href="#mehr/assistent"]').isVisible());
      // Direct bookmark and reload must lead back to the settings hub without losing saved state.
      await p.evaluate(()=>history.replaceState({mp:0},'', '#mehr/einstellungen/@daten'));
      await p.reload();await p.waitForSelector('#view[data-settings-page=daten]');
      assert.equal(await p.locator('#view h1').innerText(),'Konto & Sicherheit');
      assert.equal(await p.locator('details.setgrp:visible').count(),1);
      assert.ok(await p.locator('a[href="#mehr/assistent"]').isVisible());
      await p.locator('#backBtn').click();await p.waitForSelector('#view[data-settings-page=hub]');
      assert.equal(await p.locator('.set-nav-link:visible').count(),5);
      assert.deepEqual(await p.locator('.set-nav-link:visible').evaluateAll(a=>a.map(x=>x.dataset.grp)),['konto','anzeige','fokus','verbindungen','daten']);
      await p.locator('.set-advanced summary').click();
      assert.equal(await p.locator('.set-nav-link:visible').count(),8);
      assert.ok(await p.locator('.ew-knopf').isVisible());
      assert.equal(await p.locator('a[href^="#mehr/smarthome"]').count(),0);
      assert.equal(errs.length,0,errs.join('\n'));
      assert.equal(outside.length,0,outside.join('\n'));
      console.log('PASS',width,theme,'status, preview, search, data integrity');
      await p.close();
    }
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exit(1)});
