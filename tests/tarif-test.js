// Tarif-Seite (Dev-Funktion, Monetarisierung vorbereitet): node tests/tarif-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Standard = alles aus (nichts gesperrt, keine Kaufknöpfe), „Mein Tarif“ unter Mehr, Vorschau nur in Dev,
// Preise 0,00 / 2,99 / 24,99 / 49,99 €, Kaufknöpfe in der Vorschau abgeschaltet, kein Aufruf zu Zahlungsanbietern,
// Sperren greifen nur mit PREMIUM_ENABLED und BETA_MODE=false (und dann ohne Datenverlust), Finanzdaten bleiben unverändert.
// Nur fiktive Beispieldaten, kein Netz.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = '';
  s.goals = [{ id: 'g1', name: 'Urlaub', target: 800, saved: 120 }];
  if (MP.achievements) s.badgesSeen = MP.achievements(s, MP.compute(s)).badges.map(x => x.id);
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  const fremd = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, r => { fremd.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.reload(); await p.waitForTimeout(500);
  const daten = () => p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); return JSON.stringify({ tx: s.tx, goals: s.goals, recurring: s.recurring, debts: s.debts, categories: s.categories, incomes: s.incomes, settings: s.settings }); }, KEY);
  const vorher = await daten();
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const txt = () => p.evaluate(() => document.querySelector('#view').innerText);

  // Standard: Flags aus
  const flags = await p.evaluate(() => window.CPL && CPL.getFlags());
  ok(flags && flags.MONETIZATION_ENABLED === false && flags.PREMIUM_ENABLED === false && flags.BETA_MODE === true, 'license.js geladen, Flags standardmäßig aus');
  await go('#mehr');
  ok((await txt()).includes('Mein Tarif'), 'Mehr zeigt „Mein Tarif“');
  if (await p.$('.mk-weitere a[href="#mehr/tarif"]')) { await go('#mehr/tarif'); ok((await txt()).includes('Beta'), 'Tarif-Seite: Beta, alle Funktionen frei (Mehr: unter „Weitere“)'); await go('#mehr'); } else { await go('#mehr/tarif'); ok((await txt()).includes('Beta'), 'Tarif-Seite: Beta, alle Funktionen frei (Mehr-Kachel ohne Untertitel)'); await go('#mehr'); }
  await go('#mehr/tarif');
  let t = await txt();
  ok(t.includes('Mein Tarif') && t.includes('Alle Funktionen frei'), 'Tarif-Seite lädt, zeigt Beta-Status');
  ok(!t.includes('49,99'), 'Ohne Vorschau keine Preise / keine Kaufangebote (keine Pop-ups, kein Drängen)');
  ok(await p.$$eval('[data-act=tarifKauf]', x => x.length) === 0, 'Keine Kaufknöpfe solange MONETIZATION_ENABLED=false');

  // Vorschau (nur Dev; in der Haupt-App gibt es den Schalter nicht, dort darf nichts davon sichtbar sein)
  if (!(await p.$('[data-act=tarifVorschau]'))) ok(!(await txt()).includes('24,99 €'), 'Haupt-App: keine Preis-Vorschau'); else {
  await p.click('[data-act=tarifVorschau]'); await p.waitForTimeout(300);
  t = await txt();
  ok(['0,00 €', '2,99 €', '24,99 €', '49,99 €'].every(x => t.includes(x)), 'Vorschau: Preise 0,00 / 2,99 / 24,99 / 49,99 €');
  ok(t.includes('CentPilot Free') && t.includes('CentPilot Plus') && t.includes('CentPilot Lifetime'), 'Vorschau: drei Tarif-Karten');
  ok(t.includes('30 % gespart'), 'Vorschau: Jahres-Ersparnis richtig (30 %)');
  ok(await p.$$eval('.tarif.an', x => x.length) === 0, 'Beta: keine Karte als „Dein Tarif“ markiert (alles frei)');
  ok(t.includes('Kaufen ist bis zum offiziellen Start abgeschaltet'), 'Vorschau: klarer Hinweis, dass Kaufen aus ist');
  const knoepfe = await p.$$eval('.tarif .btn', x => x.map(b => b.disabled));
  ok(knoepfe.length === 3 && knoepfe.every(Boolean), 'Vorschau: alle 3 Kaufknöpfe deaktiviert');
  const breit = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(breit, 'Mobil (iPhone SE): kein seitliches Scrollen');
  const klein = await p.evaluate(() => [...document.querySelectorAll('.tarif .btn, .tarif-vorschau')].map(e => e.getBoundingClientRect().height).filter(h => h < 44));
  ok(!klein.length, 'Tippflächen ≥ 44 px');
  await p.reload(); await p.waitForTimeout(400);
  ok((await txt()).includes('49,99 €'), 'Vorschau-Schalter bleibt nach Neuladen');
  await p.click('[data-act=tarifVorschau]'); await p.waitForTimeout(300);
  ok(!(await txt()).includes('49,99 €'), 'Vorschau wieder aus');
  }

  // Flags aus: nichts gesperrt (CSV-Export, zweites Sparziel)
  await go('#mehr/goals');
  await p.click('[data-act=entNew][data-arg=goals]'); await p.waitForTimeout(300);
  ok(!(await p.isHidden('#sheet')), 'Flags aus: zweites Sparziel anlegen geht wie bisher');
  await p.evaluate(() => { document.querySelector('#sheet').hidden = true; });

  // Nur zum Testen: Sperren einschalten (so wäre es nach dem Release für Free-Nutzer)
  await p.evaluate(() => CPL.setFlags({ PREMIUM_ENABLED: true, BETA_MODE: false, MONETIZATION_ENABLED: true }));
  await go('#mehr/goals');
  await p.click('[data-act=entNew][data-arg=goals]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash) === '#mehr/tarif', 'Mit Sperre: 2. Sparziel (Free-Grenze 1) führt zur Tarif-Seite statt Fehler');
  ok((await p.textContent('#toast')).includes('Plus'), 'Mit Sperre: freundlicher Hinweis „gehört zu Plus“');
  ok(await p.$$eval('[data-act=tarifKauf]', x => x.length) === 3, 'Mit MONETIZATION_ENABLED: Kaufknöpfe sichtbar');
  await p.click('[data-act=tarifKauf][data-arg=cp_lifetime]'); await p.waitForTimeout(200);
  ok((await p.textContent('#toast')).includes('nichts berechnet'), 'Kauf ohne eingerichteten Server: ehrlicher Hinweis, keine Schein-Zahlung');
  await go('#mehr/daten');
  await p.click('[data-act=csvExport]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => location.hash) === '#mehr/tarif', 'Mit Sperre: CSV-Export führt zur Tarif-Seite');
  await go('#mehr/goals');
  ok((await txt()).includes('Urlaub'), 'Mit Sperre: vorhandenes Sparziel bleibt sichtbar (nichts gelöscht)');
  await p.evaluate(() => CPL.setFlags({}));

  ok(await daten() === vorher, 'Finanzdaten (Umsätze, Ziele, Fixkosten, Schulden, Kategorien, Einstellungen) unverändert');
  ok(!fremd.some(u => /stripe|apple|google|revenuecat/i.test(u)), 'Kein Aufruf zu Zahlungsanbietern' + (fremd.length ? ' (blockiert: ' + fremd.length + ')' : ''));
  ok(!errs.length, 'Keine Fehler in der Konsole' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `\n${fails} Fehler` : '\nTarif ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
