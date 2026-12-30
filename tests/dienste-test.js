// Dienste (v0.35.0): node tests/dienste-test.js http://localhost:8000/ [localStorage-Key]
// Prüft: Teilen-Fenster (WhatsApp, E-Mail, Kopieren, Teilen-Menü), Geld anfordern mit PayPal.Me, Unterwegs (Route, Orte, Parkplatz, Tankpreise),
// Fokus-Musik, Abo-Seiten, Sprachbefehle. Kein Dienst wird ohne Tipp angefragt. Tankerkönig ist nachgebildet, alle Daten sind erfunden.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/';
const KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = ([k, profil]) => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.recurring = [{ id: 'r1', name: 'Spotify', type: 'Abo', amount: 12.99, interval: 1, first: '2026-01-31', cat: 'Abos', mt: 1 }];
  const d = new Date(), t = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  s.tx = [{ id: 't1', date: t, payee: 'Pizzeria Beispiel', purpose: '', amount: -37.5, ownCat: '', ownRef: '', note: '' }];
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
  if (profil) CPP.create({ prefix: k }).anlegen({ name: 'Test', einwilligungen: {} });
};
const SCHL = '11111111-2222-3333-4444-555555555555';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', geolocation: { latitude: 52.517037, longitude: 13.38886, accuracy: 9 }, permissions: ['geolocation'] });
  const tank = [], kurs = [], fremd = []; let tankAntwort = null;
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (u.startsWith('https://creativecommons.tankerkoenig.de/json/list.php?')) {
      tank.push(new URL(u).searchParams);
      return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: tankAntwort || { ok: true, stations: [
        { id: 'a', brand: 'TEUERTANK', street: 'BEISPIELSTR.', houseNumber: '1', place: 'BERLIN', lat: 52.52, lng: 13.39, price: 1.799, isOpen: true },
        { id: 'b', brand: 'Günstig & Co', street: 'Musterweg', houseNumber: '2', place: 'Berlin', lat: 52.53, lng: 13.4, price: 1.699, isOpen: true },
        { id: 'c', brand: 'Zu', street: 'Weg', houseNumber: '3', place: 'Berlin', lat: 52.51, lng: 13.38, price: 1.599, isOpen: false }] } });
    }
    if (u.startsWith('https://api.frankfurter.dev/v2/rates?')) { const q = new URL(u).searchParams; kurs.push(q); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [{ date: '2026-12-23', base: 'EUR', quote: q.get('quotes'), rate: q.get('quotes') === 'USD' ? 1.25 : 0.9 }] }); }
    fremd.push(u); if (r.request().isNavigationRequest()) return r.fulfill({ contentType: 'text/html', body: '<p>nachgebildet</p>' }); r.abort();
  });
  ctx.setDefaultTimeout(6000);
  const p = await ctx.newPage(); const errs = [];
  await p.addInitScript(() => { window.__teilen = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__teilen.push(d); } }); window.__kopie = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__kopie = t; } } }); });
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to fetch|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const laden = async h => { await p.goto(url + h); await p.reload(); await p.waitForTimeout(500); };
  const breit = async w => { const x = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(x[0] <= x[1], w + ': passt auf ein kleines iPhone'); };
  const D = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + '.dienste') || '{}'), KEY);
  const toast = () => p.textContent('#toast');
  const zu = async () => { if (await p.$('#sheetBody [data-close]')) await p.click('#sheetBody [data-close]'); else await p.click('#sheet .sheet-bg', { position: { x: 5, y: 5 } }); };
  await p.goto(url); await p.waitForTimeout(300); await p.evaluate(seed, [KEY, true]);

  // Mehr und Dienste-Seite
  await laden('#mehr');
  const ids = await p.$$eval('#view #mkFavorite a, #view .mk-directory a', l => l.map(x => x.getAttribute('href')));
  ok(ids.includes('#mehr/kochen') && !ids.includes('#mehr/unterwegs'), 'Mehr: „Unterwegs“ steht nicht mehr im Menü (v0.44.0)');
  await laden('#mehr/verbindungen');
  const seite = await p.textContent('#view');
  ok(['WhatsApp und Teilen', 'PayPal.Me', 'Abbuchungen in den Kalender', 'Was nicht geht'].every(x => seite.includes(x)) && !['Google Maps', 'Tankpreise', 'Fokus-Musik', 'Wechselkurse'].some(x => seite.includes(x)), 'Dienste: Teilen, Geld anfordern, Kalender und die Grenzen, keine Wege zu Seiten außerhalb des Menüs'); await breit('Dienste');

  // Teilen: Einkaufsliste
  await p.evaluate(k => localStorage.setItem(k + '.kochen', JSON.stringify({ liste: [{ id: 'a', t: 'Milch & Brot', ok: false }, { id: 'b', t: 'Eier', ok: true }] })), KEY);
  await laden('#mehr/kochen'); await p.click('[data-act=ekTeilen]');
  let wa = await p.getAttribute('#tlWa', 'href');
  ok(wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa.split('text=')[1]) === '🛒 Einkaufsliste\n• Milch & Brot', 'WhatsApp-Link: nur offene Einträge, richtig verschlüsselt');
  await p.fill('#tlForm textarea', 'Nur Äpfel?'); wa = await p.getAttribute('#tlWa', 'href');
  ok(wa.endsWith(encodeURIComponent('Nur Äpfel?')) && /^mailto:\?subject=.+&body=Nur%20%C3%84pfel%3F$/.test(await p.getAttribute('#tlMail', 'href')), 'Geänderter Text geht an WhatsApp und E-Mail');
  await p.click('[data-tl=copy]'); await p.click('[data-tl=share]'); const [ko, te] = await p.evaluate(() => [__kopie, __teilen]);
  ok(ko === 'Nur Äpfel?' && te.length === 1 && te[0].text === 'Nur Äpfel?', 'Kopieren und Teilen-Menü bekommen denselben Text'); await breit('Teilen');
  await p.fill('#tlForm textarea', '  '); const vorher = ctx.pages().length; await p.click('#tlWa'); await p.waitForTimeout(200);
  ok(ctx.pages().length === vorher && /Text/.test(await toast()), 'Leere Nachricht öffnet WhatsApp nicht');
  await zu();

  // Rechnung teilen
  await laden('#umsaetze'); await p.click('[data-act=txEdit][data-arg=t1]'); await p.click('[data-teil]');
  ok(await p.inputValue('#afForm [name=b]') === '37,5' && /18,75/.test(await p.textContent('#afTeil')), 'Umsatz teilen: Betrag übernommen, Hälfte ausgerechnet');
  await p.selectOption('#afForm [name=n]', '3'); ok(/12,50/.test(await p.textContent('#afTeil')), 'Durch 3: 12,50 € pro Person');
  await p.fill('#afForm [name=p]', 'mein name!'); await p.click('#afForm .acts .btn:not(.sec)'); ok(await p.isVisible('#afForm') && /Buchstaben/.test(await toast()), 'Falscher PayPal-Name wird abgelehnt');
  await p.fill('#afForm [name=p]', 'https://paypal.me/BeispielName'); await breit('Geld anfordern'); await p.click('#afForm .acts .btn:not(.sec)');
  let txt = await p.inputValue('#tlForm textarea');
  ok(/37,50\s€ für „Pizzeria Beispiel“ \(\d\d\.\d\d\.\) durch 3\. Das macht 12,50\s€ pro Person/.test(txt) && txt.includes('https://paypal.me/BeispielName/12.50EUR'), 'Nachricht: Betrag, Anteil und PayPal.Me-Link');
  ok((await D()).paypal === 'BeispielName', 'PayPal-Name gemerkt'); await zu();
  ok(!(await p.evaluate(k => localStorage.getItem(k), KEY)).includes('BeispielName'), 'PayPal-Name liegt nicht in den synchronisierten Daten');
  await laden('#mehr/verbindungen'); await p.click('#dvMehr > summary'); await p.click('[data-act=dzGeld]'); await p.fill('#afForm [name=b]', '20'); await p.selectOption('#afForm [name=n]', '1'); await p.click('#afForm .acts .btn:not(.sec)');
  txt = await p.inputValue('#tlForm textarea'); ok(/noch 20,00\s€ von dir/.test(txt) && txt.includes('/BeispielName/20EUR'), 'Eine Person zahlt alles: ganzer Betrag'); await zu();

  // Unterwegs: Route und Orte
  await laden('#mehr/unterwegs'); await breit('Unterwegs');
  await p.click('#uwGo'); ok(/Ziel/.test(await toast()), 'Ohne Ziel: Hinweis statt leerer Karte');
  await p.fill('#uwZiel', 'Musterstraße 1, Berlin'); await p.check('#uwForm [value=fuss]');
  const gm = new URL(await p.getAttribute('#uwGo', 'href'));
  ok(gm.origin + gm.pathname === 'https://www.google.com/maps/dir/' && gm.searchParams.get('api') === '1' && gm.searchParams.get('destination') === 'Musterstraße 1, Berlin' && gm.searchParams.get('travelmode') === 'walking', 'Google Maps: offizieller Link mit Ziel und „Zu Fuß“');
  await p.click('[data-act=uwKarte]'); const am = new URL(await p.getAttribute('#uwGo', 'href'));
  ok(am.origin + am.pathname === 'https://maps.apple.com/directions' && am.searchParams.get('mode') === 'walking' && am.searchParams.get('destination') === 'Musterstraße 1, Berlin', 'Umgestellt auf Apple Karten');
  await p.click('[data-act=uwKarte]');
  await p.click('[data-act=uwOrte]'); await p.fill('#owForm [name=n]', 'Zuhause'); await p.fill('#owForm [name=a]', 'Beispielweg 5, Bernau'); await p.click('#owForm .btn'); await zu();
  ok((await p.getAttribute('.uw-orte a', 'href')).includes(encodeURIComponent('Beispielweg 5, Bernau')), 'Lieblingsort: ein Tipp startet die Route');
  // Parkplatz
  await p.click('[data-act=uwParken]'); await p.waitForTimeout(400);
  ok((await D()).park.lat === 52.517037 && /Geparkt gerade eben/.test(await p.textContent('#uwPark')) && /destination=52\.517037%2C13\.38886&travelmode=walking/.test(await p.getAttribute('#uwPark a.btn', 'href')), 'Parkplatz gemerkt, „Zum Auto“ zu Fuß');
  await p.fill('#uwNotiz', 'Ebene 2'); await p.press('#uwNotiz', 'Tab'); ok((await D()).park.notiz === 'Ebene 2', 'Notiz gemerkt');
  ok(fremd.length === 0 && tank.length === 0, 'Bis hier hat kein Dienst eine Anfrage bekommen' + (fremd.length ? ': ' + fremd.join(' ') : ''));
  await laden('#mehr/daten'); ok(/Auto geparkt/.test(await p.textContent('#ausMenue a[href="#mehr/unterwegs"]')), 'Daten, „Nicht mehr im Menü“ zeigt den Parkplatz');
  await laden('#mehr/unterwegs'); await p.click('[data-act=uwParkWeg]'); ok(!(await D()).park, 'Parkplatz gelöscht'); await p.click('#toast .undo'); ok((await D()).park.notiz === 'Ebene 2', 'Rückgängig holt ihn zurück');

  // Tankpreise
  await p.click('[data-act=uwTankEin]'); await p.fill('#tkForm [name=k]', 'falsch'); await p.click('#tkForm .acts .btn:not(.sec)'); ok(!(await D()).tank, 'Falscher Schlüssel wird abgelehnt');
  await p.fill('#tkForm [name=k]', ' ' + SCHL + ' '); await p.selectOption('#tkForm [name=a]', 'diesel'); await p.click('#tkForm .acts .btn:not(.sec)'); await p.waitForTimeout(300);
  ok((await D()).tank.key === SCHL && await p.evaluate(k => CPP.create({ prefix: k }).erlaubt('unterwegs'), KEY), 'Schlüssel und Zustimmung gespeichert, nur auf dem Gerät');
  await laden('#mehr/verbindungen'); ok(await p.$('#dvMehr a[href="#mehr/unterwegs"]'), 'Verbindungen: eingerichtete Tankpreise bleiben dort abschaltbar'); await laden('#mehr/unterwegs');
  ok(tank.length === 0 && !(await p.evaluate(k => localStorage.getItem(k), KEY)).includes(SCHL), 'Noch keine Abfrage, Schlüssel nicht in den synchronisierten Daten');
  await p.click('[data-act=uwTank]'); await p.waitForTimeout(500);
  const q = tank[0], tk = await p.textContent('#uwTank');
  ok(tank.length === 1 && q.get('lat') === '52.52' && q.get('lng') === '13.39' && q.get('type') === 'diesel' && q.get('rad') === '5' && q.get('apikey') === SCHL, 'Eine Abfrage, Standort auf ca. 1 km gerundet');
  ok((await p.locator('.uw-tank .li').count()) === 2 && /Günstig & Co/.test(await p.textContent('.uw-tank .li')) && /1,699 €/.test(tk) && !/1,599/.test(tk), 'Günstigste offene Tankstelle zuerst, geschlossene fehlt');
  ok(/40 Liter kosten 4,00\s€ weniger/.test(tk) && /Tankerkönig/.test(tk) && /CC BY 4\.0/.test(tk), 'Ersparnis und Quellenangabe'); await breit('Tankpreise');
  await p.click('[data-act=uwTank]'); await p.waitForTimeout(200); ok(tank.length === 1, 'Höchstens eine Abfrage pro Minute');
  tankAntwort = { ok: false, message: 'Key existiert nicht oder ist deaktiviert' }; await laden('#mehr/unterwegs'); await p.click('[data-act=uwTank]'); await p.waitForTimeout(400);
  ok(/kennt den Schlüssel nicht/.test(await p.textContent('#uwTank')), 'Falscher Schlüssel: klare Meldung');
  await p.evaluate(k => CPP.create({ prefix: k }).setzeEinwilligung('unterwegs', false), KEY); await laden('#mehr/unterwegs'); const n0 = tank.length; await p.click('[data-act=uwTank]'); await p.waitForTimeout(400);
  ok(tank.length === n0 && /Zustimmung/.test(await p.textContent('#uwTank')), 'Ohne Zustimmung im Profil: keine Abfrage');
  await laden('#mehr/daten'); ok(/Tankpreise/.test(await p.textContent('.ds')), 'Datenschutz-Karte nennt Tankpreise');
  await laden('#mehr/unterwegs'); await p.click('#uwTank [data-act=uwTankEin]'); await p.click('[data-tk=aus]'); ok(!(await D()).tank && (await D()).park, 'Ausschalten löscht nur den Schlüssel');

  // Wechselkurse (Frankfurter, nachgebildet)
  await laden('#mehr/unterwegs'); ok(!kurs.length && /Erlauben und Kurs holen/.test(await p.textContent('#uwKurs')), 'Kurse: ohne Zustimmung keine Abfrage, Knopf sagt es');
  await p.click('[data-act=uwKurs]'); await p.waitForTimeout(400);
  ok(kurs.length === 1 && kurs[0].get('base') === 'EUR' && kurs[0].get('quotes') === 'USD' && [...kurs[0].keys()].length === 2, 'Eine Abfrage, nur die Währung');
  ok(/100,00\s\$ = 80,00\s€/.test(await p.textContent('#kuErg')) && /100,00\s€ = 125,00\s\$/.test(await p.textContent('#kuErg')), 'Umrechnung in beide Richtungen');
  await p.fill('#kuB', '50'); ok(/50,00\s\$ = 40,00\s€/.test(await p.textContent('#kuErg')), 'Betrag ändern rechnet sofort, ohne neue Abfrage'); ok(kurs.length === 1, 'Kein zweiter Abruf');
  await p.selectOption('#kuW', 'CHF'); await p.waitForTimeout(400); ok(kurs.length === 2 && kurs[1].get('quotes') === 'CHF' && (await D()).kurs === 'CHF', 'Andere Währung: ein Abruf, Wahl gemerkt');
  await breit('Wechselkurse');
  // Abbuchungen als Kalender-Datei
  await laden('#mehr/recurring'); await p.click('[data-act=dzIcs]');
  const ics = await p.evaluate(async () => (await fetch(document.querySelector('#icsA').href)).text());
  ok(/^BEGIN:VCALENDAR\r\n/.test(ics) && /RRULE:FREQ=MONTHLY;INTERVAL=1/.test(ics) && /SUMMARY:💳 Spotify: 12\\,99\s€ wird abgebucht/.test(ics) && /TRIGGER:-PT12H/.test(ics) && ics.trim().endsWith('END:VCALENDAR'), 'Kalender-Datei: monatlich, Betrag, Erinnerung am Vortag');
  ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75), 'Kalender-Datei: höchstens 75 Byte je Zeile'); await zu();
  ok(fremd.length === 0, 'Kalender-Datei braucht keinen Dienst');
  // Fokus-Musik
  await laden('#mehr/fokus'); await p.click('[data-act=dzMusik]');
  for (const boese of ['https://boese.example/open.spotify.com', 'javascript:alert(1)', 'https://open.spotify.com.boese.example/x', 'http://open.spotify.com/playlist/x']) { await p.fill('#muForm [name=u]', boese); await p.click('#muForm .acts .btn:not(.sec)'); }
  ok(!(await D()).musik, 'Fremde und unsichere Links werden abgelehnt');
  await p.fill('#muForm [name=u]', 'Hör mal: https://open.spotify.com/playlist/beispiel123?si=x'); await p.click('#muForm .acts .btn:not(.sec)'); await p.waitForTimeout(200);
  ok(await p.getAttribute('.fk-musik a', 'href') === 'https://open.spotify.com/playlist/beispiel123?si=x' && /Spotify/.test(await p.textContent('.fk-musik')), 'Spotify-Playlist auf der Fokus-Seite'); await breit('Fokus');
  await p.evaluate(k => { const d = JSON.parse(localStorage.getItem(k + '.dienste')); d.musik = { url: 'javascript:alert(1)', name: 'x' }; localStorage.setItem(k + '.dienste', JSON.stringify(d)); }, KEY); await laden('#mehr/fokus');
  ok(!(await p.$('.fk-musik a')), 'Veränderter Speicher erzeugt keinen gefährlichen Link');

  // Abo-Seite des Anbieters
  await laden('#mehr/recurring'); await p.click('[data-act=entEdit]').catch(() => {}); if (!(await p.$('[data-kuend]'))) await p.locator('#view .li', { hasText: 'Spotify' }).first().click();
  await p.click('[data-kuend]'); ok(await p.getAttribute('#sheetBody .note.warn a', 'href') === 'https://www.spotify.com/account', 'Kündigen: Link führt auf die offizielle Abo-Seite'); await zu();

  // Befehle ohne Server
  await p.evaluate(([k, s]) => { const x = JSON.parse(localStorage.getItem(k)); x.sync = { token: 'Beispiel-Passwort-123' }; localStorage.setItem(k, JSON.stringify(x)); CPP.create({ prefix: k }).setzeEinwilligung('ki', true); }, [KEY]);
  await ctx.route(/\/functions\/v1\/ki-chat$/, r => { const d = JSON.parse(r.request().postData() || '{}'); if (!d.check) fremd.push('ki-chat'); return r.fulfill({ json: { ok: true, ready: true, usedUsd: 0, limitUsd: 1.1, reply: 'x', actions: [] } }); });
  fremd.length = 0;
  let uwZ0 = '';
  const frag = async t => { await laden('#ki'); await p.waitForTimeout(500); await p.fill('#kcQ', t); await p.click('.kc-send'); await p.waitForTimeout(500); };
  await frag('Route nach Potsdam Hauptbahnhof'); ok(p.url().endsWith('#mehr/unterwegs') && await p.inputValue('#uwZiel') === 'Potsdam Hauptbahnhof', '„Route nach …“ trägt das Ziel ein');
  await frag('Bring mich nach Zuhause'); ok(await p.inputValue('#uwZiel') === 'Beispielweg 5, Bernau', 'Lieblingsort per Name');
  uwZ0 = await p.inputValue('#uwZiel'); await frag('Bring mich zu dem, wo ich fürs Sparen eintrage'); ok(!p.url().endsWith('#mehr/unterwegs') && fremd.includes('ki-chat'), 'Seitenfrage mit „bring mich zu dem, wo …“ geht an die KI, nicht an die Karte'); fremd.length = 0;
  await frag('Wo steht mein Auto?'); ok(p.url().endsWith('#mehr/unterwegs') && await p.isVisible('#uwPark a.btn'), '„Wo steht mein Auto?“ öffnet Unterwegs');
  await frag('Schick die Einkaufsliste per WhatsApp'); ok(/Milch/.test(await p.inputValue('#tlForm textarea')), '„Schick die Einkaufsliste …“ öffnet das Teilen-Fenster'); await zu();
  await frag('Öffne Umsätze'); ok(p.url().endsWith('#umsaetze'), 'Seitenbefehle gehen weiter wie bisher');
  ok(!fremd.includes('ki-chat'), 'Kein KI-Aufruf für diese Befehle (0 €)');
  await laden('#ki'); await p.waitForTimeout(400); const kt = p.locator('[data-act=dzKi]').last(); ok(await kt.count() === 1, 'KI-Antwort hat „Teilen“'); await kt.click(); ok(!/\*\*/.test(await p.inputValue('#tlForm textarea')), 'Geteilte Antwort ohne Sternchen'); await zu(); await breit('KI');
  ok(errs.length === 0, 'keine JS-Fehler' + (errs.length ? ': ' + errs.join('; ') : ''));
  await b.close(); console.log(fails ? `\n${fails} FEHLER` : '\nAlles gut.'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
