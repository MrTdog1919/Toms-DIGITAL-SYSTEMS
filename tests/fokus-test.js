// Dev-Patch 99q (Playwright): node tests/fokus-test.js http://localhost:8000/dev/ [localStorage-Key]
// Fokus: Timer (Start, Pause, Weiter, Fertig, Ablauf, Abbrechen), „Was mache ich jetzt?“, Aufgabe zerlegen,
// „☐“-Zeilen aus einer KI-Antwort werden per Tipp zu Aufgaben. Supabase wird blockiert (keine echte KI-Anfrage).
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', () => { }); // Anfrage bleibt offen: die Frage bleibt im Chat sichtbar
  await ctx.route('**/api.open-meteo.com/**', r => r.abort());
  let p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.calm = false; s.settings.viewChosen = true; s.betaOk = true; s.betaSince = Date.now(); s.sync = { ...(s.sync || {}), token: 'testtoken' }; localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.fokus'); localStorage.removeItem(k + '.kichat'); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('a.mkt[href="#mehr/fokus"]'), 'Mehr: Kachel „Fokus“');
  await p.click('a.mkt[href="#mehr/fokus"]'); await p.waitForTimeout(300);
  ok(await p.isVisible('#view h1 >> text=Fokus') && await p.isVisible('#fkForm'), 'Seite Fokus mit Startformular');
  const fok = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.fokus') || '{}'), KEY);
  const klick = sel => p.$eval(sel, e => e.click());

  // Timer
  await klick('[data-act=fokDauer][data-arg="15"]'); await p.waitForTimeout(200);
  ok((await fok()).dauer === 15 && await p.getAttribute('[data-act=fokDauer][data-arg="15"]', 'aria-pressed') === 'true', 'Dauer 15 Minuten gewählt');
  await p.fill('#fkTitel', 'Tour planen'); await klick('#fkForm .btn'); await p.waitForTimeout(300);
  let f = await fok();
  ok(f.lauf && f.lauf.dauer === 15 && f.lauf.titel === 'Tour planen', 'Start: Block läuft (15 Min., „Tour planen“)');
  ok(/^1[45]:\d\d$/.test(await p.innerText('#fkZeit')), 'Anzeige zählt herunter: ' + await p.innerText('#fkZeit'));
  await klick('[data-act=fokPause]'); await p.waitForTimeout(200);
  f = await fok(); ok(!f.lauf && f.pause && f.pause.rest > 800000, 'Pause hält den Rest an');
  await klick('[data-act=fokWeiter]'); await p.waitForTimeout(200);
  f = await fok(); ok(f.lauf && !f.pause, 'Weiter setzt fort');
  await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k + '.fokus')); o.lauf.end = Date.now() - 500; localStorage.setItem(k + '.fokus', JSON.stringify(o)); }, KEY);
  await p.waitForTimeout(1400);
  f = await fok(); ok(!f.lauf && f.log.length === 1 && f.log[0].min === 15 && f.log[0].t === 'Tour planen', 'Ablauf: Block wird gezählt');
  ok(await p.isVisible('#toast') && (await p.innerText('#toast')).includes('Block geschafft'), 'Hinweis „Block geschafft“');
  ok((await p.innerText('.fk-heute')).includes('1 Block'), 'Heute-Zeile: 1 Block');
  await klick('#fkForm .btn'); await p.waitForTimeout(250); await klick('[data-act=fokFertig]'); await p.waitForTimeout(250);
  f = await fok(); ok(f.log.length === 2 && f.log[1].min >= 1 && !f.lauf, 'Früher fertig zählt die gelaufene Zeit');
  await klick('#fkForm .btn'); await p.waitForTimeout(250); await klick('[data-act=fokAb]'); await p.waitForTimeout(250);
  f = await fok(); ok(f.log.length === 2 && !f.lauf, 'Abbrechen zählt nicht');

  // KI: Jetzt + Zerlegen (kiSend wird abgefangen)
  ok(!(await p.isDisabled('[data-act=fokJetzt]')), 'Mit Sync-Passwort: KI-Knöpfe an');
  await klick('[data-act=fokJetzt]'); await p.waitForTimeout(500);
  const q1 = await p.evaluate(() => ({ q: [...document.querySelectorAll('.kc-msg.me .kc-txt')].map(e => e.textContent), ctx: !!(document.querySelector('#kcCtx') || {}).checked, h: location.hash }));
  ok(q1.h === '#ki' && q1.q.some(x => x.includes('genau EINE')) && q1.ctx === true, 'Jetzt: Frage an die KI, Überblick eingeschaltet');
  await p.evaluate(k => localStorage.removeItem(k + '.kichat'), KEY);
  await p.goto(url + '#mehr/fokus'); await p.reload(); await p.waitForTimeout(500);
  await p.evaluate(() => { const i = document.querySelector('#fkZer'); i.value = 'Steuererklärung'; document.querySelector('#fkZerForm').requestSubmit(); });
  await p.waitForTimeout(500);
  const q2 = await p.evaluate(() => [...document.querySelectorAll('.kc-msg.me .kc-txt')].map(e => e.textContent));
  ok(q2.length >= 1 && q2[q2.length - 1].includes('„Steuererklärung“') && q2[q2.length - 1].includes('☐'), 'Zerlegen: Frage enthält die Aufgabe und die ☐-Regel');

  await p.close(); p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); // alte Seite mit offener Anfrage schließen
  // KI-Antwort mit ☐-Zeilen → Aufgaben
  await p.evaluate(k => localStorage.setItem(k + '.kichat', JSON.stringify({ v: 1, msgs: [{ role: 'user', content: 'Zerlege …' }, { role: 'assistant', content: 'So geht es leichter:\n☐ Belege in einen Ordner legen\n- ☐ Zugangsdaten suchen\n☐ **Formular** öffnen und speichern', actions: [] }] })), KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('[data-act=kiZer]') && (await p.innerText('.kc-acts')).includes('3 Schritte'), 'KI-Antwort: Knopf „3 Schritte als Aufgaben anlegen“');
  await klick('[data-act=kiZer]'); await p.waitForTimeout(1500);
  const titel = await p.evaluate(() => new Promise(res => { const fr = document.querySelector('#kiBridge'); const on = e => { if (e.data && e.data.id === 'tst') { removeEventListener('message', on); res(JSON.stringify(e.data)); } }; addEventListener('message', on); fr.contentWindow.postMessage({ type: 'cp-get', id: 'tst' }, '*'); setTimeout(() => res(''), 3000); }));
  ok(['Belege in einen Ordner legen', 'Zugangsdaten suchen', 'Formular öffnen und speichern'].every(x => titel.includes(x)), 'Drei Aufgaben stehen in Planen');
  ok(await p.isVisible('.kc-st.ok >> text=In Planen') && !(await p.isVisible('[data-act=kiZer]')), 'Knopf zeigt „In Planen“');

  // Schnellmenü
  await p.goto(url + '#heute'); await p.waitForTimeout(400);
  await p.evaluate(() => schnellMenue()); await p.waitForTimeout(300);
  ok(await p.isVisible('[data-schnell=fok]'), 'Schnellmenü: Eintrag „Fokus-Timer“');
  await klick('[data-schnell=fok]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash) === '#mehr/fokus', 'Schnellmenü öffnet Fokus');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Fokus ok');
  process.exit(fails ? 1 : 0);
})();
