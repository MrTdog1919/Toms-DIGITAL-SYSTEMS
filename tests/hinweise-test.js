// Proaktive Hinweise (Pilot meldet sich von selbst). Nur fiktive Beispieldaten.
//   node tests/hinweise-test.js                                   → Rechenkern (ohne Browser)
//   node tests/hinweise-test.js http://localhost:8000/dev/ [Key]  → zusätzlich im Browser (Playwright)
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };

// Solange die Hinweise ein Dev-Patch sind, stecken sie nur in dev/core.js; nach der Freigabe im Hauptordner.
const coreFile = ['core.js', 'dev/core.js'].map(f => path.join(root, f)).find(f => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('function insights('));
if (!coreFile) { console.log('FEHLER Hinweise nicht gefunden (weder core.js noch dev/core.js)'); process.exit(1); }
const MP = require(coreFile);
console.log('Rechenkern: ' + path.relative(root, coreFile));

// Ruhiger Fall: Gehalt 2.400, Miete 750, wenig Alltag → keine Hinweise
function base(testDate) {
  const s = MP.emptyState();
  s.settings = { startBalance: 1000, startDate: '2026-09-01', buffer: 150, testDate };
  s.recurring = [{ id: 'r1', name: 'Miete', type: 'Fixkosten', cat: 'Wohnen', amount: 750, interval: 1, first: '2026-01-01', cancelled: '' }];
  s.incomes = [{ id: 'i1', name: 'Gehalt', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-01-01', end: '' }];
  let n = 0; s._tx = (date, payee, purpose, amount, ownCat) => s.tx.push({ id: 't' + (n++), date, payee, purpose, amount, ownCat: ownCat || '', ownRef: '', note: '' });
  for (const m of ['09', '10', '11', '12']) { s._tx(`2026-${m}-01`, 'Arbeitgeber Muster GmbH', 'GEHALT', 2400); s._tx(`2026-${m}-01`, 'Hausverwaltung Beispiel', 'MIETE', -750); }
  for (const m of ['09', '10', '11']) for (const d of ['03', '10', '17', '24']) s._tx(`2026-${m}-${d}`, 'REWE Markt', 'Kartenzahlung', -40, 'Lebensmittel');
  s._tx('2026-12-03', 'REWE Markt', 'Kartenzahlung', -40, 'Lebensmittel');
  return s;
}
const run = (s, seen) => { const c = MP.compute(s); return MP.insights(s, c, seen); };
const ids = hs => hs.map(h => h.id.split(':')[0]);

let s = base('2026-12-10'); let hs = run(s);
ok(Array.isArray(hs) && hs.length === 0, 'Ruhiger Monat: keine Hinweise (' + hs.map(h => h.t).join(' | ') + ')');

// 1) Budget-Tempo: viel Alltag in 10 Tagen
s = base('2026-12-10'); s.settings.startBalance = -4000; for (const d of ['04', '06', '08', '09']) s._tx(`2026-12-${d}`, 'Shop ' + d, 'Kartenzahlung', -200, 'Shopping');
hs = run(s);
const tempo = hs.find(h => h.id.startsWith('tempo:'));
ok(tempo && tempo.art === 'Prognose' && /fehlen ca\. [\d.]+ €/.test(tempo.t), 'Budget-Tempo erkannt und als Prognose markiert: ' + (tempo && tempo.t));
ok(tempo && /Hochgerechnet/.test(tempo.s) && /Gehaltsbudget/.test(tempo.t), 'Begründung mit Hochrechnung bis Gehalt');
const withSalary = MP.compute(s);
ok(withSalary.rest > 0 && withSalary.budgetUntil === '2027-01-03', 'Gehaltsbudget berücksichtigt Januar-Reserve');
s.settings.startBalance = -5000;
ok(MP.compute(s).rest < 0 && !run(s).some(h => h.id.startsWith('tempo:')), 'Kein redundanter Tempo-Hinweis bei bereits fehlendem Budget');
s.settings.startBalance = -4000;
s.tx = s.tx.filter(t => t.amount <= 0 || t.date >= '2026-11-01');
s.settings.startBalance = -100; // no recognized salary, but still positive remainder and excessive pace
const noSalary = MP.compute(s);
ok(!noSalary.payday && noSalary.budgetUntil === '2026-12-31', 'Monatsende bleibt Rückfall ohne ausreichend Gehaltsdaten');
s = base('2026-12-03'); for (const d of ['02', '03']) s._tx(`2026-12-${d}`, 'Shop ' + d, 'Kartenzahlung', -500, 'Shopping');
ok(!run(s).some(h => h.id.startsWith('tempo:')), 'Erst ab dem 5. Tag hochrechnen (zu wenig Daten)');

// 2) Topf wird voraussichtlich überschritten
s = base('2026-12-10'); s.categories.forEach(c => { if (c.name === 'Lebensmittel') c.limit = 200; });
if (!s.categories.some(c => c.name === 'Lebensmittel' && c.limit === 200)) s.categories.push({ name: 'Lebensmittel', type: 'out', limit: 200 });
s._tx('2026-12-07', 'REWE Markt', 'Kartenzahlung', -45, 'Lebensmittel'); s._tx('2026-12-09', 'REWE Markt', 'Kartenzahlung', -45, 'Lebensmittel');
hs = run(s); const topf = hs.find(h => h.id.startsWith('topf:'));
ok(topf && /Lebensmittel/.test(topf.t) && topf.art === 'Prognose', 'Topf-Prognose: ' + (topf && topf.t));

// 3) Ungewöhnliche Ausgabe beim Händler
s = base('2026-12-10'); s._tx('2026-12-08', 'REWE Markt', 'Kartenzahlung', -190, 'Lebensmittel');
hs = run(s); const ug = hs.find(h => h.id.startsWith('ug:'));
ok(ug && /REWE/.test(ug.t) && /190 €/.test(ug.t) && /sonst bei REWE Markt ca\. 40 €/.test(ug.s) && ug.art === 'Auffällig', 'Ungewöhnliche Ausgabe: ' + (ug && ug.t + ' / ' + ug.s));
ok(run(s, new Set([ug && ug.id])).every(h => !h.id.startsWith('ug:')), 'Gesehene ungewöhnliche Ausgabe kommt nicht wieder');
s = base('2026-12-10'); s._tx('2026-11-20', 'REWE Markt', 'Kartenzahlung', -190, 'Lebensmittel');
ok(!run(s).some(h => h.id.startsWith('ug:')), 'Ältere als 14 Tage: kein Hinweis');
s = base('2026-12-10'); s._tx('2026-12-08', 'Elektro Neu', 'Kartenzahlung', -60, 'Shopping');
ok(!run(s).some(h => h.id.startsWith('ug:')), 'Neuer Händler ohne Vergleichswerte: kein Hinweis');

// 4) Engpass im Ausblick
s = base('2026-12-10'); s.settings.startBalance = -6900; s.recurring.push({ id: 'r2', name: 'Versicherung', type: 'Fixkosten', cat: 'Versicherung', amount: 600, interval: 12, first: '2026-12-20', cancelled: '' });
hs = run(s); const eng = hs.find(h => h.id.startsWith('eng:'));
ok(eng && eng.art === 'Prognose' && /am \d\d\.\d\d\./.test(eng.t), 'Engpass aus dem Ausblick: ' + (eng && eng.t));

// 5) Sparziel in Gefahr / Termin vorbei
s = base('2026-12-10'); s.goals = [{ id: 'g1', name: 'Urlaub', target: 6000, saved: 0, due: '2027-03-31' }, { id: 'g2', name: 'Puffer', target: 300, saved: 100, due: '2027-12-31' }];
hs = run(s);
const z1 = hs.find(h => h.id.startsWith('ziel:Urlaub')), z2 = hs.find(h => h.id.startsWith('ziel:Puffer'));
ok(z1 && /in Gefahr/.test(z1.t) && /Nötig ca\. 2\.000 €/.test(z1.s) && /im Schnitt/.test(z1.s), 'Sparziel in Gefahr: ' + (z1 && z1.s));
ok(!z2, 'Erreichbares Sparziel: kein Hinweis');
s.goals = [{ id: 'g3', name: 'Rad', target: 500, saved: 200, due: '2026-11-30' }];
ok(run(s).some(h => h.id.startsWith('ziel:Rad') && /Termin vorbei/.test(h.t)), 'Sparziel mit abgelaufenem Termin');

// Grundsätze
ok(run(s).every(h => ['Prognose', 'Auffällig'].includes(h.art) && h.t && h.s && /^#/.test(h.href)), 'Jeder Hinweis: Art, Text, Begründung, Ziel in der App');
const src = fs.readFileSync(coreFile, 'utf8'); const fn = src.slice(src.indexOf('function insights('), src.indexOf('return { insights'));
ok(!/fetch\(|XMLHttpRequest|localStorage|sendBeacon|console\.log/.test(fn), 'Hinweise im Rechenkern: kein Netz, kein Speicher, kein Log');
const leer = MP.emptyState(); ok(MP.insights(leer, MP.compute(leer)).length === 0, 'Leerer Stand: keine Hinweise, kein Fehler');

// Pilot-Frage
if (MP.pilot) {
  s = base('2026-12-10'); s._tx('2026-12-08', 'REWE Markt', 'Kartenzahlung', -190, 'Lebensmittel');
  const P = MP.pilot.ask('Was sollte ich wissen?', { state: s, c: MP.compute(s), notes: [], extra: [], db: null });
  ok(P && P.intent === 'hinweise' && P.big === '2' && P.links.some(l => /REWE/.test(l.label)) && P.tone === 'warn', 'Pilot: „Was sollte ich wissen?“ → Hinweise');
  const s0 = base('2026-12-10'); const P0 = MP.pilot.ask('Gibt es Warnungen?', { state: s0, c: MP.compute(s0), notes: [], extra: [], db: null });
  ok(P0 && P0.intent === 'hinweise' && /nichts Auffälliges/.test(P0.title), 'Pilot ohne Hinweise: ruhige Antwort');
}

// ---------- Browser ----------
const url = process.argv[2];
const KEY = process.argv[3] || 'centpilot.dev.v1';
if (!url) { console.log(fails ? `\n${fails} Fehler` : '\nHinweise ok'); process.exit(fails ? 1 : 0); }
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  // Die App rechnet mit dem echten Datum: Umsätze relativ zu heute anlegen
  await p.evaluate(k => {
    const s = MP.emptyState(), now = MP.localToday(); let n = 0;
    const tx = (d, payee, amount) => s.tx.push({ id: 'h' + (n++), date: MP.addDays(now, -d), payee, purpose: 'Kartenzahlung', amount, ownCat: 'Lebensmittel', ownRef: '', note: '' });
    s.settings.startBalance = 3000; s.settings.startDate = MP.monthStart(MP.addMonths(now, -4)); s.settings.testDate = '';
    [100, 90, 80, 70, 60, 50].forEach(d => tx(d, 'REWE Markt', -40)); tx(1, 'REWE Markt', -190);
    s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus'); localStorage.removeItem(k + '.hinweise');
  }, KEY);
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(600);
  const view = () => p.innerText('#view');
  ok((await view()).includes('Ungewöhnliche Ausgabe: REWE Markt 190 €'), 'Heute → Zu erledigen zeigt den Hinweis');
  await p.evaluate(() => { location.hash = '#mehr/pilot'; }); await p.waitForTimeout(500);
  ok(await p.isVisible('#pHinweise'), 'Pilot zeigt „Hinweise für dich“');
  ok((await p.innerText('#pHinweise')).includes('Auffällig'), 'Art des Hinweises sichtbar');
  await p.click('#view > .pchips .pchip >> text=Was sollte ich wissen?'); await p.waitForTimeout(300);
  ok((await p.innerText('#pilotOut')).includes('REWE'), 'Chip „Was sollte ich wissen?“ antwortet');
  await p.fill('#pilotQ', ''); await p.waitForTimeout(200);
  await p.click('#pHinweise [data-act=hwOk] >> text=Ungewöhnliche Ausgabe'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => location.hash === '#umsaetze'), 'Antippen führt zu den Umsätzen');
  ok(await p.evaluate(k => (localStorage.getItem(k + '.hinweise') || '').includes('ug:') && !(localStorage.getItem(k) || '').includes('ug:'), KEY), 'Gesehen: eigener Geräte-Speicher, nicht im Sync-Stand');
  await p.evaluate(() => { location.hash = '#heute'; }); await p.waitForTimeout(400);
  ok(!(await view()).includes('Ungewöhnliche Ausgabe'), 'Gesehener Hinweis verschwindet');
  ok(!errs.length, 'Keine Fehler in der Konsole' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} Fehler` : '\nHinweise ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FEHLER ' + e.message); process.exit(1); });
