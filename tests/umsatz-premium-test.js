// Isolated transaction studio regression: synthetic bookings, zero live service access.
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const base = new URL(process.argv[2] || 'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const key = process.argv[3] || 'moneypilot.v1';
const compact = s => s.replace(/\s/g,'');
(async () => {
  const b = await chromium.launch();
  try {
    for (const [width,height] of [[320,568],[393,852],[1280,900]]) {
      const p = await b.newPage({ ...devices['iPhone 13'], viewport:{width,height}, serviceWorkers:'block', reducedMotion:'reduce' });
      const errors = []; p.on('pageerror', e => errors.push(e.message));
      await p.route('**/*',r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
      await p.goto(base.href);
      const dates = await p.evaluate(k => {
        const s = MP.emptyState(); s.welcome = s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.calm = false; s.settings.viewChosen = true;
        const month=MP.monthStart(MP.localToday()),prev=MP.addMonths(month,-1),day=MP.addDays(month,2);
        s.settings.startDate=prev;
        s.tx = [
          ['salary','Muster Gehalt',month,1800.50,'Gehalt'], ['food','Muster Markt',day,-25.25,'Lebensmittel'],
          ['rent','Muster Miete',day,-450.00,'Wohnen'], ['unknown','Unbekannter Zweck',day,-10.50,'Unkategorisiert'],
          ['transfer','Eigenes Sparkonto',day,-100,'Umbuchung'], ['prior','Muster Altmarkt',prev,-220,'Lebensmittel'],
        ].map(([id,payee,date,amount,ownCat])=>({id,payee,date,amount,ownCat,purpose:'',ownRef:'',note:''}));
        localStorage.setItem(k,JSON.stringify(s));localStorage.setItem(k+'.logos','aus');
        return {month,prev};
      },key);
      await p.goto(base.href+'#umsaetze'); await p.reload();
      await p.locator('.cp-tx-overview').waitFor();
      const state=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).tx,key);
      assert.equal(compact(await p.innerText('.tx-net-value')),'1.314,75€','net excludes transfer');
      assert.equal(compact(await p.locator('.tx-metrics b').nth(0).innerText()),'1.800,50€');
      assert.equal(compact(await p.locator('.tx-metrics b').nth(1).innerText()),'485,75€');
      assert.equal(await p.locator('#txRows .li.tx').count(),5);
      assert.equal(await p.locator('.tx-day').count(),2);
      assert.equal(await p.locator('#txRows .li.tx.muted').count(),1);
      assert.match(await p.locator('.tx-day .day-sum').first().innerText(),/485,75/);
      for(const colorScheme of ['light','dark']) {
        await p.emulateMedia({colorScheme,reducedMotion:'reduce'});
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow '+width+' '+colorScheme);
        const touches=await p.locator('.cp-transactions .filters button,.cp-transactions .monthbar button,.cp-transactions #txRows .tx,.tx-import-short,#txQ').evaluateAll(a=>a.map(e=>({label:e.textContent,height:e.getBoundingClientRect().height})));
        assert.ok(touches.every(e=>e.height>=44),JSON.stringify(touches));
        if(process.env.CP_TX_SHOTS && width===393) await p.screenshot({path:`${process.env.CP_TX_SHOTS}/umsatz-${colorScheme}.png`});
      }
      // Filters and tap-to-edit preserved.
      await p.click('[data-act=filter][data-arg=aus]'); assert.equal(await p.locator('#txRows .li.tx').count(),3);
      await p.click('[data-act=filter][data-arg=ein]'); assert.equal(await p.locator('#txRows .li.tx').count(),1);
      await p.click('[data-act=filter][data-arg=umb]'); assert.equal(await p.locator('#txRows .li.tx').count(),1);
      await p.click('[data-act=filter][data-arg=hinweis]'); assert.equal(await p.locator('#txRows .li.tx').count(),1);
      await p.fill('#txQ','Muster'); assert.equal(await p.locator('#txRows .li.tx').count(),0,'search respects hints filter');
      await p.fill('#txQ','');
      await p.click('[data-act=filter][data-arg=alle]');
      await p.fill('#txQ','Altmarkt'); assert.equal(await p.locator('#txRows .li.tx').count(),1); assert.match(await p.locator('.tx-results').innerText(),/Alle Monate/);
      await p.fill('#txQ','KeineTreffer123'); assert.match(await p.locator('#txRows').innerText(),/Nichts gefunden/);
      await p.fill('#txQ','');
      await p.click('[data-act=mPrev]'); assert.equal(await p.locator('#txRows .li.tx').count(),1); assert.match(await p.locator('#txRows').innerText(),/Muster Altmarkt/);
      await p.click('[data-act=mNext]');
      await p.click('#txRows .li.tx[data-arg=food]'); await p.locator('#txForm').waitFor();
      assert.equal(await p.locator('#txForm input[name=payee]').inputValue(),'Muster Markt'); await p.keyboard.press('Escape');
      await p.click('#catBox summary'); await p.locator('#catBox [data-act=catPick][data-arg=Lebensmittel]').click(); assert.equal(await p.locator('#txRows .li.tx').count(),1);
      await p.click('.tx-filter-active [data-act=catPick]');
      await p.click('#payBox summary'); await p.locator('#payBox [data-act=payPick]').first().click();assert.equal(await p.locator('#txRows .li.tx').count(),1);
      await p.click('.tx-filter-active [data-act=payPick]');
      await p.evaluate(k=>{const x=JSON.parse(localStorage.getItem(k+'.geraet')||'{}');Object.assign(x,{fs:'sehrgross',kontrast:true,verbergen:true});localStorage.setItem(k+'.geraet',JSON.stringify(x));}, key);
      await p.reload(); await p.locator('.cp-tx-overview').waitFor();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Large-text, contrast layout overflows '+width);
      assert.ok(await p.locator('.tx-flow').evaluate(el=>getComputedStyle(el).visibility==='hidden'),'amount preview does not expose bar in private mode');
      assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).tx,key),state,'viewing/filtering does not modify transactions');
      assert.deepEqual(errors,[]);
      console.log('ok: transaction studio at '+width+'px; month, transfers, filters, navigation, privacy, no mutations');
      await p.close();
    }
  } finally { await b.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
