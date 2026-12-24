// Wochenblick (Dev-Patch 99f): node tests/wochenblick-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Kachel auf Heute (7 Tage, Termine/Aufgaben aus Planen, Wetter je Tag), Seite #woche mit Tagen, Fixkosten und Rückblick,
// KI-Knopf öffnet nur die KI (nichts wird automatisch gesendet), Wetter 7 Tage in einem Abruf, keine fremden Aufrufe. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const WETTER = () => { const t0 = new Date(); t0.setMinutes(0, 0, 0); const time = [], temp = [], pp = [], wc = [];
  for (let i = 0; i < 48; i++) { const t = new Date(+t0 + i * 36e5); time.push(t.toISOString().slice(0, 13) + ':00'); temp.push(5); pp.push(10); wc.push(3); }
  return { current: { temperature_2m: 5, weather_code: 3, precipitation: 0 }, hourly: { time, temperature_2m: temp, precipitation_probability: pp, weather_code: wc },
    daily: { time: [0, 1, 2, 3, 4, 5, 6].map(tag), weather_code: [3, 61, 0, 0, 3, 71, 0], temperature_2m_max: [6, 7, 8, 9, 10, 11, 12], temperature_2m_min: [1, 2, 3, 4, 5, 6, 7], precipitation_probability_max: [10, 70, 0, 0, 20, 40, 0] } }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const fremd = [], wetterUrls = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (u.startsWith('https://api.open-meteo.com/')) { wetterUrls.push(u); return r.fulfill({ json: WETTER() }); }
    fremd.push(u); r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('Dialog: ' + d.message()); d.dismiss(); });
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(([k, t]) => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
    localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
    localStorage.setItem(k + '.dienste', JSON.stringify({ wetter: { name: 'Beispielstadt', lat: 52.5, lon: 13.4 } }));
    const st = LP.empty();
    LP.addEvent(st, { title: 'Testtermin Übermorgen', date: t[2], start: '10:00', end: '11:00' });
    LP.addTask(st, { title: 'Testaufgabe Morgen', due: t[1], prio: 1 });
    const a = LP.addTask(st, { title: 'Erledigte Testaufgabe', due: t[0], prio: 2 }); LP.completeTask(st, a.id, t[0]);
    localStorage.setItem('lifeos.v1', LP.serialize(st));
  }, [KEY, [tag(0), tag(1), tag(2)]]);
  await p.reload(); await p.waitForTimeout(1200);
  await p.evaluate(() => { const d = document.querySelector('#todayMore'); if (d) d.open = true; }); await p.waitForTimeout(200);
  const ids = await p.evaluate(() => [...document.querySelectorAll('#view .hb')].map(x => x.dataset.hb));
  ok(ids.includes('woche'), 'Heute: Kachel „Wochenblick“ unter „Mehr anzeigen“ (' + ids.join(',') + ')');
  ok(await p.locator('[data-hb=woche] .wo-z').count() === 7, 'Kachel zeigt 7 Tage');
  ok(await p.locator('[data-hb=woche] .wo-z.heute').count() === 1, 'Heute ist markiert');
  const k = await p.locator('[data-hb=woche]').innerText();
  ok(/1 Termine · 1 Aufgaben|1 Termin.*1 Aufgabe/.test(k), 'Zählt Termin und Aufgabe aus Planen: ' + k.split('\n')[1]);
  ok((await p.locator('[data-hb=woche] .wo-z >> nth=5').innerText()).includes('11°'), 'Wetter je Tag (Tag 6: 11°)');
  ok(wetterUrls.length === 1 && wetterUrls[0].includes('forecast_days=7'), `Wetter: ein Abruf mit 7 Tagen (${wetterUrls.length})`);
  // Seite
  await p.click('[data-hb=woche] a.wo-kachel'); await p.waitForTimeout(500);
  ok(/#woche/.test(p.url()) && await p.locator('h1:has-text("Wochenblick")').count() === 1, 'Seite „Wochenblick“ geöffnet');
  ok(await p.locator('.wo-tag').count() === 7, '7 Tage aufgelistet');
  const seite = await p.locator('#view').innerText();
  ok(seite.includes('Testtermin Übermorgen') && seite.includes('10:00') && seite.includes('Testaufgabe Morgen'), 'Termine und Aufgaben je Tag');
  ok(/Morgen/.test(await p.locator('.wo-tag >> nth=1').locator('h2').innerText()), 'Zweiter Tag heißt „Morgen“');
  ok(await p.locator('.wo-rueck').count() === 1 && /erledigt/.test(await p.locator('.wo-rueck').innerText()), 'Rückblick der letzten 7 Tage');
  ok(/\b1\b/.test(await p.locator('.wo-k >> nth=1').innerText()), 'Rückblick zählt erledigte Aufgabe');
  ok(await p.locator('.tabs a.on[data-v=heute]').count() === 1 && !(await p.isHidden('#backBtn')), 'Leiste zeigt Heute, Zurück-Taste da');
  const ki = await p.getAttribute('.wo-ki a', 'href');
  ok(/^#ki\?frage=/.test(ki), 'KI-Knopf führt in die KI mit vorbereiteter Frage');
  ok(!(await p.evaluate(k => localStorage.getItem(k), KEY)).includes('Testtermin'), 'Nichts aus Planen in den Finanzdaten');
  await p.click('#backBtn'); await p.waitForTimeout(400);
  ok(/#heute|\/dev\/$|\/$/.test(p.url()), 'Zurück führt zu Heute');
  // ohne Wetter-Ort: kein Abruf, Tipp sichtbar
  await p.evaluate(k => { localStorage.removeItem(k + '.dienste'); localStorage.removeItem(k + '.dienste.wcache'); }, KEY);
  await p.goto(url + '#woche'); await p.reload(); await p.waitForTimeout(600);
  ok(/Verbindungen einen Ort/.test(await p.locator('#view').innerText()) && wetterUrls.length === 1, 'Ohne Ort: Tipp, kein Wetterabruf');
  ok(!fremd.length, 'Keine fremden Aufrufe ' + fremd.join(' '));
  ok(!errs.length, 'Keine JS-Fehler ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `Wochenblick: ${fails} Fehler` : 'Wochenblick ok');
  process.exit(fails ? 1 : 0);
})();
