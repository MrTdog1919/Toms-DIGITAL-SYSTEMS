// Start-Test (Playwright): node tests/start-test.js http://localhost:8000/
// Regressionstest: Start mit Sync-Passwort + Altstand (v0.8.1 ohne Prämie/Zuschuss/incomes). Supabase wird blockiert.
const {chromium,devices}=require('playwright');
const url=process.argv[2];
(async()=>{const b=await chromium.launch();
for(const scenario of ['altstand+sync','altstand ohne sync','neu+sync','leer']){
const ctx=await b.newContext({...devices['iPhone 13'],serviceWorkers:'block'});
const supa=[];await ctx.route('**/*supabase.co/**',r=>{supa.push(r.request().url());r.abort();});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(url);await p.waitForTimeout(500);
await p.evaluate(sc=>{if(sc==='leer'){localStorage.clear();return;}const e=MP.emptyState();const s={...e,welcome:false,settings:{...e.settings,calm:true,startDate:'2026-12-01',startBalance:6.23}};
if(sc.startsWith('altstand')){s.rules=e.rules.filter(r=>!['Prämie','Zuschuss'].includes(r.cat));s.categories=e.categories.filter(c=>!['Prämie','Zuschuss'].includes(c.name));delete s.incomes;}
for(let i=0;i<50;i++)s.tx.push({id:'t'+i,date:'2026-11-'+String(1+i%28).padStart(2,'0'),note:'',payee:'P'+i,amount:-(3+i),bankId:'b'+i,ownCat:'',ownRef:'',purpose:'x'});
if(sc.includes('+sync'))s.sync={token:'TEST-NICHT-ECHT'};localStorage.setItem('moneypilot.v1',JSON.stringify(s));},scenario);
await p.reload();await p.waitForTimeout(2500);
const v=(await p.innerText('#view')).replace(/\s+/g,' ');
console.log(scenario.padEnd(20), errs.length?'FEHLER '+errs.join('; '):'ok', /konnte nicht/.test(v)?'| HINWEIS: '+v.slice(0,120):'| '+v.slice(0,40), '| supabase-calls blockiert:',supa.length);
await ctx.close();}
await b.close();})();
