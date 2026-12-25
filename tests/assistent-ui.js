// Oberfläche des Assistenten, aufgerufen von assistent-test.js. Supabase ist nachgebildet, Face ID ist das virtuelle Prüfgerät von Chromium.
const { chromium, devices } = require('playwright');
module.exports = async (url, KEY, ok) => {
  const b = await chromium.launch(), ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const gesendet = []; let antwort = { reply: 'Ok', actions: [] };
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await ctx.route('**/*supabase.co/**', r => {
    if (!r.request().url().includes('ki-chat')) return r.abort();
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
    const q = r.request().postDataJSON(); if (!q.check) gesendet.push(q);
    return r.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify(q.check ? { ok: true, ready: true, usedUsd: 0, limitUsd: 1 } : { ok: true, usedUsd: 0, limitUsd: 1, ...antwort }) });
  });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; s.sync = { ...(s.sync || {}), token: 'test-passwort' };
    const n = MP.localToday(); s.tx = [];
    for (let i = 1; i <= 80; i++) { const d = MP.addDays(n, -i), we = [0, 6].includes(new Date(d + 'T12:00:00').getDay()); s.tx.push({ id: 'w' + i, date: d, payee: '<b>Laden</b> ' + i, purpose: '', amount: we ? -60 : -15 }); }
    [130, 100, 70, 40, 10].forEach((t, i) => s.tx.push({ id: 'a' + i, date: MP.addDays(n, -t), payee: '<i>Streamo</i>', purpose: '', amount: i === 4 ? -12.99 : -9.99 }));
    localStorage.clear(); localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await p.goto(url + '#mehr/assistent'); await p.reload(); await p.waitForTimeout(700);
  const st = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.assistent') || '{}'), KEY), txt = () => p.innerText('#view'), klick = async s => { await p.click(s); await p.waitForTimeout(250); };
  ok(/Lernen einschalten/.test(await txt()) && !/Das fällt mir auf/.test(await txt()), 'Lernen ist anfangs aus');
  await klick('[data-act=jvLernen]');
  let t = await txt();
  ok(/Wochenende/.test(t) && /Grundlage:/.test(t), 'Nach Zustimmung: Muster mit Grundlage');
  await p.evaluate(() => document.querySelectorAll('#view details').forEach(d => { d.open = true; }));
  ok((await txt()).includes('<i>Streamo</i>: teurer geworden') && !(await p.$('#view .as-k i')), 'Händlernamen werden nicht als HTML ausgeführt');
  await klick('[data-act=jvNein][data-arg=wochenende]'); ok(!/Am Wochenende/.test(await txt()) && (await st()).strenge.wochenende === 1, '„Stimmt nicht“ wird gelernt');
  await p.fill('#jvW', 'Tankkosten im Blick'); await klick('#jvWunsch button'); await klick('[data-act=jvBau]');
  ok(/Tankkosten im Blick[\s\S]*Draft-PR/.test(await p.evaluate(() => navigator.clipboard.readText())), 'Wunsch: Bauauftrag wird kopiert');
  await p.fill('#jvName', 'Jarvis'); await p.locator('#jvName').blur(); await p.waitForTimeout(250);
  ok(await p.innerText('#view h1') === 'Jarvis', 'Eigener Name');

  // KI-Kontext: Muster erst nach eigener Zustimmung
  const frage = async q => { await p.goto(url + '#ki'); await p.waitForTimeout(700); await p.fill('#kcQ', q); await p.click('.kc-send'); await p.waitForTimeout(900); return gesendet[gesendet.length - 1]; };
  let q = await frage('Was meinst du?');
  ok(q && q.context.includes('Dein Name in dieser App: Jarvis') && !q.context.includes('Gelerntes'), 'Ohne Zustimmung gehen keine Muster an die KI');

  // Code einrichten
  await p.goto(url + '#mehr/assistent'); await p.waitForTimeout(400); await klick('[data-act=jvCode]');
  await p.fill('#asCode', '123456'); await p.fill('#asCode2', '123456'); await klick('#asOk'); ok(/nicht 123456/.test(await p.innerText('#asErr')), 'Einfacher Code wird abgelehnt');
  await p.fill('#asCode', '493817'); await p.fill('#asCode2', '493817'); await p.click('#asOk'); await p.waitForSelector('#asDlg', { state: 'detached' });
  ok(!!(await st()).gate && !JSON.stringify(await st()).includes('493817'), 'Code gespeichert, nur als Prüfwert');
  await p.waitForTimeout(300); await p.click('#jvM'); await p.waitForSelector('#asDlg'); await klick('#asNein');
  ok(!(await p.isChecked('#jvM')) && !(await st()).muster, 'Mehr erlauben ohne Freigabe geht nicht');
  await p.click('#jvM'); await p.fill('#asCode', '493817'); await p.click('#asOk'); await p.waitForSelector('#asDlg', { state: 'detached' }); await p.waitForTimeout(200);
  ok((await st()).muster === true, 'Mit Code erlaubt');
  q = await frage('Und jetzt?'); ok(q.context.includes('Gelerntes Zahlungsverhalten') && q.context.includes('Streamo'), 'Muster gehen nach Zustimmung mit');

  // Geschützte Aktion der KI
  antwort = { reply: 'Eintragen?', actions: [{ art: 'geld', betrag: 12, wofuer: 'Kino', einnahme: false }] }; await frage('Trag 12 Euro Kino ein');
  const geld = '[data-act=kiDo]:has-text("Prüfen")';
  await p.click(geld); await p.waitForSelector('#asDlg'); await p.fill('#asCode', '000001'); await p.click('#asOk'); await p.waitForFunction(() => document.querySelector('#asErr').textContent);
  ok(/stimmt nicht/.test(await p.innerText('#asErr')) && await p.isHidden('#sheet'), 'Falscher Code: Eintrag öffnet sich nicht');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250); ok((await txt()).includes('Nicht freigegeben'), 'Abbruch: Aktion bleibt offen');
  await p.click(geld); await p.fill('#asCode', '493817'); await p.click('#asOk'); await p.waitForSelector('#asDlg', { state: 'detached' }); await p.waitForTimeout(300);
  ok(await p.isVisible('#sheet') && (await st()).log.some(l => l.t === 'Geld eintragen' && l.ok), 'Mit Code: Eintrag öffnet sich, Protokoll geschrieben');
  antwort = { reply: 'Idee', actions: [{ art: 'erweiterung', titel: 'Kinokosten <u>x</u>', nutzen: 'oft' }] }; await p.reload(); await p.waitForTimeout(500); await frage('Hast du eine Idee?');
  await p.click('[data-act=kiDo]:has-text("Übernehmen")'); await p.waitForTimeout(300); ok((await st()).wuensche[0].t === 'Kinokosten <u>x</u>', 'KI-Idee landet auf der Wunschliste');

  // Face ID (virtuell)
  const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto(url + '#mehr/assistent'); await p.reload(); await p.waitForTimeout(900);
  ok(!(await p.$('#view .as-k u')), 'KI-Text auf der Wunschliste wird nicht als HTML ausgeführt');
  await p.click('[data-act=jvFace]'); await p.fill('#asCode', '493817'); await p.click('#asOk'); await p.waitForTimeout(1500);
  ok(!!((await st()).gate || {}).pass, 'Face ID eingerichtet');
  await p.click('#jvS_geld'); await p.waitForSelector('#asDlg'); await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p.click('#asFaceBtn'); await p.waitForTimeout(800);
  ok(await p.isVisible('#asDlg') && (await st()).schutz.geld, 'Face ID nicht erkannt: keine Freigabe');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true }); await p.click('#asFaceBtn'); await p.waitForSelector('#asDlg', { state: 'detached', timeout: 5000 }); await p.waitForTimeout(200);
  ok((await st()).schutz.geld === false, 'Face ID erkannt: Freigabe');
  await p.click('[data-act=jvOffen]'); await p.click('#asDlg summary'); await p.fill('#asPw', 'falsch'); await klick('#asReset'); ok(!!(await st()).gate, 'Falsches Sync-Passwort entfernt die Sperre nicht');
  await p.fill('#asPw', 'test-passwort'); await klick('#asReset'); ok(!(await st()).gate, 'Code vergessen: Sync-Passwort entfernt die Sperre');

  // v0.33.0: Lagebericht
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.settings.homeOrder = null; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.waitForTimeout(500); const lage = '.as-lage';
  ok(!(await p.$(lage)), 'Solange die Einrichtung angeboten wird, kommt keine zweite Karte dazu');
  for (let i = 0; i < 3 && !(await p.$(lage)); i++) { const n = p.locator('#view button:has-text("Nein danke"), #view button:has-text("Später")').first(); if (!(await n.count())) break; await n.click(); await p.waitForTimeout(300); }
  ok(await p.isVisible(lage) && /Jarvis/.test(await p.innerText(lage)) && /€|Minus|Fixkosten/.test(await p.innerText(lage)), 'Lagebericht steht auf Heute');
  await klick('[data-act=jvLageOk]'); await p.reload(); await p.waitForTimeout(500); ok(!(await p.$(lage)), '„Gelesen“ blendet ihn bis morgen aus');
  let vorher = gesendet.length; await p.goto(url + '#ki'); await p.waitForTimeout(700); await p.fill('#kcQ', 'Hey Jarvis, Lagebericht!'); await p.click('.kc-send'); await p.waitForTimeout(400);
  ok(gesendet.length === vorher && /Guten|Hallo|Gute/.test(await p.locator('.kc-msg.ai').last().innerText()), 'Lagebericht im Chat kommt vom Gerät, nicht von der KI');
  ok(/Jarvis ist eine KI und kann sich irren/.test(await txt()), 'KI-Hinweis steht über der Eingabe');

  // App-Sperre
  await p.goto(url + '#mehr/assistent'); await p.waitForTimeout(400); ok(!(await p.$('#jvApp')), 'App-Sperre erst mit Code');
  await klick('[data-act=jvCode]'); await p.fill('#asCode', '493817'); await p.fill('#asCode2', '493817'); await p.click('#asOk'); await p.waitForSelector('#asDlg', { state: 'detached' }); await p.waitForTimeout(300);
  await p.click('#jvApp'); await p.waitForTimeout(300); ok((await st()).sperre === true, 'App-Sperre an');
  await p.goto(url + '#heute'); await p.reload(); await p.waitForSelector('#asDlg');
  const zu = () => p.evaluate(() => getComputedStyle(document.querySelector('#view')).visibility === 'hidden');
  ok(await zu() && !(await p.$('#asNein')), 'Start: Inhalt verdeckt, kein Abbrechen');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.isVisible('#asDlg') && await zu(), 'Escape öffnet die Sperre nicht');
  await p.fill('#asCode', '000001'); await p.click('#asOk'); await p.waitForTimeout(700); ok(await zu(), 'Falscher Code: bleibt zu');
  if (process.env.SHOT3) await p.screenshot({ path: process.env.SHOT3 });
  await p.fill('#asCode', '493817'); await p.click('#asOk'); await p.waitForSelector('#asDlg', { state: 'detached' }); ok(!(await zu()), 'Richtiger Code: offen');
  const sicht = v => p.evaluate(x => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await sicht('hidden'); ok(await zu(), 'Im App-Umschalter ist der Inhalt verdeckt'); await sicht('visible'); ok(!(await zu()) && !(await p.$('#asDlg')), 'Kurz weg: ohne Code weiter');
  await sicht('hidden'); await p.evaluate(() => { const d = Date.now; Date.now = () => d() + 130000; }); await sicht('visible'); await p.waitForSelector('#asDlg'); ok(await zu(), 'Nach 2 Minuten weg: wieder gesperrt');
  await p.click('#asDlg summary'); await p.fill('#asPw', 'test-passwort'); await p.click('#asReset'); await p.waitForSelector('#asDlg', { state: 'detached' }); await p.waitForTimeout(200);
  ok(!(await zu()) && !(await st()).sperre && !(await st()).gate, 'Code vergessen: Sync-Passwort öffnet und entfernt die Sperre');

  // Datenschutz auf einen Blick
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(700); await p.check('#kcCtx'); await p.goto(url + '#mehr/daten'); await p.waitForTimeout(400);
  const ds = () => p.innerText('.ds'); ok(/Das verlässt gerade dein Gerät/.test(await ds()) && /KI bekommt Überblick/.test(await ds()) && /gelernte Muster/.test(await ds()), 'Datenschutz: zeigt den echten Stand');
  if (process.env.SHOT4) await p.screenshot({ path: process.env.SHOT4, fullPage: true });
  await klick('[data-act=dsSparsam]'); ok(!(await p.$('[data-act=dsSparsam]')) && !(await st()).muster && await p.evaluate(k => localStorage.getItem(k + '.kiCtx') === 'aus' && localStorage.getItem(k + '.logos') === 'aus' && !!JSON.parse(localStorage.getItem(k)).sync.token, KEY), 'Ein Tipp schaltet alles Optionale aus, Sync bleibt');
  q = await frage('Kurz?'); ok(!q.context.includes('Gelerntes') && !/frei verfügbar/.test(q.context), 'Danach bekommt die KI weder Überblick noch Muster');
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(300); await p.click('.ds summary'); await klick('[data-act=dsNutz]');
  await p.goto(url + '#umsaetze'); await p.waitForTimeout(200); await p.goto(url + '#ziele'); await p.waitForTimeout(200);
  ok(await p.evaluate(k => localStorage.getItem(k + '.nutzung') === null, KEY) && !Object.keys((await st()).zeit).length, 'Zähler aus: es wird nichts mehr gezählt');

  // Fehlerprotokoll
  await p.evaluate(() => { for (let i = 0; i < 3; i++) dispatchEvent(new ErrorEvent('error', { error: new Error('Betrag "Miete Müller" 1.234,56 passt nicht DE89370400440532013000') })); dispatchEvent(new ErrorEvent('error', { error: new TypeError("Cannot read properties of undefined (reading 'x')") })); });
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(300); const fp = JSON.parse(await p.evaluate(k => localStorage.getItem(k + '.fehler'), KEY));
  ok(fp.length === 2 && fp[1].n === 3 && !/Miete|Müller|1\.234|370400/.test(JSON.stringify(fp)) && /reading 'x'/.test(fp[0].m), 'Fehlerprotokoll: zusammengefasst, ohne Namen, Beträge und IBAN');
  await p.click('summary:has-text("Fehlerprotokoll")'); await klick('[data-act=errKopie]'); ok(/reading 'x'/.test(await p.evaluate(() => navigator.clipboard.readText())), 'Fehlerprotokoll kopieren');
  await klick('[data-act=errWeg]'); ok(await p.evaluate(k => localStorage.getItem(k + '.fehler') === null, KEY), 'Fehlerprotokoll leeren');
  errs.splice(0, errs.length, ...errs.filter(e => !/passt nicht|reading 'x'/.test(e)));
  await p.goto(url + '#mehr/assistent'); await p.waitForTimeout(400);
  const raus = await p.$$eval('#view .btn', l => l.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent).join()); ok(!raus, 'Kein Knopftext ragt heraus ' + raus);
  const klein = await p.$$eval('#view button, #view a.btn, #view .as-h', l => l.filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < 44; }).length), breit = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(!klein && breit, 'Tippflächen ≥ 44 px, nichts ragt seitlich heraus (' + klein + ')');
  if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT, fullPage: true }); }
  ok(!errs.length, 'Keine Skriptfehler ' + errs.join(' | '));
  await b.close();
};
