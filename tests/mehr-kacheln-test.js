// Mehr: direkter Schnellzugriff, Suche, Sammlung, echte Touch- und Tastaturgesten (Playwright)
// node tests/mehr-kacheln-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Nur Beispieldaten, Supabase blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(700);
  const ids = () => p.$$eval('#view .mk .mkt', a => a.map(n => n.dataset.id));
  const n0 = (await ids()).length;
  const klein = await p.$$eval('#view .mk-auch a', a => a.map(n => n.getAttribute('href')));
  ok(n0 === 4 && n0 + klein.length >= 18, `Schnellzugriff: ${n0} Favoriten, ${klein.length} Funktionen in der Sammlung`);
  const bereiche = await p.$$eval('#view .mk-directory h2', a => a.map(n => n.textContent));
  ok(bereiche.includes('Finanzen') && bereiche.includes('Konto & Einstellungen'), 'Thematische Sammlung');
  ok(!(await p.$('.mk-head [data-act=mkEdit]')), 'Kein Anpassen in normaler Kopfzeile');
  const bx = await (await p.$('#view .mkt')).boundingBox();
  ok(bx.height >= 44 && bx.height < 116 && bx.width > 80, 'Kompakte Kachel mit ausreichender Touchfläche');
  ok((await p.$$('#view .mkt .mk-bild svg')).length === n0, 'Jede Kachel hat ein Bild');
  const allLinks=()=>p.$$eval('#view a.mkt, #view .mk-auch a',a=>a.map(n=>n.getAttribute('href')));
  for (const h of ['#mehr/einstellungen', '#mehr/daten', '#mehr/verbindungen','#mehr/bank', '#mehr/categories', '#mehr/rules', '#import']) ok((await allLinks()).filter(x=>x===h).length===1, 'Genau ein Menülink '+h);
  ok(!(await allLinks()).some(h=>h.includes('smarthome')), 'Keine Smart-Home-Kachel mehr');
  const vorher = (await ids()).join(',');
  for (let i=0;i<3;i++){await p.goto(url+'#mehr/rules');await p.waitForTimeout(100);await p.goto(url+'#mehr');await p.waitForTimeout(150);}
  ok((await ids()).join(',')===vorher,'Nutzung ändert die Reihenfolge nicht');
  await p.fill('#mkQuery','Kategorien');
  ok(await p.isVisible('#view [href="#mehr/categories"]') && !(await p.isVisible('#view [href="#mehr/kochen"]')), 'Suche zeigt passende Funktion');
  await p.fill('#mkQuery','keinTrefferXY');
  ok(await p.isVisible('#mkNoResults'),'Leere Suchergebnisse erklärt');
  await p.fill('#mkQuery','');
  const client=await p.context().newCDPSession(p);
  const send=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:1}]});
  const at=async selector=>{
    const el=p.locator(selector).first();await el.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await p.waitForTimeout(200);
    const r=await el.boundingBox();return [r.x+r.width/2,r.y+r.height/2];
  };
  const enterEdit=async()=>{
    const [x,y]=await at('#mkFavorite .mkt');await send('touchStart',x,y);await p.waitForSelector('#mkEditor');await send('touchEnd');await p.waitForTimeout(350);
  };
  const [scrollX,scrollY0]=await at('#mkFavorite .mkt');
  await send('touchStart',scrollX,scrollY0);await send('touchMove',scrollX,scrollY0-30);await send('touchMove',scrollX,scrollY0-100);await send('touchEnd');await p.waitForTimeout(600);
  ok(!(await p.$('#mkEditor')),'Normales Wischen öffnet nicht den Editor');
  const v0=await ids(), syncBefore=await p.evaluate(k=>localStorage.getItem(k),KEY);
  let [x,y]=await at('#mkFavorite .mkt[data-id="'+v0[1]+'"]');
  await send('touchStart',x,y);await p.waitForSelector('#mkEditor');
  const e0=await ids(), r0=await p.locator('#mkEditor [data-id="'+e0[0]+'"]').boundingBox();
  ok(e0.length===n0+klein.length,'Nach langem Drücken alle Funktionen im Editor');
  await send('touchMove',x,Math.max(66,r0.y+5));
  // Reordering depends on animation frames; wait for the real DOM update, not a fixed CI delay.
  await p.waitForFunction(id=>document.querySelector('#mkEditor > [data-id]')?.dataset.id===id,v0[1],{timeout:2500});
  await p.waitForTimeout(250); // Holding the finger still must not undo the reorder.
  ok((await ids())[0]===v0[1],'Direkt am langen Druck verschiebt sich die Kachel und bleibt beim Halten');
  ok(await p.isVisible('.mk-floating'),'Gehobene Kachel folgt dem Finger');
  await send('touchEnd');await p.waitForTimeout(350);
  ok((await ids())[0]===v0[1],'Reihenfolge nach Loslassen gespeichert');
  const saved=await ids();
  [x,y]=await at('#mkEditor [data-id="'+saved[1]+'"] .mk-drag');
  await send('touchStart',x,y);await send('touchMove',x,Math.min(700,y+100));await p.waitForTimeout(160);
  await send('touchCancel');await p.waitForTimeout(350);
  ok((await ids()).join()===saved.join(),'Abgebrochene Geste verwirft Verschieben');
  await p.locator('#mkEditor [data-id="'+saved[0]+'"]').press('Alt+ArrowDown');
  ok((await ids())[1]===saved[0],'Tastatur kann verschieben');
  await p.click('[data-act=mkHide][data-arg="'+v0[3]+'"]');
  ok(await p.$eval('.mkt[data-id="'+v0[3]+'"]',n=>n.classList.contains('aus')),'Verbergen markiert Kachel als Sammlung');
  await p.click('[data-act=mkEdit]');await p.waitForTimeout(150);
  ok((await ids()).length===n0-1,'Nach Fertig aus Schnellzugriff entfernt');
  ok(await p.isVisible('.mk-auch a[data-id="'+v0[3]+'"]'),'Funktion bleibt in der Sammlung erreichbar');
  const expected=await ids();
  await p.reload();await p.waitForTimeout(600);
  ok((await ids()).join()===expected.join(),'Reihenfolge und Sichtbarkeit bleiben nach Neuladen');
  ok(await p.evaluate(([k,old])=>old===localStorage.getItem(k),[KEY,syncBefore]),'Finanzdaten unverändert');
  ok(await p.evaluate(k => !(JSON.parse(localStorage.getItem(k) || '{}').mehr), KEY), 'Nicht im synchronisierten Datenbestand');
  await enterEdit();await p.click('[data-act=mkReset]');await p.click('[data-act=mkEdit]');await p.waitForTimeout(150);
  ok((await ids()).length===n0,'Standard wiederherstellbar');
  // v0.44.0: vier Seiten nicht mehr im Menü, Einträge bleiben und sind unter Daten erreichbar
  const WEG = ['#baukasten', '#mehr/fokus', '#mehr/gewohnheiten', '#mehr/unterwegs', '#mehr/goals', '#mehr/rueckmeldung'];
  const linksWeg = async () => { const l = await p.$$eval('#view a', a => a.map(n => n.getAttribute('href'))); return WEG.filter(h => l.includes(h)); };
  ok(!(await linksWeg()).length, 'Baukasten, Fokus, Gewohnheiten, Unterwegs, Sparziele und Rückmeldung stehen nicht im Menü');
  await p.click('.mk-shortcuts-head [data-act=mkEdit]'); await p.waitForSelector('#mkEditor');
  ok(!(await ids()).some(x => ['baukasten', 'fokus', 'gewohnheiten', 'unterwegs', 'goals', 'rueckmeldung'].includes(x)), 'Entfernte Funktionen sind auch im Editor ausgeblendet');
  await p.click('[data-act=mkReset]'); await p.click('[data-act=mkEdit]');
  await p.evaluate(k=>localStorage.setItem(k+'.mehr',JSON.stringify({v5:true,v6:true,order:['goals','rueckmeldung','einstellungen','recurring','incomes','statistik','import'],hidden:[]})),KEY);
  await p.reload(); await p.waitForTimeout(300);
  ok((await ids()).join(',')==='einstellungen,recurring,incomes,statistik','Frühere Favoriten: vier sichtbar, Reihenfolge erhalten');
  ok(await p.isVisible('.mk-auch a[data-id=import]')&&!(await linksWeg()).length,'Überzählige bleiben erreichbar, entfernte nicht');
  await p.click('.mk-shortcuts-head [data-act=mkEdit]'); await p.click('[data-act=mkHide][data-arg=import]'); await p.click('.mk-head [data-act=mkEdit]');
  ok((await ids()).length===4&&(await ids())[0]==='import','Plus befördert einen Sammlungseintrag, ohne mehr als vier Favoriten');
  await p.click('.mk-shortcuts-head [data-act=mkEdit]'); await p.click('[data-act=mkReset]'); await p.click('.mk-head [data-act=mkEdit]');
  // Alter Stand mit Einträgen: Der Stand auf dem Gerät bleibt Zeichen für Zeichen gleich
  const alt = { '.gewohnheiten': JSON.stringify({ liste: [{ id: 'a', t: 'Wasser', tage: [] }, { id: 'b', t: 'Dehnen', tage: [] }], ci: { '2026-12-01': { e: 3, s: 4 } } }), '.fokus': JSON.stringify({ dauer: 25, log: [{ d: '2026-12-01', min: 25, t: 'Muster' }] }),
    '.baukasten': JSON.stringify({ threads: [{ id: 't1', titel: 'Musterplan', pin: 0, anw: '', ctx: {}, anh: [], msgs: [], at: 1 }] }), '.dienste': JSON.stringify({ orte: [{ n: 'Zuhause', a: 'Musterweg 1' }], tank: { key: 'x', art: 'e5', km: 5 } }), '.mehr': JSON.stringify({ v4: true, v5: true, hidden: ['baukasten', 'debts'] }) };
  await p.evaluate(([k, o]) => { Object.entries(o).forEach(([n, v]) => localStorage.setItem(k + n, v));
    const s=JSON.parse(localStorage.getItem(k));s.goals=[{id:'g1',name:'Musterziel',target:100,saved:25}];localStorage.setItem(k,JSON.stringify(s)); }, [KEY, alt]);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(500);
  ok(!(await linksWeg()).length, 'Auch mit alten Einträgen und alter Anordnung nicht im Menü');
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(400); await p.click('#ausMenue > summary');
  const am = await p.$$eval('#ausMenue a.li', a => a.map(n => n.getAttribute('href') + ' ' + n.querySelector('.s').textContent));
  ok(am.join('|') === '#baukasten 1 Thread gespeichert|#mehr/fokus 1 Block gespeichert|#mehr/gewohnheiten 2 Routinen · 1 Check-in|#mehr/unterwegs 1 Ort · Tankpreise eingerichtet|#mehr/goals 1 Ziel|#mehr/rueckmeldung Freiwilliges Feedback', 'Daten nennt alle sechs Seiten mit ihren Einträgen: ' + am.join(' | '));
  for (const [h, t] of [['#baukasten', 'Musterplan'], ['#mehr/fokus', 'Fokus'], ['#mehr/gewohnheiten', 'Dehnen'], ['#mehr/unterwegs', 'Zuhause'], ['#mehr/goals', 'Musterziel'], ['#mehr/rueckmeldung', 'Rückmeldung']]) {
    await p.goto(url + '#mehr/daten'); await p.waitForTimeout(250); if (!(await p.$('#ausMenue[open]'))) await p.click('#ausMenue > summary');
    await p.click(`#ausMenue a[href="${h}"]`); await p.waitForTimeout(300); ok((await p.innerText('#view')).includes(t), `${h} öffnet sich und zeigt „${t}“`);
  }
  ok(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).goals[0].name==='Musterziel',KEY),'Vorhandenes Sparziel unverändert');
  ok(await p.evaluate(([k, o]) => ['.gewohnheiten', '.fokus', '.baukasten', '.dienste'].every(n => localStorage.getItem(k + n) === o[n]), [KEY, alt]), 'Einträge unverändert');
  ok(/nicht mehr im Menü/.test(await p.evaluate(() => { try { kiAnpassen({ aenderung: 'kachel_einblenden', ziel: 'fokus' }); return ''; } catch (e) { return e.message; } })), 'KI kann sie nicht einblenden und sagt, wo sie sind');
  ok(await p.evaluate(() => !kiMenueOk({ art: 'seite', seite: 'baukasten' }) && kiMenueOk({ art: 'seite', seite: 'planen' })), 'KI-Vorschlag „Baukasten öffnen“ wird weggelassen, andere Seiten bleiben');
  await p.goto(url + '#mehr'); await p.waitForTimeout(300);
  await p.click('#view [href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  ok((await p.innerText('#view h1')).includes('Einstellungen'), 'Kachel öffnet die Seite');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? `${fails} Fehler` : 'Mehr-Kacheln ok'); process.exit(fails ? 1 : 0);
})();
