// Dev: Mehr als quadratische, animierte, anpassbare Bild-Kacheln (Playwright)
// node tests/mehr-kacheln-test.js http://localhost:8000/dev/ centpilot.dev.v1
// Nur Beispieldaten, Supabase blockiert.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(k => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(700);
  const ids = () => p.$$eval('#view .mk .mkt', a => a.map(n => n.dataset.id || n.getAttribute('href')));
  const n0 = (await ids()).length;
  const FEST = await p.evaluate(() => document.documentElement.dataset.kernstamm === '1'); // Dev-Patch 99zh (feste Plätze); die Haupt-App hat das noch nicht
  if (FEST) {
    const klein = await p.$$eval('#view .mk-auch a', a => a.map(n => n.getAttribute('href')));
    ok(n0 <= 16 && n0 + klein.length >= 18, `Aufgeräumt (v0.37.0): ${n0} große Kacheln, ${klein.length} klein bei „Auch hier“, zusammen alle`);
    const proBereich = await p.$$eval('#view .tiles.mk', a => a.map(t => t.querySelectorAll('.mkt').length));
    ok(proBereich.every(n => n <= 5), 'Höchstens 5 große Kacheln je Bereich (COGA 4.6.3): ' + proBereich.join(', '));
    const bereiche = await p.$$eval('#view h2.mk-bereich', a => a.map(n => n.textContent));
    ok(bereiche.join('|') === 'Geld|Alltag|Wissen & Hilfe|Konto & Einstellungen' && !(await p.$('#view .list')), 'Vier feste Bereiche in fester Reihenfolge: ' + bereiche.join(', '));
    const sek = await p.$$eval('#view .tiles.mk', a => a.map(t => [...t.querySelectorAll('.mkt')].map(n => n.getAttribute('href'))));
    ok(sek[0][0] === '#mehr/recurring' && sek[3][sek[3].length - 1] === '#mehr/einstellungen', 'Feste Plätze: Fixkosten ganz vorn, Einstellungen ganz hinten');
  } else {
  ok(n0 >= 8 && n0 <= 12, `Mehr zeigt ${n0} Kacheln`);
  ok(!(await p.$('#view h2')) && !(await p.$('#view .list')), 'Keine Unterkategorie, keine Liste');
  }
  const bx = await (await p.$('#view .mkt')).boundingBox();
  ok(Math.abs(bx.width - bx.height) < 2, 'Kacheln sind quadratisch');
  ok(await p.$eval('#view .mkt', n => getComputedStyle(n).animationName.includes('mkIn')), 'Kacheln sind animiert');
  ok((await p.$$('#view .mkt .mk-bild svg')).length === n0, 'Jede Kachel hat ein Bild');
  ok(bx.width < 130, `Kacheln sind klein (${Math.round(bx.width)} px, 3 pro Reihe)`);
  for (const h of ['#mehr/einstellungen', '#mehr/daten', '#mehr/verbindungen']) ok(!!(await p.$(`#view a.mkt[href="${h}"]`)), `Kachel ${h}`);
  if (FEST) {
    for (const h of ['#mehr/bank', '#mehr/categories', '#mehr/rules', '#import']) ok(!!(await p.$(`#view a.mkt[href="${h}"], #view .mk-auch a[href="${h}"]`)), `${h} hat einen festen Platz (groß oder bei „Auch hier“)`);
    // Nutzung darf nichts verschieben: 5× eine hintere Kachel öffnen, Reihenfolge bleibt gleich
    const vorher = (await ids()).join(',');
    for (let i = 0; i < 5; i++) { await p.goto(url + '#mehr/rules'); await p.waitForTimeout(150); await p.goto(url + '#mehr'); await p.waitForTimeout(250); }
    ok((await ids()).join(',') === vorher, 'Reihenfolge bleibt fest, auch nach häufiger Nutzung');
  } else for (const h of ['#mehr/bank', '#mehr/categories', '#mehr/rules', '#import']) ok(!!(await p.$(`#view .mk-weitere a[href="${h}"]`)), `Selten genutzt unter „Weitere“: ${h}`);
  // Anpassen
  await p.click('[data-act=mkEdit]'); await p.waitForTimeout(200);
  const e0 = await ids();
  const v0 = await p.$$eval('#view .mk .mkt:not(.aus)', a => a.map(n => n.dataset.id)); // sichtbare (99h: selten genutzte sind ab Werk aus)
  ok(e0.length >= n0 && await p.isVisible('[data-act=mkReset]'), 'Anpassen-Modus mit Steuerung');
  if (FEST) ok(!(await p.$('[data-act=mkMove]')), 'Kein Verschieben mehr: die Plätze sind fest');
  else { await p.click(`[data-act=mkMove][data-arg="${e0[1]}:-1"]`); await p.waitForTimeout(150);
  const e1 = await ids(); ok(e1[0] === e0[1] && e1[1] === e0[0], 'Verschieben ◀ tauscht die Reihenfolge'); }
  await p.click(`[data-act=mkHide][data-arg="${v0[3]}"]`); await p.waitForTimeout(150);
  ok(await p.$eval(`.mkt[data-id="${v0[3]}"]`, n => n.classList.contains('aus')), 'Ausblenden markiert die Kachel');
  await p.click('[data-act=mkEdit]'); await p.waitForTimeout(150);
  ok((await ids()).length === n0 - 1, 'Nach „Fertig“: ausgeblendete Kachel fehlt');
  await p.reload(); await p.waitForTimeout(600);
  const r = await ids(); ok(r.length === n0 - 1 && r[0].includes(FEST ? e0[0] : e0[1]), 'Einstellung bleibt nach Neuladen (nur dieses Gerät)');
  ok(await p.evaluate(k => !(JSON.parse(localStorage.getItem(k) || '{}').mehr), KEY), 'Nicht im synchronisierten Datenbestand');
  await p.click('[data-act=mkEdit]'); await p.click('[data-act=mkReset]'); await p.click('[data-act=mkEdit]'); await p.waitForTimeout(150);
  ok((await ids()).length === n0, 'Standard wiederherstellen');
  // v0.44.0: vier Seiten nicht mehr im Menü, Einträge bleiben und sind unter Daten erreichbar
  const WEG = ['#baukasten', '#mehr/fokus', '#mehr/gewohnheiten', '#mehr/unterwegs'];
  const linksWeg = async () => { const l = await p.$$eval('#view a', a => a.map(n => n.getAttribute('href'))); return WEG.filter(h => l.includes(h)); };
  ok(!(await linksWeg()).length, 'Baukasten, Fokus, Gewohnheiten und Unterwegs stehen nicht im Menü');
  await p.click('[data-act=mkEdit]'); await p.click('[data-act=mkAlle]'); await p.waitForTimeout(150);
  ok(!(await ids()).some(x => ['baukasten', 'fokus', 'gewohnheiten', 'unterwegs'].includes(x)), 'Auch „Alle groß“ holt sie nicht zurück'); await p.click('[data-act=mkReset]'); await p.click('[data-act=mkEdit]');
  // Alter Stand mit Einträgen: Der Stand auf dem Gerät bleibt Zeichen für Zeichen gleich
  const alt = { '.gewohnheiten': JSON.stringify({ liste: [{ id: 'a', t: 'Wasser', tage: [] }, { id: 'b', t: 'Dehnen', tage: [] }], ci: { '2026-12-01': { e: 3, s: 4 } } }), '.fokus': JSON.stringify({ dauer: 25, log: [{ d: '2026-12-01', min: 25, t: 'Muster' }] }),
    '.baukasten': JSON.stringify({ threads: [{ id: 't1', titel: 'Musterplan', pin: 0, anw: '', ctx: {}, anh: [], msgs: [], at: 1 }] }), '.dienste': JSON.stringify({ orte: [{ n: 'Zuhause', a: 'Musterweg 1' }], tank: { key: 'x', art: 'e5', km: 5 } }), '.mehr': JSON.stringify({ v4: true, v5: true, hidden: ['baukasten', 'debts'] }) };
  await p.evaluate(([k, o]) => Object.entries(o).forEach(([n, v]) => localStorage.setItem(k + n, v)), [KEY, alt]);
  await p.goto(url + '#mehr'); await p.reload(); await p.waitForTimeout(500);
  ok(!(await linksWeg()).length, 'Auch mit alten Einträgen und alter Anordnung nicht im Menü');
  await p.goto(url + '#mehr/daten'); await p.waitForTimeout(400); await p.click('#ausMenue > summary');
  const am = await p.$$eval('#ausMenue a.li', a => a.map(n => n.getAttribute('href') + ' ' + n.querySelector('.s').textContent));
  ok(am.join('|') === '#baukasten 1 Thread gespeichert|#mehr/fokus 1 Block gespeichert|#mehr/gewohnheiten 2 Routinen · 1 Check-in|#mehr/unterwegs 1 Ort · Tankpreise eingerichtet', 'Daten nennt alle vier Seiten mit ihren Einträgen: ' + am.join(' | '));
  for (const [h, t] of [['#baukasten', 'Musterplan'], ['#mehr/fokus', 'Fokus'], ['#mehr/gewohnheiten', 'Dehnen'], ['#mehr/unterwegs', 'Zuhause']]) {
    await p.goto(url + '#mehr/daten'); await p.waitForTimeout(250); if (!(await p.$('#ausMenue[open]'))) await p.click('#ausMenue > summary');
    await p.click(`#ausMenue a[href="${h}"]`); await p.waitForTimeout(300); ok((await p.innerText('#view')).includes(t), `${h} öffnet sich und zeigt „${t}“`);
  }
  ok(await p.evaluate(([k, o]) => ['.gewohnheiten', '.fokus', '.baukasten', '.dienste'].every(n => localStorage.getItem(k + n) === o[n]), [KEY, alt]), 'Einträge unverändert');
  ok(/nicht mehr im Menü/.test(await p.evaluate(() => { try { kiAnpassen({ aenderung: 'kachel_einblenden', ziel: 'fokus' }); return ''; } catch (e) { return e.message; } })), 'KI kann sie nicht einblenden und sagt, wo sie sind');
  ok(await p.evaluate(() => !kiMenueOk({ art: 'seite', seite: 'baukasten' }) && kiMenueOk({ art: 'seite', seite: 'planen' })), 'KI-Vorschlag „Baukasten öffnen“ wird weggelassen, andere Seiten bleiben');
  await p.goto(url + '#mehr'); await p.waitForTimeout(300);
  await p.click('#view a.mkt[href="#mehr/einstellungen"]'); await p.waitForTimeout(300);
  ok((await p.innerText('#view h1')).includes('Einstellungen'), 'Kachel öffnet die Seite');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? `${fails} Fehler` : 'Mehr-Kacheln ok'); process.exit(fails ? 1 : 0);
})();
