// Alltag (Dev-Patch 99d): node tests/alltag-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: „Mein Tag“ oben auf Heute (liest Planen), Wetter (Open-Meteo, nachgebildet) inkl. Fehlerfall ohne Endlos-Abrufe,
// Verbindungen (Ort suchen/wählen, gerundete Koordinaten nur auf dem Gerät), VBB nur wenn eingeschaltet, Lab entfernt.
// Externe Dienste werden nachgebildet, sonst gehen keine Anfragen nach außen. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const heute = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const WETTER = () => { const t0 = new Date(); t0.setMinutes(0, 0, 0); const time = [], temp = [], pp = [], wc = [];
  for (let i = 0; i < 48; i++) { const t = new Date(+t0 + i * 36e5); time.push(t.toISOString().slice(0, 13) + ':00'); temp.push(4); pp.push(i === 3 ? 80 : 10); wc.push(3); }
  return { current: { temperature_2m: 4.4, weather_code: 3, precipitation: 0 }, hourly: { time, temperature_2m: temp, precipitation_probability: pp, weather_code: wc },
    daily: { weather_code: [3, 61], temperature_2m_max: [6, 7], temperature_2m_min: [1, 2], precipitation_probability_max: [80, 60] } }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const zahl = { wetter: 0, geo: 0, vbb: 0 }, fremd = []; let wetterKaputt = false;
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (u.startsWith('https://api.open-meteo.com/')) { zahl.wetter++; return wetterKaputt ? r.fulfill({ status: 429, body: '{}' }) : r.fulfill({ json: WETTER() }); }
    if (u.startsWith('https://geocoding-api.open-meteo.com/')) { zahl.geo++; return r.fulfill({ json: { results: [{ name: 'Bernau bei Berlin', admin1: 'Brandenburg', country: 'Deutschland', latitude: 52.67982, longitude: 13.58708 }] } }); }
    if (u.includes('v6.vbb.transport.rest/locations')) return r.fulfill({ json: [{ type: 'stop', id: '900350160', name: 'S Bernau' }] });
    if (u.includes('v6.vbb.transport.rest/stops/')) { zahl.vbb++; return r.fulfill({ json: { departures: [{ when: new Date(Date.now() + 6e5).toISOString(), delay: 120, direction: 'S Blankenburg', line: { name: 'S2' } }] } }); }
    fremd.push(u); r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|429/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(([k, d]) => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
    localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
    const st = LP.empty(); LP.addEvent(st, { title: 'Zahnarzt Testtermin', date: d, start: '23:58', end: '23:59' }); LP.addTask(st, { title: 'Testaufgabe Alltag', due: d, prio: 1 });
    localStorage.setItem('lifeos.v1', LP.serialize(st));
  }, [KEY, heute()]);
  await p.reload(); await p.waitForTimeout(700);
  // Mein Tag
  const erste = await p.evaluate(() => document.querySelector('#view .hb')?.dataset.hb);
  const reihe = await p.evaluate(() => [...document.querySelectorAll('#view .hb')].map(n => n.dataset.hb));
  ok(erste === 'budget' && reihe.indexOf('tag') === 1, 'Heute: Geldzahl steht ganz oben, „Mein Tag“ direkt danach (' + reihe.slice(0, 3).join() + ')');
  const tag = await p.locator('[data-hb=tag]').innerText(), compass = await p.locator('#dayCompass').innerText();
  ok((tag+' '+compass).includes('Zahnarzt Testtermin') && (tag+' '+compass).includes('Testaufgabe Alltag'), 'Heute zeigt Termin und Aufgabe aus Planen, im Kompass oder Tagesplan');
  ok(!(tag.includes('Testaufgabe Alltag') && compass.includes('Testaufgabe Alltag')), 'Aufgabe nicht doppelt sichtbar');
  ok((await p.locator('[data-hb=tag]').textContent()).includes('Testaufgabe Alltag'), 'Aufgabe bleibt in der vollständigen Tagesplanung zugänglich');
  ok(!/frei verfügbar/.test(await p.locator('h1').first().innerText()), 'Überschrift ist der Tag, nicht nur das Geld');
  ok(await p.locator('[data-hb=budget]').count() === 1, 'Tagesbudget bleibt auf Heute');
  ok(await p.locator('[data-hb=vbb]').count() === 0, 'Abfahrten (VBB) standardmäßig aus');
  ok(/Ort wählen/.test(await p.locator('[data-hb=tag] .tg-wetter').innerText()), 'Wetter ohne Ort: Hinweis „Ort wählen“');
  // Verbindungen: Ort suchen und wählen
  await p.goto(url + '#mehr/verbindungen'); await p.waitForTimeout(400);
  await p.click('[data-act=dvSuch][data-arg=wetter]'); await p.fill('.dv-such input', 'Bernau'); await p.click('.dv-such button.btn:not(.sec)'); await p.waitForTimeout(400);
  await p.click('[data-act=dvWahl] >> nth=0'); await p.waitForTimeout(300);
  const d = await p.evaluate(k => JSON.parse(localStorage.getItem(k + '.dienste') || '{}'), KEY);
  ok(d.wetter && d.wetter.lat === 52.68 && d.wetter.lon === 13.59, 'Ort gespeichert, Koordinaten auf 2 Stellen gerundet');
  ok(!(await p.evaluate(k => localStorage.getItem(k), KEY)).includes('Bernau'), 'Ort liegt nicht in den Finanzdaten (wird nicht synchronisiert)');
  await p.goto(url + '#heute'); await p.waitForTimeout(800);
  const w = await p.locator('[data-hb=tag] .tg-wetter').innerText();
  ok(/4°/.test(w), 'Wetter in „Mein Tag“ zeigt Temperatur (Dev-Patch 99h: eine Zeile statt eigener Kachel)');
  ok(/Regen ab \d\d Uhr/.test(w), 'Regen-Hinweis für die nächsten Stunden');
  await p.waitForTimeout(1500);
  ok(zahl.wetter === 1, `Wetter nur einmal abgerufen (${zahl.wetter})`);
  // Fehlerfall: keine Endlos-Abrufe
  wetterKaputt = true; zahl.wetter = 0;
  await p.evaluate(k => { localStorage.removeItem(k + '.dienste.wcache'); }, KEY); await p.reload(); await p.waitForTimeout(2500);
  ok(zahl.wetter === 1 && /nicht erreichbar/.test(await p.locator('[data-hb=tag] .tg-wetter').innerText()), `Fehler: „nicht erreichbar“, kein erneuter Abruf in Schleife (${zahl.wetter})`);
  // VBB einschalten
  await p.goto(url + '#mehr/verbindungen'); await p.waitForTimeout(400);
  await p.click('[data-act=dvSuch][data-arg=vbb]'); await p.fill('.dv-such input', 'Bernau'); await p.click('.dv-such button.btn:not(.sec)'); await p.waitForTimeout(400);
  await p.click('[data-act=dvWahl] >> nth=0'); await p.goto(url + '#heute'); await p.waitForTimeout(800);
  const v = await p.locator('[data-hb=vbb]').innerText().catch(() => '');
  ok(/S2/.test(v) && /\+2 Min/.test(v), 'VBB eingeschaltet: Abfahrten mit Verspätung');
  // Lab entfernt, Verbindungen in Mehr
  await p.goto(url + '#mehr'); await p.waitForTimeout(400);
  const kacheln = await p.evaluate(() => [...document.querySelectorAll('.mk-txt b, .mk-auch a')].map(x => x.textContent));
  ok(!kacheln.includes('Lab') && kacheln.includes('Verbindungen'), 'Mehr: Lab entfernt, Verbindungen da (ein Name für Kachel und Seite)');
  const services = p.locator('#mkFavorite a[href="#mehr/verbindungen"], .mk-auch a[href="#mehr/verbindungen"]');
  ok(await services.count() === 1 && await services.isVisible() && (await services.getAttribute('aria-label')).split(':')[0] === 'Verbindungen', 'Verbindungen genau einmal sichtbar, eindeutig benannt');
  ok(await p.locator('#mkFavorite a[href="#mehr/lab"], .mk-auch a[href="#mehr/lab"]').count() === 0, 'Kein Lab-Link in Mehr');
  await services.click(); await p.waitForURL('**/#mehr/verbindungen');
  ok((await p.locator('#view h1').innerText()) === 'Verbindungen', 'Menüeintrag öffnet tatsächlich die gleichnamige Seite');
  await p.goto(url + '#mehr/lab'); await p.waitForTimeout(400);
  ok(p.url().endsWith('#mehr'), 'Alter Link #mehr/lab führt zu Mehr');
  ok(fremd.length === 0, 'Keine sonstigen Aufrufe nach außen' + (fremd.length ? ': ' + fremd.join(', ') : ''));
  ok(errs.length === 0, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'Alltag ok');
  process.exit(fails ? 1 : 0);
})();
