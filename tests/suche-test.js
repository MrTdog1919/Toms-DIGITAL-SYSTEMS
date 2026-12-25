// Suche für alles (Dev-Funktion): node tests/suche-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Suchfeld oben auf Heute (auch im Ruhig-Modus), Lupe auf jeder Seite, findet Buchungen/Abos/Hilfe/Seiten,
// Sprung in Umsätze, kein Netzverkehr, aufgeräumtes Mehr. Nur fiktive Beispieldaten.
// Für die Beta mit BETA=1 starten: dann wird geprüft, dass Logos aus dem Internet fest aus sind.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
const BETA = process.env.BETA === '1'; // Beta: Logos fest aus
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    s.tx.push({ id: 'such1', date: MP.localToday(), payee: 'Zauberladen Xylophon', purpose: 'Kartenzahlung', amount: -12.5, ownCat: '', ownRef: '', note: '' });
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus'); // Netz-Prüfung ohne Logos
  }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const origin = new URL(url).origin; const net = [];
  p.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) net.push(r.url()); });

  // Suche nur einmal: Lupe im Kopf (P1, 24.12.2026), kein zweites Suchfeld im Inhalt
  // Die Beta hat noch den Stand vor P1 (Suchfeld über der Überschrift + Lupe): dort höchstens ein Feld, richtig platziert.
  const feld = await p.$$eval('#view .gsearch', l => l.map(e => { const r = e.getBoundingClientRect(), h = document.querySelector('#view h1'); return r.height >= 44 && !!h && r.top < h.getBoundingClientRect().top; }));
  if (BETA && feld.length) ok(feld.length === 1 && feld[0], 'Beta: genau ein Suchfeld, über der Überschrift, Tippfläche ≥ 44 px');
  else ok(!feld.length, 'Heute: kein doppeltes Suchfeld im Inhalt');
  ok(await p.evaluate(() => { const r = document.querySelector('#searchBtn').getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }), 'Lupe oben: Tippfläche ≥ 44 px');

  await p.click('#searchBtn'); await p.waitForTimeout(250);
  ok(await p.isVisible('#gQ'), 'Antippen öffnet die Suche');
  ok(await p.evaluate(() => document.activeElement && document.activeElement.id === 'gQ'), 'Cursor steht direkt im Suchfeld');
  ok((await p.innerText('#gList')).includes('Zum Beispiel'), 'Leere Suche zeigt Beispiele');

  const ask = async q => { await p.fill('#gQ', q); await p.waitForTimeout(150); return p.innerText('#gList'); };
  let r = await ask('Zauberladen');
  ok(/Buchungen[\s\S]*Zauberladen Xylophon/.test(r), 'Findet Bankbuchungen');
  r = await ask('12,50');
  ok(r.includes('Zauberladen'), 'Findet Buchung per Betrag „12,50“');
  r = await ask('Welche Abos habe ich?');
  ok(r.includes('Beste Antwort') && r.includes('Netflix'), 'Frage nach Abos findet Abos');
  r = await ask('Backup');
  ok(/Gehe zu[\s\S]*Backup/.test(r), 'Findet Seiten der App (Backup)');
  r = await ask('wie kündige ich');
  ok(r.includes('Wie kündige ich ein Abo?'), 'Findet Hilfe');
  r = await ask('qqqxxyyzz');
  ok(r.includes('Nichts gefunden'), 'Kein Treffer: klare Meldung');

  await ask(''); await p.click('[data-gq="Miete"]'); await p.waitForTimeout(150);
  ok((await p.inputValue('#gQ')) === 'Miete' && (await p.innerText('#gList')).includes('Miete'), 'Beispiel-Taste füllt die Suche');

  // Sprung in Umsätze
  await ask('Zauberladen');
  await p.click('[data-gtx]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => location.hash) === '#umsaetze' && (await p.inputValue('#txQ')) === 'zauberladen', '„In Umsätze zeigen“ öffnet Umsätze mit Suchbegriff');
  ok(await p.isHidden('#sheet'), 'Suche schließt sich dabei');

  // Lupe auf anderer Seite, Seite öffnen
  await go('#mehr/einstellungen');
  await p.click('#searchBtn'); await p.waitForTimeout(250);
  ok(await p.isVisible('#gQ'), 'Lupe oben rechts öffnet die Suche auch auf Unterseiten');
  await ask('Regeln');
  await p.click('#gList a[href="#mehr/rules"]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => location.hash) === '#mehr/rules' && await p.isHidden('#sheet'), 'Treffer „Gehe zu“ öffnet die Seite');

  // Ruhig-Modus: Suche bleibt da
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.settings.calm = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  ok(await p.isVisible('#view .calm') && await p.isVisible('#searchBtn'), 'Ruhig-Modus: Lupe bleibt sichtbar');

  // Aufgeräumtes Mehr
  await go('#mehr');
  if (await p.$('.tabs a[data-v=ausblick]')) ok(!(await p.$('.tiles .tile[href="#ausblick"]')), 'Mehr: keine doppelte Ausblick-Kachel');
  else ok((await p.$$('.tiles .tile[href="#ausblick"], .mk-auch a[href="#ausblick"]')).length === 1, 'Mehr: Ausblick genau einmal (Kachel oder klein bei „Auch hier“, Leiste hat den KI-Tab)');
  ok(!(await p.$('#view a[href="#mehr"]')), 'Unterseiten ohne doppelten „‹ Mehr“-Link');
  await go('#umsaetze');
  ok(await p.isVisible('#view details summary >> text=Monate im Überblick'), 'Monate im Überblick jetzt unter Umsätze (eingeklappt)');

  // Symbole und Firmenlogos
  ok(await p.$$eval('#view .li.tx .av', a => a.length > 0), 'Buchungen zeigen Symbol/Logo');
  ok(await p.evaluate(() => !document.querySelector('#view .av img')), 'Logos aus: kein Bild aus dem Netz, nur Buchstabe');
  await p.click('#searchBtn'); await p.waitForTimeout(200); await ask('Netflix');
  ok(await p.evaluate(() => [...document.querySelectorAll('#gList .av.brand .av-l')].some(e => e.textContent === 'N')), 'Netflix: rotes N ohne Internet');
  await p.click('#sheet [data-close].btn');
  ok(!net.length, 'Kein Netzverkehr durch die Suche' + (net.length ? ': ' + net.join(', ') : ''));
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  // Logos an: nur Webadresse bekannter Firmen, nie Beträge
  const logoReq = []; p.on('request', r => { if (r.url().includes('icons.duckduckgo.com')) logoReq.push(r.url()); });
  await p.evaluate(k => localStorage.setItem(k + '.logos', 'an'), KEY);
  await go('#mehr'); await p.click('#searchBtn'); await p.waitForTimeout(200); await ask('Netflix'); await p.waitForTimeout(400);
  if (BETA) {
    // Beta: Logos aus dem Internet sind fest aus, auch wenn der Schalter auf „an“ steht
    ok(await p.evaluate(() => !document.querySelector('#gList .av img')), 'Beta: auch mit Schalter „an“ kein Logo-Bild');
    ok(!logoReq.length, 'Beta: keine Anfrage an den Logo-Dienst');
  } else {
    ok(await p.evaluate(() => !!document.querySelector('#gList .av img[src*="netflix.com"]')), 'Logos an: Netflix-Logo wird angezeigt');
    ok(logoReq.length > 0 && logoReq.every(u => /^https:\/\/icons\.duckduckgo\.com\/ip3\/[a-z0-9.-]+\.ico$/.test(u)), 'Logo-Abfrage enthält nur die Webadresse');
  }
  await b.close();
  console.log(fails ? `\n${fails} FEHLER` : '\nAlle Such-Prüfungen ok');
  process.exit(fails ? 1 : 0);
})();
