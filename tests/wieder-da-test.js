// Dev-Patch 99i: „Wieder da“ ohne schlechtes Gewissen, Countdown zum nächsten Termin, Fixkosten „noch offen“.
// node tests/wieder-da-test.js http://localhost:8000/dev/ centpilot.dev.v1  (nur Beispieldaten, alles Externe blockiert)
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const pad = n => String(n).padStart(2, '0');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
  await ctx.route('**/*', r => /^https?:\/\/(localhost|127\.0\.0\.1|mrtdog1919\.github\.io)/.test(r.request().url()) ? r.continue() : r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  const setup = async (tageWeg, inMin) => p.evaluate(([k, tageWeg, inMin]) => {
    const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
    localStorage.clear(); localStorage.setItem(k, JSON.stringify(s));
    const heute = MP.compute(s).now;
    if (tageWeg !== null) localStorage.setItem(k + '.zuletzt', MP.addDays(heute, -tageWeg));
    const st = LP.empty();
    if (inMin !== null) { const d = new Date(Date.now() + inMin * 60000), hm = x => String(x).padStart(2, '0'); LP.addEvent(st, { title: 'Testtermin Uhr', date: heute, start: hm(d.getHours()) + ':' + hm(d.getMinutes()), end: hm(d.getHours()) + ':' + hm(Math.min(59, d.getMinutes() + 1)) }); }
    localStorage.setItem('lifeos.v1', LP.serialize(st));
  }, [KEY, tageWeg, inMin]);
  // 10 Tage weg → freundliche Karte
  const h = new Date().getHours(), spaet = h >= 22; // kurz vor Mitternacht würde der Termin auf morgen fallen
  await setup(10, spaet ? null : 40); await p.reload(); await p.waitForTimeout(800);
  ok(await p.isVisible('.card.wieder'), 'Nach 10 Tagen: „Schön, dass du wieder da bist“');
  const t = await p.innerText('.card.wieder');
  ok(/10 Tage Pause sind völlig okay/.test(t) && /nichts nachholen/.test(t), 'Ohne Vorwurf, „nichts nachholen“');
  ok(!/vergessen|verpasst|leider/i.test(t), 'Keine Schuld-Wörter');
  await p.click('[data-act=wiederOk]'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('.card.wieder')), '„Passt, weiter“ blendet die Karte aus');
  await p.reload(); await p.waitForTimeout(600);
  ok(!(await p.isVisible('.card.wieder')), 'Beim nächsten Öffnen nicht mehr da');
  ok(!(await p.evaluate(k => localStorage.getItem(k), KEY)).includes('zuletzt'), '„Zuletzt geöffnet“ nur auf diesem Gerät, nicht in den Finanzdaten');
  // Countdown
  if (!spaet) {
    const u = await p.locator('#dayCompass .cp-next-plan').innerText();
    ok(/Testtermin Uhr/.test(u) && /In (39|40) Min/.test(u), 'Tageskompass: nächster Termin mit 40-Minuten-Countdown (' + u + ')');
    ok(!(await p.$('[data-hb=tag] .tg-uhr')), 'Kein doppelter Countdown in Mein Tag');
  } else console.log('(Countdown nach 22 Uhr übersprungen)');
  // 2 Tage weg → keine Karte
  await setup(2, null); await p.reload(); await p.waitForTimeout(600);
  ok(!(await p.$('.card.wieder')), 'Nach 2 Tagen keine Karte');
  ok(!(await p.$('[data-hb=tag] .tg-uhr')) && !(await p.$('#dayCompass .cp-next-plan')), 'Ohne Termin kein Countdown');
  // Fixkosten-Kachel (unter „Mehr anzeigen“)
  await p.click('#todayMore > summary'); await p.waitForTimeout(200);
  const f = await p.innerText('[data-hb=fixed]');
  ok(/Noch offen im Monat|Monat erledigt/.test(f), 'Fixkosten zeigen, was diesen Monat noch abgeht: ' + f.replace(/\s+/g, ' '));
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Wieder-da ok');
})();
