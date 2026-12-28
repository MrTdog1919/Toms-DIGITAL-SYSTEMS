// Siri-Stil der KI (Dev-Patch 99zi): node tests/ki-siri-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Schnellbefehl „Öffne Fixkosten“ ohne Serveraufruf, Satz mit mehr Inhalt geht an die KI, KI-Seitenvorschlag öffnet selbst,
// Profil nur im Gerät und im Versand, Überblick wird kurz zwischengespeichert, Schalter „Seiten selbst öffnen“ aus = alles über die KI.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/', KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  s.sync = { token: 'Beispiel-Passwort-123' };
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const gesendet = []; let seiteAntwort = false;
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/\/functions\/v1\/ki-chat$/.test(u)) {
      const body = JSON.parse(r.request().postData() || '{}'); gesendet.push(body);
      if (body.check) return r.fulfill({ json: { ok: true, ready: true, model: 'claude-haiku-5-5', usedUsd: 0.01, limitUsd: 1.1 } });
      const actions = seiteAntwort ? [{ art: 'seite', seite: 'sparziele' }] : [];
      const reply = seiteAntwort ? 'Ich öffne die Sparziele.' : 'Das sind deine Ausgaben im Dezember.';
      if (body.stream) return r.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ t: 'end', ok: true, reply, actions, usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 }) + '\n' });
      return r.fulfill({ json: { ok: true, reply, actions, usage: { in: 10, out: 5 }, usedUsd: 0.02, limitUsd: 1.1 } });
    }
    r.abort();
  });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, KEY);
  await p.goto(url + '#ki'); await p.reload(); await p.waitForTimeout(900);
  const msgs = () => gesendet.filter(x => x.messages).length;
  // 1) Schnellbefehl
  await p.fill('#kcQ', 'Öffne Fixkosten'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(500);
  ok(/#mehr\/recurring/.test(await p.evaluate(() => location.hash)), '„Öffne Fixkosten“ öffnet die Seite Fixkosten');
  ok(msgs() === 0, 'Schnellbefehl ruft den KI-Server nicht auf (kein Kosten, offline)');
  // 2) Satz mit mehr Inhalt geht an die KI
  await p.goto(url + '#ki'); await p.waitForTimeout(500);
  ok(await p.isVisible('.kc-msg.ai:has-text("Ich öffne")'), 'Verlauf zeigt „Ich öffne Fixkosten“');
  await p.fill('#kcQ', 'Zeig mir meine Ausgaben im Dezember'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  ok(msgs() === 1, 'Komplexe Frage geht an die KI');
  // 3) KI schlägt nur eine Seite vor → öffnet selbst
  seiteAntwort = true;
  await p.fill('#kcQ', 'Bring mich zu dem, wo ich fürs Sparen eintrage'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(900);
  ok(/#mehr\/goals/.test(await p.evaluate(() => location.hash)), 'KI-Seitenvorschlag öffnet ohne Nachfrage (Sparziele)');
  seiteAntwort = false;
  // 4) Profil
  await p.goto(url + '#ki'); await p.waitForTimeout(500);
  await p.waitForSelector('#kcPrefsToggle'); if(await p.getAttribute('#kcPrefsToggle','aria-expanded')!=='true')await p.click('#kcPrefsToggle'); if(await p.getAttribute('#kpBox','open')===null)await p.click('#kpBox summary'); await p.fill('#kpName', 'Tom'); await p.dispatchEvent('#kpName', 'change');
  await p.selectOption('#kpStil', 'ausfuehrlich'); await p.fill('#kpNotiz', 'Abends bin ich müde, morgens passt es besser.'); await p.dispatchEvent('#kpNotiz', 'change');
  ok(await p.evaluate(k => /Tom/.test(localStorage.getItem(k + '.kiprofil') || ''), KEY), 'Profil liegt im Gerät (<KEY>.kiprofil)');
  ok(!(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).sync ? JSON.stringify(JSON.parse(localStorage.getItem(k))).includes('müde') : false, KEY)), 'Profil steht nicht in den Finanzdaten (Sync)');
  await p.fill('#kcQ', 'Was steht an?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  const m = gesendet.filter(x => x.messages).pop();
  ok(/Anrede\/Name: Tom/.test(m.context) && /ausführlich/.test(m.context) && /müde/.test(m.context), 'Profil geht mit der Frage an die KI');
  // 5) Zwischenspeicher: zweite Frage direkt danach nutzt denselben Überblick (Kürzel bleiben gleich)
  const c1 = m.context.replace(/^Profil[^\n]*\n/, '');
  await p.fill('#kcQ', 'Und morgen?'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  const m2 = gesendet.filter(x => x.messages).pop();
  ok(m2.context.replace(/^Profil[^\n]*\n/, '') === c1, 'Überblick wird kurz zwischengespeichert (gleich innerhalb von 20 s)');
  // 6) Schalter aus
  await p.waitForSelector('#kcPrefsToggle'); if(await p.getAttribute('#kcPrefsToggle','aria-expanded')!=='true')await p.click('#kcPrefsToggle'); if(await p.getAttribute('#kpBox','open')===null)await p.click('#kpBox summary'); await p.uncheck('#kpAuto'); await p.waitForTimeout(200);
  const vor = msgs(); await p.fill('#kcQ', 'Öffne Statistik'); await p.click('#kcForm button[type=submit]'); await p.waitForTimeout(800);
  ok(msgs() === vor + 1 && await p.evaluate(() => location.hash) === '#ki', 'Schalter aus: auch „Öffne …“ läuft über die KI');
  ok(errs.length === 0, 'Keine Skriptfehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close(); console.log(fails ? fails + ' FEHLER' : 'Alles ok'); process.exit(fails ? 1 : 0);
})();
