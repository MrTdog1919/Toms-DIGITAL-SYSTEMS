const assert = require('node:assert/strict');
const MP = require('../core.js');
const salary = (dates, payee='Arbeitgeber', amount=2000) => dates.map((date,i)=>({id:payee+i,date,payee,purpose:'Gehalt',amount,ownCat:'Gehalt',cat:'Gehalt'}));
const dates=['2026-08-31','2026-09-30','2026-10-30','2026-11-30','2026-12-30'];
const tx=salary(dates);
let p=MP.salaryForecast(tx,'2026-12-30');
assert(p && p.expected>='2027-01-29' && p.expected<='2027-01-31' && p.until>p.expected);
assert.equal(p.samples,5);
assert.equal(MP.salaryForecast(tx.slice(-2),'2026-12-30'),null);
assert.equal(MP.salaryForecast(tx,'2027-03-15'),null);
assert.equal(MP.salaryForecast([...tx,...salary(dates,'Anderer Arbeitgeber',1900)],'2026-12-30'),null);
assert.equal(MP.salaryForecast([...tx,...salary(dates,'Minijob',550)],'2026-12-30').name,'Arbeitgeber');
assert.equal(MP.salaryForecast(salary(['2026-09-03','2026-10-15','2026-11-23','2026-12-08']),'2026-12-30'),null);
assert.equal(MP.salaryForecast(tx,'2026-12-30',[{name:'Arbeitgeber',cat:'Gehalt',end:'2026-12-29'}]),null);
const fixed=salary(['2026-08-15','2026-09-15','2026-10-15','2026-11-15','2026-12-15']);
p=MP.salaryForecast(fixed,'2026-12-30');
assert.equal(p.expected,'2027-01-15');assert.equal(p.confidence,'high');
p=MP.salaryForecast(fixed,'2027-01-19');assert(p.overdue);assert(p.until>='2027-01-26');
const s=MP.emptyState();s.tx=tx;s.settings.startDate='2026-12-01';s.settings.startBalance=1000;
s.recurring=[{name:'Miete',amount:700,first:'2026-12-01',interval:1,type:'Fixkosten'}];
s.debts=[{name:'Kredit',principal:1000,rate:100,firstRate:'2026-12-02'}];
s.tx.push({id:'m1',date:'2026-12-01',amount:-700,ownRef:'Miete',payee:'Miete'},{id:'r1',date:'2026-12-02',amount:-100,ownRef:'Kredit',payee:'Kredit'});
let c=MP.compute(s,'2026-12-30');
assert(c.payday); assert.equal(c.budgetReserve,1600);assert.equal(c.rest,600);
assert.equal(c.daysLeft,MP.dayNum(c.budgetUntil)-MP.dayNum(c.now)+1);assert.equal(c.daily,600/c.daysLeft);
const clone=JSON.parse(JSON.stringify(s));clone.tx.push({id:'f',date:'2027-01-30',amount:2200,payee:'Arbeitgeber',purpose:'Gehalt',ownCat:'Gehalt'},{id:'f2',date:'2027-01-01',amount:-700,ownRef:'Miete',payee:'Miete'});
c=MP.compute(clone,'2026-12-30');assert.equal(c.rest,600);assert.equal(c.budgetReserve,1600);
clone.tx.push({id:'f3',date:'2026-12-31',amount:999,payee:'Arbeitgeber',purpose:'Gehalt',ownCat:'Gehalt'},{id:'f4',date:'2027-01-04',amount:-80,payee:'Sonderausgabe'});
c=MP.compute(clone,'2026-12-30');assert.equal(c.rest,520);assert.equal(c.budgetReserve,1680);
const bankState=JSON.parse(JSON.stringify(clone));bankState.tx.filter(t=>t.date<='2026-12-30').forEach(t=>t.bankId=t.id);const b=MP.compute(bankState,'2026-12-30',{summe:2200,tag:'2026-12-30',vor:[]});assert.equal(b.rest,520);
assert.equal(MP.buyCheck(c,600).verdict,'nein');
// The pace meter is relative to the last actual salary, not the calendar month.
const cycle=MP.emptyState();cycle.settings.startDate='2026-08-01';cycle.settings.startBalance=1000;cycle.tx=[...fixed,
 {id:'old',date:'2026-12-10',payee:'Musterladen',amount:-500},
 {id:'recent',date:'2026-12-20',payee:'Musterladen',amount:-50},
 {id:'jan',date:'2027-01-02',payee:'Musterladen',amount:-100},
 {id:'future',date:'2027-01-08',payee:'Musterladen',amount:-200}];
const cy=MP.compute(cycle,'2027-01-04');
assert.equal(cy.budgetStart,'2026-12-15');assert.equal(cy.budgetVariable,150);
assert.equal(cy.budgetElapsed,20);assert.equal(cy.budgetGone,20/(20+cy.daysLeft));
console.log('Gehaltsprognose: Datum, Unsicherheit, Mehrfachgehälter, kein zukünftiger Lohneingang, Fixkosten/Raten und Kaufcheck ok');
