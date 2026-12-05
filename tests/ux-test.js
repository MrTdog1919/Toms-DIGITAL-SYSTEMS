// Nutzertest-Punkte (Playwright): node tests/ux-test.js http://localhost:8000/ [localStorage-Key]
// Prüft die Änderungen aus dem Nutzertest vom 01.12.2026. Supabase wird blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.testDate = ''; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const view = () => p.innerText('#view');
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  ok(await p.isVisible('.choice'), 'Einmalige Frage „Ruhig oder Alles“ sichtbar');
  ok(!/Stopp/.test(await view()), 'kein „Stopp“ mehr');
  ok((await view()).includes('Ruhig-Modus: aus'), 'Ruhig-Taste zeigt Zustand');
  await p.click('[data-act=viewPick][data-arg=calm]'); await p.waitForTimeout(300);
  ok(await p.isVisible('.calm'), 'Wahl „Ruhig“ zeigt einen Satz');
  ok((await p.$$('#view [data-act=calmOff]')).length === 1 && (await p.$$('#view .acts button')).length === 1, 'Ruhig-Modus: nur eine Taste „Alles anzeigen“ (nicht zwei gleiche)');
  await p.click('#view [data-act=calmOff]'); await p.waitForTimeout(300);
  ok(!(await p.isVisible('.choice')), 'Frage kommt nicht wieder');
  ok((await view()).includes('Ruhig-Modus: aus') && !(await p.isVisible('.calm')), '„Alles anzeigen“ schaltet den Ruhig-Modus aus');
  await p.click('[data-act=calmOn]'); await p.waitForTimeout(300);
  ok(await p.isVisible('.calm'), 'Ruhig-Taste schaltet wieder ein');
  await p.click('#view [data-act=calmOff]'); await p.waitForTimeout(300);
  const order = await p.evaluate(() => { const a = document.querySelector('.achrow'), f = document.querySelector('#buyForm'); return !a || !!(f.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING); });
  ok(order, 'Abzeichen stehen unter dem Kaufcheck');
  // + Fenster
  await p.click('#addBtn'); await p.waitForTimeout(300);
  ok(await p.isVisible('input[name=amount]') && await p.isVisible('input[name=payee]'), '+: Betrag und Name sichtbar');
  ok(!(await p.isVisible('select[name=ownCat]')), '+: Kategorie & Co. unter „Mehr Angaben“');
  await p.click('#sheet details.more > summary'); ok(await p.isVisible('select[name=ownCat]'), '„Mehr Angaben“ klappt auf');
  await p.fill('input[name=amount]', '12'); await p.fill('input[name=payee]', 'Testdöner');
  await p.click('#txForm .acts button.btn:not(.dang)'); await p.waitForTimeout(400);
  ok(await p.isHidden('#sheet'), 'Eintragen mit nur Betrag + Name klappt');
  // Umsätze
  await go('#umsaetze');
  ok((await view()).includes('Übrig') && !(await view()).includes('Saldo'), '„Übrig“ statt „Saldo“');
  ok((await p.$$('.amt .dir')).length > 0, '↓/↑ bei Beträgen');
  await p.fill('#txQ', 'testdoner'); await p.waitForTimeout(500);
  ok((await view()).includes('Testdöner'), 'Suche verzeiht Tippfehler (testdoner → Testdöner)');
  await p.fill('#txQ', 'xyzq'); await p.waitForTimeout(500);
  ok((await view()).includes('Nichts gefunden'), 'Suche findet nicht einfach alles');
  await p.fill('#txQ', ''); await p.waitForTimeout(400);
  await p.click('[data-act=filter][data-arg=hinweis]'); await p.waitForTimeout(300);
  ok((await view()).includes('Alle Monate · nur Umsätze mit Hinweis'), 'Hinweise-Filter erklärt sich');
  await p.click('[data-act=filter][data-arg=alle]'); await p.waitForTimeout(300);
  // Beträge runden
  await go('#mehr/einstellungen/runden'); // ab v0.17: Gruppen + Suche, jede Änderung speichert sofort
  await p.check('input[name=round]'); await p.waitForTimeout(300);
  await go('#umsaetze');
  ok(!/,\d\d\s€/.test(await p.innerText('#txRows')), 'Beträge runden: keine Cent mehr in der Liste');
  // Import
  await go('#import');
  ok((await p.$$('.steps details')).length === 3, 'Import-Anleitung in Schritten pro Bank');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine waagerechte Verschiebung');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close();
  console.log(fails ? `${fails} FEHLER` : 'Nutzertest-Punkte ok');
  process.exit(fails ? 1 : 0);
})();
