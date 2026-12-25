// Startseite anpassen (Dev): node tests/home-test.js http://localhost:8000/dev/ [localStorage-Key]
// Prüft: Standard-Anordnung, Bearbeiten, Größe, Verschieben (Tasten + Ziehen), Ausblenden/Einblenden,
// Zurücksetzen, Speichern über Neuladen, langes Drücken, Ruhig-Modus, kleine Kachel aufklappen.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
const HK = KEY + '.home';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(([k, hk]) => { const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true; s.settings.testDate = ''; localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(hk); }, [KEY, HK]);
  await p.reload(); await p.waitForTimeout(600);
  const order = () => p.evaluate(() => [...document.querySelectorAll('#homeGrid [data-hb]')].map(n => n.dataset.hb + ':' + (n.classList.contains('s') ? 's' : n.classList.contains('m') ? 'm' : 'l')));
  const stored = () => p.evaluate(hk => JSON.parse(localStorage.getItem(hk) || 'null'), HK);
  const before = await (await p.$('#view')).innerText();
  const ALLTAG = true ? 'woche:l,' : ''; // P2: Wochenblick liegt unter „Mehr anzeigen“; // P1 (24.12.2026): Geldzahl (budget) steht jetzt vor „Mein Tag“ // Dev-Patch 99d/99f: „Mein Tag“, Wetter, Wochenblick stehen oben (VBB nur, wenn eingeschaltet)
  const DEF = true ? 'budget:l,tag:l,todo:l,buy:l' : 'budget:l,income:l,buy:l,soon:s,low:s,fixed:s,todo:l', noInc = x => x.filter(y => y !== 'income:l').join();
  ok(noInc(await order()) === noInc(DEF.split(',')), 'Standard-Anordnung wie bisher (Hero, Einnahme, Kaufcheck, 3 Kacheln, To-dos): ' + (await order()).join());
  ok(before.includes('Pro Tag bis Monatsende') && before.includes('Kann ich mir das leisten?'), 'Wichtigste Inhalte sichtbar');
  ok(await p.isVisible('#todayMore') && !(await p.isVisible('#todayMore h2')), 'Rest eingeklappt unter „Mehr anzeigen“');
  ok(await stored() === null, 'Ohne Änderung wird nichts gespeichert');
  // Kaufcheck ohne „Mehr anzeigen“ (v0.38.1): Standard, alte gespeicherte Anordnung (Kaufcheck hinter der Trennlinie) und ausgeblendet
  const kauf = () => p.evaluate(() => { const i = document.querySelectorAll('#price'); return i.length === 1 && i[0].checkVisibility() && !i[0].closest('#todayMore'); });
  ok(await kauf(), 'Kaufcheck ohne „Mehr anzeigen“ sichtbar');
  await p.fill('#price', '5'); ok(/Ja|Knapp|Nein/.test(await p.innerText('#verdict')), 'Kaufcheck antwortet direkt auf „Heute“');
  await p.fill('#price', '');
  const ALT = [['budget', 'l'], ['tag', 'l'], ['vbb', 'l'], ['todo', 'l'], ['fold'], ['woche', 'l'], ['buy', 'm'], ['income', 'l'], ['low', 's'], ['fixed', 's'], ['pots', 'l'], ['goals', 'l']];
  const setzen = async (items, hidden) => { await p.evaluate(([hk, l]) => localStorage.setItem(hk, JSON.stringify(l)), [HK, { v: 1, v2: true, items, hidden }]); await p.reload(); await p.waitForTimeout(600); };
  await setzen(ALT, ['wetter', 'soon']);
  ok(await kauf() && (await order()).includes('buy:m'), 'Alte gespeicherte Anordnung: Kaufcheck sichtbar, gewählte Größe bleibt');
  await setzen(ALT.filter(i => i[0] !== 'buy'), ['wetter', 'soon', 'buy']);
  ok(!(await p.$('#price')), 'Selbst ausgeblendeter Kaufcheck bleibt ausgeblendet');
  await p.evaluate(hk => localStorage.removeItem(hk), HK); await p.reload(); await p.waitForTimeout(600);
  // Dev-Patch 99h: Standard ist aufgeräumt (ohne „Nächste 7 Tage“). Für die Bearbeiten-Prüfungen eine volle Anordnung setzen.
  if (ALLTAG) {
    ok(!(await order()).some(x => x.startsWith('soon') || x.startsWith('wetter')), 'Dev: „Nächste 7 Tage“ und Wetter-Kachel standardmäßig zusammengefasst');
    ok(await p.isVisible('#view a[href="#ausblick"]'), 'Dev: Ausblick direkt vom Tagesbudget erreichbar');
    await p.evaluate(hk => localStorage.setItem(hk, JSON.stringify({ v: 1, v2: true, items: [['tag', 'l'], ['woche', 'l'], ['budget', 'l'], ['income', 'l'], ['buy', 'l'], ['soon', 's'], ['low', 's'], ['fixed', 's'], ['todo', 'l'], ['fold'], ['pots', 'l'], ['goals', 'l']], hidden: ['wetter', 'vbb'] })), HK);
    await p.reload(); await p.waitForTimeout(600);
  }
  const st0 = JSON.stringify(await stored());
  // kleine Kachel antippen klappt auf
  await p.click('[data-hb=soon] .tile'); await p.waitForTimeout(300);
  ok((await order()).includes('soon:l') && (await p.innerText('[data-hb=soon]')).includes('Nächste 7 Tage'), 'Kleine Kachel „Nächste 7 Tage“ klappt per Tippen auf');
  ok(JSON.stringify(await stored()) === st0, 'Aufklappen ändert die gespeicherte Anordnung nicht');
  // Bearbeiten
  await p.click('[data-act=hbEdit]'); await p.waitForTimeout(300);
  ok(await p.isVisible('.hb-tools') && await p.isVisible('.hb-fold'), 'Bearbeiten: Werkzeugleiste und Trennlinie sichtbar');
  ok((await order()).includes('soon:s'), 'Bearbeiten zeigt gespeicherte Größe');
  await p.click('[data-hb=low]'); await p.waitForTimeout(200);
  ok(await p.isVisible('[data-hb=low].sel'), 'Kachel antippen wählt sie aus');
  await p.click('[data-act=hbSize][data-arg="1"]'); await p.waitForTimeout(200);
  ok((await order()).includes('low:m'), '+ Größer: Klein → Mittel');
  ok(await p.isDisabled('[data-act=hbSize][data-arg="1"]'), 'Größer gesperrt bei größter erlaubter Größe');
  const FEST = await p.evaluate(() => document.documentElement.dataset.kernstamm === '1'); // Dev-Patch 99zh (feste Plätze)
  let o;
  if (FEST) {
    ok(!(await p.$('[data-act=hbMove]')) && !(await p.$('.hb-drag')), 'Feste Plätze: keine Verschieben-Tasten und keine Griffe');
    o = await order(); ok(o.indexOf('low:m') < o.indexOf('fixed:s'), 'Reihenfolge bleibt fest (Tiefster Stand vor Fixkosten)');
  } else {
  await p.click('[data-act=hbMove][data-arg="-1"]'); await p.waitForTimeout(200);
  o = await order();
  ok(o.indexOf('low:m') === o.indexOf('soon:s') - 1, '◀ Vor: eine Stelle nach vorne');
  // Ziehen: Fixkosten vor „Tiefster Stand“
  const h = await p.$('[data-hb=fixed] .hb-drag'); await h.evaluate(n => n.scrollIntoView({ block: 'center' })); await p.waitForTimeout(100);
  const hb = await h.boundingBox(), tb = await (await p.$('[data-hb=low]')).boundingBox();
  await p.mouse.move(hb.x + 20, hb.y + 20); await p.mouse.down();
  await p.mouse.move(tb.x + 20, tb.y + 20, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  o = await order();
  ok(o.indexOf('fixed:s') < o.indexOf('low:m'), 'Ziehen am Griff verschiebt die Kachel');
  }
  // Ausblenden + Rückgängig + Einblenden
  await p.click('[data-hb=goals]'); await p.click('[data-act=hbHide]'); await p.waitForTimeout(200);
  ok(!(await order()).some(x => x.startsWith('goals')) && await p.isVisible('[data-act=hbShow][data-arg=goals]'), 'Ausblenden: Kachel unter „Ausgeblendet“');
  await p.click('[data-act=hbShow][data-arg=goals]'); await p.waitForTimeout(200);
  ok((await order()).some(x => x.startsWith('goals')) && await p.isVisible('[data-hb=goals].sel'), 'Einblenden holt sie zurück (ausgewählt)');
  await p.click('[data-act=hbHide]'); await p.waitForTimeout(200);
  await p.click('[data-act=hbDone]'); await p.waitForTimeout(300);
  ok(!(await p.isVisible('.hb-tools')), 'Fertig beendet das Bearbeiten');
  // Speichern über Neuladen
  await p.reload(); await p.waitForTimeout(600);
  o = await order();
  if (FEST) { const stL = await stored(); ok(stL && stL.items.some(i => i[0] === 'low' && i[1] === 'm') && stL.items.findIndex(i => i[0] === 'low') < stL.items.findIndex(i => i[0] === 'fixed'), 'Größe bleibt nach Neuladen erhalten, Reihenfolge fest'); }
  else ok(o.includes('low:m') && o.indexOf('fixed:s') < o.indexOf('low:m'), 'Anordnung bleibt nach Neuladen erhalten');
  ok(!(await order()).some(x => x.startsWith('goals')), 'Ausgeblendete Kachel bleibt weg');
  const st = await stored();
  ok(st && st.v === 1 && !JSON.stringify(st).match(/\d+,\d\d|€/), 'Gespeichert werden nur Namen und Größen, keine Beträge');
  // Zurücksetzen
  await p.click('[data-act=hbEdit]'); await p.waitForTimeout(200);
  await p.click('[data-act=hbReset]'); await p.click('[data-act=hbDone]'); await p.waitForTimeout(300);
  ok(noInc(await order()) === noInc(DEF.split(',')), 'Zurücksetzen stellt Standard her');
  // Langes Drücken
  const LP = '[data-hb=tag]', LS = '[data-hb=tag].sel';
  await p.$eval(LP, n => n.scrollIntoView({ block: 'center' })); await p.waitForTimeout(100);
  const lb = await (await p.$(LP)).boundingBox();
  await p.mouse.move(lb.x + 20, lb.y + 20); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(300);
  ok(await p.isVisible('.hb-tools') && await p.isVisible(LS), 'Langes Drücken öffnet Anpassen mit der Kachel ausgewählt');
  ok(p.url().endsWith('#heute') || !p.url().includes('#ausblick'), 'Langes Drücken öffnet nicht den Link');
  await p.click('[data-act=hbDone]'); await p.waitForTimeout(200);
  // Ruhig-Modus unverändert
  await p.click('[data-act=calmOn]'); await p.waitForTimeout(300);
  ok(await p.isVisible('.calm') && !(await p.isVisible('#homeGrid')), 'Ruhig-Modus zeigt weiter nur einen Satz');
  // Kaputter Speicher-Eintrag
  await p.evaluate(([k, hk]) => { const s = JSON.parse(localStorage.getItem(k)); s.settings.calm = false; localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(hk, '{"items":[["gibtsnicht","x"],["budget","riesig"]],"hidden":"kaputt"}'); }, [KEY, HK]);
  await p.reload(); await p.waitForTimeout(600);
  o = await order();
  ok(o[0] === 'budget:l' && noInc(o) === noInc(DEF.split(',')), 'Kaputte Anordnung wird repariert, App startet');
  // Breiter Bildschirm (PC)
  await p.setViewportSize({ width: 1100, height: 900 }); await p.waitForTimeout(300);
  const w = await p.evaluate(sel => [...document.querySelectorAll(sel)].map(n => Math.round(n.getBoundingClientRect().width)), ALLTAG ? '#homeGrid .hb' : '#homeGrid .hb.s');
  ok(w.length && w.every(x => x > 60), 'PC-Breite: Kacheln sauber im Raster');
  ok(!errs.length, 'Keine JS-Fehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  if (fails) { console.log(fails + ' Fehler'); process.exit(1); }
  console.log('Startseite anpassen ok');
})();
