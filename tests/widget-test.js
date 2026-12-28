// App-Widget-Brücke (native/www): node tests/widget-test.js http://localhost:8000/native/www/
// Simuliert die native App (window.Capacitor) und prüft, was ans Widget geht.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/native/www/';
const KEY = 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  await ctx.route('**/wartung.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"aktiv":false}' }));
  await ctx.addInitScript(() => {
    window.__w = [];
    window.Capacitor = { isPluginAvailable: n => n === 'CentPilotWidget', registerPlugin: () => ({ update: o => { window.__w.push(JSON.parse(o.data)); return Promise.resolve(); } }) };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(400);
  const initial = await p.evaluate(() => window.__w);
  ok(initial.every(x => x === null), 'Before onboarding no financial data is sent; old snapshot may be cleared');
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    delete s.settings.widgetHide; localStorage.setItem(k, JSON.stringify(s));
    const day = MP.localToday(), plan = LP.empty();
    LP.addEvent(plan,{title:'PRIVATE_EVENT_TITLE',date:day,start:'09:15',end:'09:45'});
    LP.addTask(plan,{title:'PRIVATE_TASK_TITLE',due:day,prio:2,time:'12:00'});
    LP.addTask(plan,{title:'PRIVATE_OVERDUE_TITLE',due:MP.addDays(day,-1),prio:2});
    const done=LP.addTask(plan,{title:'PRIVATE_DONE',due:day,prio:2}); LP.completeTask(plan,done.id);
    LP.addTask(plan,{title:'PRIVATE_FUTURE',due:MP.addDays(day,1),prio:2});
    localStorage.setItem('lifeos.v1',LP.serialize(plan));
  }, KEY);
  await p.reload(); await p.waitForTimeout(600);
  let w = await p.evaluate(() => window.__w);
  const last = w[w.length - 1];
  ok(w.length === 1 && last.value === '\u2022\u2022\u2022' && !/\\d/.test(last.sub) && last.at > 0, 'Amounts hidden by default');
  ok(last.plan === '1 Termin \u00b7 2 Aufgaben f\u00e4llig', 'Planning aggregate: due and overdue tasks, no completed/future, no double count');
  ok(Object.keys(last).sort().join() === 'at,light,plan,status,sub,title,value' && !JSON.stringify(last).includes('PRIVATE_'), 'Only display summary, no private titles, transactions or keys');
  await p.evaluate(() => { location.hash = '#umsaetze'; }); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__w.length)) === 1, 'No duplicate update without changes');
  await p.evaluate(()=>{
    const raw=localStorage.getItem('lifeos.v1'), plan=LP.parse(raw);
    LP.addTask(plan,{title:'PRIVATE_NEW_TASK',due:MP.localToday(),prio:2});
    const next=LP.serialize(plan);localStorage.setItem('lifeos.v1',next);
    window.dispatchEvent(new StorageEvent('storage',{key:'lifeos.v1',oldValue:raw,newValue:next}));
  });
  w=await p.evaluate(()=>window.__w);
  const updated=w[w.length-1];
  ok(w.length===2 && updated.plan === '1 Termin \u00b7 3 Aufgaben f\u00e4llig' && !JSON.stringify(updated).includes('PRIVATE_'),'Plan changes refresh widget without private task contents');
  await p.evaluate(()=>{
    const orig=Date.now;Date.now=()=>orig()+2*60*60e3+1;
    document.dispatchEvent(new Event('visibilitychange'));Date.now=orig;
  });
  w=await p.evaluate(()=>window.__w);
  ok(w.length===3 && w[2].at>w[1].at,'Foreground refresh updates snapshot age after two hours');
  await p.evaluate(() => { location.hash = '#mehr/einstellungen'; }); await p.waitForTimeout(400);
  await p.locator('.set-nav-link[data-grp=daten]').click(); await p.waitForSelector('#view[data-settings-page=daten]');
  ok(await p.isVisible('input[name=widgetHide]') && await p.isChecked('input[name=widgetHide]'), 'Privacy setting exists and defaults on');
  await p.uncheck('input[name=widgetHide]'); await p.waitForTimeout(400);
  w = await p.evaluate(() => window.__w);
  const shown = w[w.length - 1];
  ok(/\u20ac/.test(shown.value) && ['green','yellow','red'].includes(shown.light) && shown.plan === updated.plan, 'Explicit opt-in shows budget and signal');
  await p.reload(); await p.waitForTimeout(400);
  w = await p.evaluate(() => window.__w);
  ok(/\u20ac/.test(w[w.length-1].value), 'Explicit choice survives reload');
  // Open the data page again if the settings route is restored at its hub.
  if (!(await p.isVisible('input[name=widgetHide]'))) await p.locator('.set-nav-link[data-grp=daten]').click();
  await p.check('input[name=widgetHide]'); await p.waitForTimeout(400);
  w = await p.evaluate(() => window.__w);
  const hid = w[w.length - 1];
  ok(hid.value === '\u2022\u2022\u2022' && !/\\d/.test(hid.sub), 'No amounts after re-enabling privacy');
  await p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));s.welcome=true;localStorage.setItem(k,JSON.stringify(s));},KEY);
  await p.reload(); await p.waitForTimeout(400);
  w=await p.evaluate(()=>window.__w);
  ok(w.every(x=>x===null), 'Onboarding/reset cannot leave a previous financial snapshot');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Widget-Brücke ok');
})();
