// Kalender in „Planen“ (v0.40.0): node tests/kalender-test.js http://localhost:8000/ [localStorage-Key]
// Weiterwischen in die Zukunft (Woche, Monat), Ausblick auf Termine und Geld, Lösch-Hinweis nach 2 Sekunden. Nur erfundene Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/', KEY = process.argv[3] || 'moneypilot.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const seed = async k => {
  const s = MP.emptyState(), n = MP.localToday(); Object.assign(s, { welcome: false, betaOk: true, betaSince: Date.now() }); Object.assign(s.settings, { viewChosen: true, startDate: MP.monthStart(n), startBalance: 1000 });
  s.recurring = [{ id: 'r', name: 'Musterstrom', type: 'Fixkosten', cat: 'Energie', amount: 80, interval: 1, first: MP.addDays(n, 9), cancelled: '' }];
  s.incomes = [{ id: 'i', name: 'Mustergehalt', kind: 'Gehalt', amount: 500, interval: 1, first: MP.addDays(n, 10) }];
  const LP = new Function(await (await fetch('lifeos/core.js')).text() + ';return LP')(), l = LP.empty();
  LP.addEvent(l, { title: 'Zahnarzt', date: LP.addDays(n, 9), start: '15:00', end: '15:30' }); LP.addTask(l, { title: 'Müll rausbringen', due: LP.addDays(n, 9) });
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.einricht', JSON.stringify({ fertig: true })); localStorage.setItem(k + '.logos', 'aus'); localStorage.setItem('lifeos.v1', LP.serialize(l));
  return n;
};
(async () => {
  const b = await chromium.launch(), errs = [];
  const auf = async (opt = {}, vorher = null) => {
    const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', ...opt }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await p.goto(url); await p.waitForTimeout(300); const heute = await p.evaluate(seed, KEY); if (vorher) await p.evaluate(vorher, KEY);
    await p.goto(url + '#planen'); await p.reload(); await p.waitForSelector('iframe.lo-frame'); const f = p.frameLocator('iframe.lo-frame'); await f.locator('.ausblick').waitFor(); await p.waitForTimeout(500);
    const jetzt = '.week:not([inert]) ';
    return { ctx, p, f, heute, tag: () => f.locator(jetzt + '[aria-pressed=true]').getAttribute('data-tag'), feld: d => f.locator(`${jetzt}[data-tag="${d}"]`), titel: () => f.locator('.kal-titel').innerText(), blick: () => f.locator('#ausblick').innerText(), kal: a => f.locator(`[data-kal="${a}"]`),
      wisch: async (dx, dy = 0) => { const r = await f.locator('.kal-fenster').boundingBox(), x = r.x + r.width / 2 - dx / 2, y = r.y + r.height / 2; await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(x + dx * i / 6, y + dy * i / 6); await p.waitForTimeout(16); } await p.mouse.up(); } };
  };
  const euro = t => t.replace(/\u00a0/g, ' ');

  // 1) Woche: Pfeil und Wischen gleiten in die Zukunft
  let a = await auf(); const { heute } = a;
  ok(await a.tag() === heute && await a.f.locator('.week:not([inert]) button').count() === 7 && !(await a.kal('heute').isVisible()), 'Start: diese Woche, heute gewählt');
  const x0 = (await a.feld(heute).boundingBox()).x;
  await a.kal(1).click(); await a.p.waitForTimeout(90);
  const mitte = await a.f.locator('.kal-band').evaluate(n => new DOMMatrix(getComputedStyle(n).transform).m41 / n.clientWidth);
  ok(mitte < -1.01 && mitte > -1.999, `Die nächste Woche gleitet herein (${mitte.toFixed(2)})`);
  await a.p.waitForTimeout(500);
  ok(await a.tag() === plus(heute, 7) && Math.abs((await a.feld(plus(heute, 7)).boundingBox()).x - x0) < 1, 'Pfeil: eine Woche weiter, gleicher Wochentag am gleichen Platz');
  ok((await a.f.locator('#hero .top').innerText()).includes('Plan für'), 'Der Plan darunter zeigt den gewählten Tag');
  ok(await a.f.locator(':focus').getAttribute('data-kal') === '1', 'Der Pfeil behält den Fokus (Tastatur, Vorlesen)');
  await a.wisch(-160); await a.p.waitForTimeout(550); ok(await a.tag() === plus(heute, 14), 'Wischen nach links: noch eine Woche weiter');
  await a.wisch(160); await a.p.waitForTimeout(550); ok(await a.tag() === plus(heute, 7), 'Wischen nach rechts: eine Woche zurück');
  await a.wisch(-12); await a.p.waitForTimeout(400); ok(await a.tag() === plus(heute, 7), 'Kurzes Verrutschen blättert nicht und wählt keinen Tag');
  ok(a.p.url().endsWith('#planen') && await a.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await a.f.locator('html').evaluate(n => n.scrollWidth <= innerWidth), 'CentPilot bleibt auf „Planen“, nichts verschiebt sich waagerecht');
  ok(await a.f.locator('.kal button:not([inert] *)').evaluateAll(l => l.every(n => n.getBoundingClientRect().height >= 44)), 'Alle Knöpfe mindestens 44 Punkte hoch');
  await a.kal('heute').click(); await a.p.waitForTimeout(250); ok(await a.tag() === heute && await a.f.locator(':focus').getAttribute('data-tag') === heute, '„Heute“ springt zurück, der Fokus bleibt im Kalender');
  // Echte Finger-Eingabe (nicht Maus)
  { const cdp = await a.ctx.newCDPSession(a.p), r = await a.f.locator('.kal-fenster').boundingBox(), t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), y = r.y + r.height / 2;
    await t('touchStart', r.x + 260, y); for (let i = 1; i <= 8; i++) await t('touchMove', r.x + 260 - 25 * i, y + i); await t('touchEnd'); await a.p.waitForTimeout(600);
    ok(await a.tag() === plus(heute, 7) && a.p.url().endsWith('#planen'), 'Mit dem Finger wischen: eine Woche weiter, CentPilot bleibt auf „Planen“');
    const b1 = await a.feld(plus(heute, 7)).boundingBox(); await t('touchStart', b1.x + 10, y); for (let i = 1; i <= 8; i++) await t('touchMove', b1.x + 10, y - 15 * i); await t('touchEnd'); await a.p.waitForTimeout(500);
    ok(await a.tag() === plus(heute, 7), 'Mit dem Finger nach oben: scrollt, blättert nicht'); await a.f.locator('html').evaluate(() => scrollTo(0, 0)); await a.kal('heute').click(); await a.p.waitForTimeout(250); }
  // Schnell tippen und wischen, während es noch gleitet
  const pf = async () => (await a.kal(1).boundingBox()).x, pf0 = await pf(); for (let i = 0; i < 3; i++) { await a.kal(1).click(); await a.p.waitForTimeout(120); } await a.p.waitForTimeout(500);
  ok(await a.tag() === plus(heute, 21) && Math.abs(await pf() - pf0) < 1, 'Dreimal schnell ›: drei Wochen weiter, der Pfeil bleibt am gleichen Platz');
  await a.kal(1).click(); await a.p.waitForTimeout(120); await a.kal('heute').click(); await a.p.waitForTimeout(500); ok(await a.tag() === heute, '„Heute“ mitten im Gleiten landet bei heute');
  await a.wisch(-160); await a.wisch(-160); await a.p.waitForTimeout(600); ok(await a.tag() === plus(heute, 14), 'Zweimal schnell wischen: zwei Wochen weiter');
  await a.kal('heute').click(); await a.p.waitForTimeout(200);
  { const r = await a.f.locator('.kal-fenster').boundingBox(), y = r.y + r.height / 2; await a.p.mouse.move(r.x + 250, y); await a.p.mouse.down(); await a.p.mouse.move(r.x + 200, y); await a.p.mouse.move(r.x + 100, y);
    await a.f.locator('.kal-fenster').evaluate(n => n.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))); await a.p.waitForTimeout(500); await a.p.mouse.up(); ok(await a.tag() === heute, 'Abgebrochene Geste blättert nicht'); }
  // Neue Zahlen von CentPilot, während jemand tippt oder wischt
  const schick = () => a.p.evaluate(() => geldNachPlanen());
  await a.f.locator('#quick').fill('morgen Muster'); await schick(); await a.p.waitForTimeout(200);
  ok(await a.f.locator('#quick').inputValue() === 'morgen Muster' && await a.f.locator(':focus').getAttribute('id') === 'quick', 'Neue Zahlen treffen ein: angefangene Eingabe und Fokus bleiben');
  await a.kal(1).click(); await schick(); await a.p.waitForTimeout(600); ok(await a.tag() === plus(heute, 7) && await a.f.locator('#quick').inputValue() === 'morgen Muster', 'Auch beim Blättern bleibt die angefangene Eingabe');
  await a.f.locator('#quick').press('Enter'); await a.p.waitForTimeout(400); ok(await a.f.locator('#quick').inputValue() === '' && await a.tag() === plus(heute, 1), 'Abschicken legt an und leert das Feld');
  await a.kal('heute').click().catch(() => {}); await a.p.waitForTimeout(250);

  // 2) Ausblick: Termine und Geld im gezeigten Zeitraum
  const T = plus(heute, 9); while (await a.feld(T).count() === 0) { await a.kal(1).click(); await a.p.waitForTimeout(500); }
  let t = euro(await a.blick());
  ok(/1 Termin · 1 Aufgabe/.test(t) && /80 € gehen fest ab/.test(t), 'Ausblick: Termin, Aufgabe und feste Zahlung der Woche');
  ok(await a.feld(T).locator('em.ab').count() === 1 && /Zahlung fällig/.test(await a.feld(T).getAttribute('aria-label')), 'Zahlungstag ist markiert und wird vorgelesen');
  await a.feld(T).click(); await a.p.waitForTimeout(350);
  t = euro(await a.f.locator('main').innerText()); ok(/Zahnarzt/.test(t) && /Geld an diesem Tag/.test(t) && /Musterstrom\s*−80 €/.test(t) && /Danach etwa 920 €/.test(t), 'Tag antippen: Termin, Zahlung und geschätzter Kontostand');
  // 3) Monat
  await a.kal('art').click(); await a.p.waitForTimeout(300);
  ok(await a.f.locator('.week:not([inert]) button').count() === 42 && new RegExp(' ' + T.slice(0, 4) + '$').test(await a.titel()), 'Monat: sechs Wochen, Titel mit Jahr');
  await a.kal('heute').click().catch(() => {}); await a.p.waitForTimeout(200);
  const m0 = await a.titel(); await a.wisch(-160); await a.p.waitForTimeout(550); const m1 = await a.titel();
  ok(m1 !== m0 && (await a.tag()).endsWith('-01'), `Wischen blättert einen Monat weiter (${m0} → ${m1})`);
  ok(/auf dem Konto/.test(await a.blick()), 'Ausblick rechnet den ganzen Monat');
  await a.kal(-1).click(); await a.p.waitForTimeout(550); ok(await a.titel() === m0 && await a.tag() === heute, 'Zurück im laufenden Monat ist wieder heute gewählt');
  // Der Finanz-Ausblick reicht tatsächlich 366 Tage inklusive Enddatum. Am Jahresende
  // kann der erste Tag des 13. Folgemonats noch in diesem Zeitraum liegen.
  const bis = plus(heute, 366), monatsanfang = d => d.slice(0, 7) + '-01';
  const monatWeiter = d => { const x = new Date(monatsanfang(d) + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + 1); return x.toISOString().slice(0, 10); };
  let erwarteterMonat = monatsanfang(heute);
  while (erwarteterMonat <= bis) {
    erwarteterMonat = monatWeiter(erwarteterMonat);
    await a.kal(1).click(); await a.p.waitForTimeout(380);
    ok(monatsanfang(await a.tag()) === erwarteterMonat, 'Monatsnavigation erreicht ' + erwarteterMonat);
    if (erwarteterMonat <= bis && monatWeiter(erwarteterMonat) > bis) {
      ok(/auf dem Konto/.test(await a.blick()) && !/So weit reicht die Vorschau/.test(await a.blick()), 'Letzter teilweise erfasster Monat zeigt nur die verfügbare Vorschau');
    }
  }
  ok(await a.tag() > bis && /So weit reicht die Vorschau/.test(await a.blick()) && !/auf dem Konto/.test(await a.blick()), 'Weiter als ein Jahr: ehrlicher Hinweis statt einer Zahl');
  await a.p.reload(); await a.f.locator('.ausblick').waitFor(); await a.p.waitForTimeout(400); ok(await a.f.locator('.week:not([inert]) button').count() === 42 && await a.tag() === heute, 'Neu geöffnet: Monatsansicht bleibt, Start ist heute');
  ok(!/Musterstrom|Mustergehalt/.test(await a.p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('lifeos')).join())), 'Geld-Angaben werden im Kalender nicht gespeichert');
  // 4) Löschen in Planen: Hinweis nach etwa 2 Sekunden weg
  await a.p.evaluate(() => localStorage.setItem('lifeos.kal', 'woche')); await a.p.reload(); await a.f.locator('.ausblick').waitFor();
  await a.f.locator('nav.tabs a[data-tab=aufgaben]').click(); await a.p.waitForTimeout(300); await a.f.locator('text=Müll rausbringen').first().click(); await a.p.waitForTimeout(300);
  await a.f.locator('.btn.danger', { hasText: 'Löschen' }).first().click(); await a.p.waitForTimeout(300); await a.f.locator('.dlg .btn.primary').click();
  await a.f.locator('.toast .undo').waitFor(); const z = Date.now(); await a.p.waitForTimeout(1200); const da = await a.f.locator('.toast .undo').count(); await a.f.locator('.toast').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  ok(da === 1 && Date.now() - z < 3500, `Gelöscht-Hinweis in Planen ist nach etwa 2 Sekunden weg (${((Date.now() - z) / 1000).toFixed(1)} s)`);
  await a.ctx.close();

  // 5) Beträge verbergen, ohne Fixkosten, weniger Bewegung
  a = await auf({}, k => localStorage.setItem(k + '.geraet', JSON.stringify({ verbergen: true })));
  while (await a.feld(T).count() === 0) { await a.kal(1).click(); await a.p.waitForTimeout(500); }
  await a.feld(T).click(); await a.p.waitForTimeout(300); t = await a.f.locator('body').innerText(); ok(/•••/.test(t) && !/\d\s€/.test(t), 'Beträge verbergen gilt auch im Kalender'); await a.ctx.close();
  a = await auf({ reducedMotion: 'reduce' }, k => { const s = JSON.parse(localStorage.getItem(k)); s.recurring = []; localStorage.setItem(k, JSON.stringify(s)); });
  await a.kal(1).click(); await a.p.waitForTimeout(60); ok(await a.tag() === plus(heute, 7), 'Weniger Bewegung am Gerät: springt sofort, ohne Gleiten');
  ok(/fehlen noch deine Fixkosten \(/.test(await a.blick()) && !/auf dem Konto/.test(await a.blick()), 'Ohne Fixkosten: kein geschätzter Kontostand'); await a.ctx.close();
  a = await auf({}, k => { const s = JSON.parse(localStorage.getItem(k)); s.incomes = []; localStorage.setItem(k, JSON.stringify(s)); });
  ok(/fehlen noch deine regelmäßigen Einnahmen/.test(await a.blick()) && !/Minus|auf dem Konto/.test(await a.blick()), 'Ohne eingetragene Einnahmen: kein falsches Minus'); await a.ctx.close();
  ok(!errs.length, 'Keine Skriptfehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? `${fails} FEHLER` : 'Kalender ok'); process.exit(fails ? 1 : 0);
})();
