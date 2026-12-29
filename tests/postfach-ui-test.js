// Postfach (Gmail) in der Entwickler-Version (Dev-Patch 99zb): node tests/postfach-ui-test.js http://localhost:8000/dev/ [localStorage-Key]
// Server und Google werden nachgebildet (keine echten Konten, fiktive Mails). Prüft: Zustände, Verbinden, Auswerten ändert nichts,
// Aufräumen erst nach Tippen, Rückgängig, KI-Vorschlag (postfach_aufraeumen) mit Karte, KI-Überblick nur mit Haken, nichts im Speicher, Trennen.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.sync = { token: 'Beispiel-Passwort-123' };
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
const OV = { ok: true, counts: { posteingang: 842, ungelesen: 57, alt: { werbung: 120, soziales: 3, updates: 40, foren: 0 } }, stichprobe: 150,
  absender: [{ name: 'Beispiel-Shop', domain: 'shop.example', count: 12, unread: 9, newsletter: true }, { name: 'Oma', domain: 'gmx.example', count: 2, unread: 0, newsletter: false }],
  vorschlaege: [{ id: 'm1', gruppe: { art: 'kategorie', kategorie: 'werbung', tage: 30 }, titel: 'Werbung älter als 30 Tage', anzahl: 120, grund: 'Meist erledigt.' }, { id: 'm2', gruppe: { art: 'absender', domain: 'shop.example' }, titel: 'Newsletter von Beispiel-Shop', anzahl: 12, grund: '12 Mails.' }] };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], ...(process.env.VIEWPORT?{viewport:{width:Number(process.env.VIEWPORT),height:844}}:{}), serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  const fremd = [], pf = [], ki = [], start = []; let configured = false, connected = false, apiAus = true, pageErrorOnce = true;
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/^https:\/\/accounts\.google\.com\//.test(u)) return r.fulfill({ contentType: 'text/html', body: '<p>Google-Anmeldung (nachgebildet)</p>' });
    if (/\/functions\/v1\/gmail$/.test(u)) {
      const d = JSON.parse(r.request().postData() || '{}'); pf.push(d);
      if(d.op==='suggestions'){
        const item={ref:'123abcd123',source:'treatwell.example',name:'Salon Nord',day:'2027-01-19',time:'15:20',place:'Testweg 1',status:'Neu',kind:'event',received:d.until};
        if(d.cursor==='next-page'&&pageErrorOnce){pageErrorOnce=false;return r.fulfill({status:503,json:{ok:false}});}
        const booking=(ref,bookingRef,status,day)=>({...item,ref,bookingRef,status,day,name:'treatwell.example'});
        if(d.cursor==='next-page')return r.fulfill({json:{ok:true,items:[{...item,ref:'abcd111111',name:'Anderer Salon',status:'Storno'},booking('abc1111111','T0000000001','Änderung','2027-01-16'),booking('abc2222222','T0000000002','Neu','')],cursor:null,limited:false}});
        return r.fulfill({json:{ok:true,items:[item,{...item,ref:'abcd123456'},{...item,ref:'12345abcd',name:'Testabo',source:'abo.example',kind:'abo',currency:'EUR',amount:9.99,interval:1},booking('abc3333333','T0000000001','Neu',''),booking('abc4444444','T0000000002','Änderung','2027-01-17')],limited:true,cursor:'next-page'}});
      }
      if (d.op === 'status') return r.fulfill({ json: { ok: true, configured, connected, autoCleanup:true } });
      if (d.op === 'overview' && apiAus) return r.fulfill({ status: 424, json: { ok: false, error: 'Fast fertig: In deinem Google-Projekt ist die Gmail-Schnittstelle noch ausgeschaltet.', hilfe: 'gmail-api', projekt: '123456789012' } });
      if (d.op === 'overview') return r.fulfill({ json: OV });
      if(d.op==='autoCleanup')return r.fulfill({json:{ok:true,moved:1,ids:['18c3a1b2d4e5f608']}});
      if (d.op === 'cleanup') return r.fulfill({ json: { ok: true, moved: d.gruppe.art === 'kategorie' ? 120 : 12, ids: ['18c3a1b2d4e5f607'] } });
      if (d.op === 'undo') return r.fulfill({ json: { ok: true, back: d.ids.length } });
      if (d.op === 'disconnect') { connected = false; return r.fulfill({ json: { ok: true } }); }
    }
    if (/\/functions\/v1\/gcal$/.test(u)) { // Anmeldung für beide Teile. Der Kalender ist hier schon verbunden.
      const d = JSON.parse(r.request().postData() || '{}'); start.push(d);
      if (d.op === 'start') return r.fulfill({ json: { ok: true, url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=beispiel' } });
      if (d.op === 'events') return r.fulfill({ json: { ok: true, events: [] } });
      return r.fulfill({ json: { ok: true, configured: true, connected: true } });
    }
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const d = JSON.parse(r.request().postData() || '{}'); ki.push(d);
      if (d.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      return r.fulfill({ json: { ok: true, reply: 'Ich räume die Werbung auf?', actions: [{ art: 'mail', vorschlag: 'm1' }, { art: 'mail', vorschlag: 'm9' }], usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
    }
    if (!/supabase\.co/.test(u)) fremd.push(u);
    r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(900);
  ok((await p.textContent('#kcPf')).includes('Noch nicht eingerichtet'), 'Ohne Google-Zugang: „Noch nicht eingerichtet“');
  configured = true; await p.reload(); await p.waitForTimeout(900); await p.waitForSelector('#kcConnections summary'); if(await p.getAttribute('#kcConnections','open')===null)await p.click('#kcConnections summary');
  ok((await p.textContent('#kcPf')).includes('nie löschen') && await p.isVisible('#kcPf button[data-act=gkAuf]'), 'Eingerichtet: Knopf „Verbinden“, Hinweis „nie löschen“');
  await p.click('#kcPf button[data-act=gkAuf]');
  ok(await p.isChecked('#gkForm input[value=postfach]') && !(await p.isChecked('#gkForm input[value=kalender]')), 'Fenster: Postfach vorgewählt, Kalender ist schon verbunden');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), p.click('#gkForm .btn:not(.sec)')]);
  await popup.waitForLoadState().catch(() => {}); await p.waitForTimeout(400);
  ok(/accounts\.google\.com/.test(popup.url()), 'Verbinden öffnet die Google-Anmeldung');
  ok(start.find(x => x.op === 'start').umfang.join() === 'postfach', 'Nur das Postfach wird angefragt');
  await popup.close(); connected = true;
  await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(900);
  ok((await p.textContent('#kcPf')).includes('Postfach verbunden') && await p.isVisible('#kcPf button[data-act=pfRun]'), 'Nach Rückkehr: verbunden, „Postfach auswerten“');
  ok(!pf.some(x => x.op === 'overview' || x.op === 'cleanup'), 'Verbinden wertet nichts aus und ändert nichts');
  // Gmail im Google-Projekt noch aus: ein Knopf statt Fehlernummer
  ok(!pf.some(x=>x.op==='suggestions'),'No passive mail scan');
  await p.click('[data-act=pfBegin]');await p.click('[data-act=pfScan]');
  await p.waitForSelector('[data-act=pfReview]');
  ok(await p.locator('[data-act=pfReview]').count()===3,'Duplicate suppressed');
  await p.click('[data-act=pfScan]');
  await p.waitForFunction(()=>document.querySelector('#kcPf').textContent.includes('Scan nicht'));
  ok(await p.locator('[data-act=pfReview]').count()===3,'Failed page preserves existing suggestions');
  await p.click('[data-act=pfScan]');
  await p.waitForFunction(()=>document.querySelector('#kcPf').textContent.includes('Anderer Salon'));
  const scans=pf.filter(x=>x.op==='suggestions');
  ok(scans.length===3&&scans.every(x=>x.since===scans[0].since&&x.until===scans[0].until)&&scans.slice(1).every(x=>x.cursor==='next-page'),'Stable bounded pagination');
  ok(await p.locator('[data-act=pfReview]').count()===2,'Unrelated cancellation does not block another provider booking');
  ok(await p.locator('.pf-review-row').filter({hasText:'Änderung prüfen'}).count()===2,'Treatwell reference blocks older suggestion in either arrival order');
  if(process.env.SHOTS)await p.locator('#kcPf .pf-termine').first().screenshot({path:process.env.SHOTS+'/mail.png'});
  await p.locator('[data-act=pfReview]').last().click();
  ok(await p.inputValue('#mailEvent input[name=time]')==='15:20','Correctable event');
  await p.click('#mailEvent [data-close]');
  await p.locator('[data-act=pfReject]').last().click();
  await p.click('[data-act=pfReview]');await p.waitForSelector('#entForm');
  ok(await p.inputValue('#entForm [name=name]')==='Testabo','Existing recurring review');
  await p.click('#sheetBody [data-close]');
  await p.click('[data-act=pfStop]');
  ok(!await p.evaluate(()=>JSON.stringify(localStorage).includes('Salon Nord')),'No persisted suggestion');
  await p.click('#kcPf button[data-act=pfRun]'); await p.waitForTimeout(600);
  ok(await p.getAttribute('#kcPf a.btn', 'href') === 'https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=123456789012', 'Gmail-Schnittstelle aus: Knopf „Gmail einschalten“ zum richtigen Projekt');
  apiAus = false;
  // Auswerten
  await p.click('#kcPf button[data-act=pfRun]'); await p.waitForTimeout(700);
  const t = await p.textContent('#kcPf');
  ok(t.includes('842 im Posteingang') && t.includes('57 ungelesen') && t.includes('Beispiel-Shop') && t.includes('Werbung älter als 30 Tage'), 'Auswertung: Zahlen, Absender, Vorschläge');
  ok(!pf.some(x => x.op === 'cleanup'), 'Auswerten verändert nichts');
  ok(!(await p.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).join(' '))).includes('Beispiel-Shop'), 'Auswertung wird nicht gespeichert');
  // KI-Überblick nur mit Haken
  await p.uncheck('#kcCtx'); await p.fill('#kcQ', 'Wie sieht mein Postfach aus?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  ok(!/Postfach/.test(ki.filter(x => x.messages).pop().context), 'Ohne Haken: kein Postfach an die KI');
  await p.check('#kcCtx'); await p.fill('#kcQ', 'Räum meine Werbung auf'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  const ctxTxt = ki.filter(x => x.messages).pop().context;
  ok(/Postfach \(Gmail/.test(ctxTxt) && /\[m1\] Werbung älter als 30 Tage/.test(ctxTxt) && !/@/.test(ctxTxt), 'Mit Haken: Vorschläge mit Kürzel, keine Adressen');
  const acts = p.locator('.kc-acts').last().locator('.kc-act');
  ok((await acts.first().textContent()).includes('Postfach aufräumen: Werbung') && (await acts.first().textContent()).includes('nichts wird gelöscht'), 'KI-Karte nennt Vorschlag und „nichts wird gelöscht“');
  ok((await acts.nth(1).textContent()).includes('nicht mehr aktuell'), 'Unbekanntes Kürzel: Hinweis „nicht mehr aktuell“');
  ok(!pf.some(x => x.op === 'cleanup'), 'Vor „Übernehmen“ nichts verändert');
  await acts.first().locator('button:has-text("Übernehmen")').click(); await p.waitForTimeout(900);
  const cl = pf.find(x => x.op === 'cleanup');
  ok(cl && cl.gruppe.kategorie === 'werbung' && cl.gruppe.tage === 30 && Object.keys(cl).sort().join() === 'gruppe,op', 'Übernehmen schickt nur die feste Gruppe (keine freie Suche)');
  ok(await acts.first().locator('.kc-st.ok').count() === 1 && (await p.textContent('#kcPf')).includes('120 Mails aus dem Posteingang genommen'), 'Karte „Erledigt“, Ergebnis im Postfach-Feld');
  // Rückgängig
  await p.click('#kcPf button[data-act=pfUndo]'); await p.waitForTimeout(700);
  const un = pf.find(x => x.op === 'undo');
  ok(un && un.ids[0] === '18c3a1b2d4e5f607' && (await p.textContent('#kcPf')).includes('zurück im Posteingang'), 'Rückgängig legt dieselben Mails zurück');
  // Aufräumen per Knopf (nach neuer Auswertung)
  await p.click('#kcPf button[data-act=pfRun]'); await p.waitForTimeout(600);
  await p.click('#kcPf button[data-act=pfDo][data-arg=m2]'); await p.waitForTimeout(700);
  ok(pf.filter(x => x.op === 'cleanup').pop().gruppe.domain === 'shop.example', 'Knopf „Aufräumen“ bei Absender-Vorschlag');

  ok(!pf.some(x=>x.op==='autoCleanup'),'Auto: no passive archive');
  await p.click('[data-act=pfAutoBegin]');
  await p.waitForSelector('[data-act=pfAutoUndo]');
  ok(pf.filter(x=>x.op==='autoCleanup').length===1 && Object.keys(pf.find(x=>x.op==='autoCleanup')).join()==='op','Auto: only fixed operation after explicit opt-in');
  ok(await p.locator('#kcPf .pf-auto p').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=14),'Auto: readable body');
  ok(await p.locator('[data-act=pfAutoStop]').evaluate(e=>e.getBoundingClientRect().height>=44),'Auto: 44px stop target');
  ok(await p.locator('#kcPf').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Postfach: no horizontal overflow');
  await p.click('[data-act=pfAutoStop]');
  ok((await p.locator('.pf-auto-status').textContent())==='Aus','Auto: stop immediately');
  await p.click('[data-act=pfAutoUndo]');
  await p.waitForFunction(()=>!document.querySelector('[data-act=pfAutoUndo]'));
  ok(pf.filter(x=>x.op==='undo').at(-1).ids.join()==='18c3a1b2d4e5f608','Auto: undo exactly archived mail');

  // Trennen
  await p.click('#kcPf button[data-act=pfOff]'); await p.waitForTimeout(700);
  ok(pf.some(x => x.op === 'disconnect') && await p.isVisible('#kcPf button[data-act=gkAuf]'), 'Trennen: wieder „Verbinden“');
  ok(pf.every(x => !JSON.stringify(x).includes('Beispiel-Passwort')), 'Sync-Passwort nicht im Inhalt');
  ok(fremd.length === 0, 'Keine Aufrufe zu fremden Servern' + (fremd.length ? ' ' + fremd.join(',') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Postfach (App) ok');
  process.exit(fails ? 1 : 0);
})();
