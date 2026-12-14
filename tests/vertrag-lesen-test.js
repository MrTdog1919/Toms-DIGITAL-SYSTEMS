// Vertrag aus Dokument (Dev-Patch 99y): node tests/vertrag-lesen-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Die KI-Antwort wird nachgestellt (fiktive Police), es geht nichts an eine echte KI.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/', KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  let sent = null, antwort = { gefunden: true, name: 'Muster Hausrat AG', sparte: 'Hausrat', betrag: 96, intervall: 12, vertragsnr: 'HR-2026-1', beginn: '2026-01-01', ende: '2027-01-01', frist_monate: 3, notiz: 'Selbstbeteiligung 150 €', sicherheit: 90, hinweis: '' };
  await ctx.route('**/*supabase.co/**', r => {
    if (r.request().url().includes('/ki-vertrag')) { sent = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, vertrag: antwort }) }); }
    return r.abort();
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  const seed = sync => p.evaluate(([k, sync]) => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); if (sync) s.sync = { token: 'test-passwort' }; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, sync]);
  await seed(false); await p.goto(url + '#vertraege'); await p.reload(); await p.waitForTimeout(600);
  ok(!(await p.$('[data-act=vertragLesen]')), 'Ohne Sync-Passwort kein Knopf „Aus Foto, PDF oder Text“');
  await seed(true); await p.goto(url + '#vertraege'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('[data-act=vertragLesen]'), 'Mit Sync-Passwort: Knopf sichtbar');
  await p.click('[data-act=vertragLesen]'); await p.waitForTimeout(400);
  ok(/Datenschutz/.test(await p.innerText('#sheet')) && /nicht gespeichert/.test(await p.innerText('#sheet')), 'Datenschutz-Hinweis steht im Fenster');
  await p.click('#vlGo'); await p.waitForTimeout(200);
  ok(/Bitte ein Foto/.test(await p.innerText('#vlMsg')) && sent === null, 'Ohne Eingabe: Hinweis, nichts gesendet');
  await p.fill('#vlForm textarea[name=t]', 'Muster Hausrat AG, Versicherungsschein HR-2026-1, Jahresbeitrag 96,00 EUR'); await p.click('#vlGo'); await p.waitForTimeout(900);
  ok(sent && sent.text && !sent.image && !sent.pdf, 'Nur der Text wurde gesendet');
  ok(await p.inputValue('#entForm input[name=name]') === 'Muster Hausrat AG', 'Vorschlag: Name übernommen');
  ok(await p.inputValue('#entForm input[name=vertragsnr]') === 'HR-2026-1' && await p.inputValue('#entForm select[name=sparte]') === 'Hausrat', 'Vorschlag: Nummer und Vertragsart');
  ok(await p.inputValue('#entForm select[name=interval]') === '12' && await p.inputValue('#entForm select[name=notice]') === '3', 'Vorschlag: jährlich, 3 Monate Frist');
  ok(!(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).recurring.some(r => r.name === 'Muster Hausrat AG'), KEY)), 'Noch nichts gespeichert, bevor du bestätigst');
  await p.click('#entForm .acts button.btn:not(.dang)'); await p.waitForTimeout(500);
  ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).recurring.some(r => r.name === 'Muster Hausrat AG' && r.sparte === 'Hausrat'), KEY), 'Nach „Speichern“ liegt der Vertrag in den Fixkosten');
  antwort = { ...antwort, gefunden: false };
  await p.goto(url + '#vertraege'); await p.waitForTimeout(500); await p.click('[data-act=vertragLesen]'); await p.waitForTimeout(300);
  await p.fill('#vlForm textarea[name=t]', 'Einkaufsliste'); await p.click('#vlGo'); await p.waitForTimeout(800);
  ok(/keinen Vertrag erkannt/.test(await p.innerText('#vlMsg')), 'Kein Vertrag erkannt: ehrliche Meldung');
  ok(errs.length === 0, 'keine Skriptfehler ' + errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
