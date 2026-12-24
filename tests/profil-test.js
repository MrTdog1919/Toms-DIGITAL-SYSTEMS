// Profil-Kern (Dev-Patch 99zm):  node tests/profil-test.js
// Prüft: Anlegen, Bereinigen, keine Standard-Einwilligung, Textversion, Export/Import, Löschen, getrennte Profile je Speicher-Prefix.
const CPP = require('../billing/profil.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const mem = () => { const m = {}; return { get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = v; return true; }, del: k => { delete m[k]; }, m }; };
const t0 = Date.UTC(2026, 11, 15, 12, 0, 0);

const st = mem(); const P = CPP.create({ prefix: 'a', store: st, now: () => t0 });
ok(!P.vorhanden() && P.lesen() === null, 'Ohne Profil: nichts vorhanden');
ok(P.offen().length === Object.keys(CPP.EINWILLIGUNGEN).length, 'Ohne Profil: alle Entscheidungen offen');
ok(!Object.keys(CPP.EINWILLIGUNGEN).some(k => P.erlaubt(k)), 'Keine Standard-Einwilligung');

const r = P.anlegen({ name: '  Anna <b>Muster</b>\n\t  ', art: 'ruhig', ziele: ['sparen', 'sparen', 'unsinn'], quellen: { bank: true, postfach: false, manuell: false, x: true } });
ok(r.ok && r.profil.name === 'Anna bMuster/b', 'Name bereinigt (Tags/Steuerzeichen weg): ' + r.profil.name);
ok(r.profil.ziele.length === 1 && r.profil.ziele[0] === 'sparen', 'Ziele: nur bekannte, ohne Doppelte');
ok(r.profil.quellen.manuell === true && r.profil.quellen.bank === true && !('x' in r.profil.quellen), 'Quellen: manuell immer an, Unbekanntes weg');
ok(P.anlegen({ name: 'Zweite' }).grund === 'vorhanden' && P.lesen().name === 'Anna bMuster/b', 'Bestehendes Profil wird nicht überschrieben');
ok(CPP.nameBereinigen('x'.repeat(200)).length === CPP.NAME_MAX, 'Name auf ' + CPP.NAME_MAX + ' Zeichen gekürzt');
ok(P.aendern({ art: 'egal' }).ok && P.lesen().art === 'ruhig', 'Unbekannte Arbeitsweise wird ignoriert');

ok(P.setzeEinwilligung('ki', true).ok && P.erlaubt('ki'), 'Einwilligung „ki“ gesetzt');
ok(!P.erlaubt('wetter') && P.offen().includes('wetter') && !P.offen().includes('ki'), 'Andere bleiben offen');
ok(P.lesen().einwilligungen.ki.zeit === '2026-12-15T12:00:00.000Z' && P.lesen().einwilligungen.ki.v === 1, 'Zeitpunkt und Textversion gemerkt');
ok(P.setzeEinwilligung('ki', false).ok && !P.erlaubt('ki') && !P.offen().includes('ki'), 'Widerruf: nicht mehr erlaubt, aber entschieden');
ok(P.setzeEinwilligung('gibtsnicht', true).grund === 'unbekannt', 'Unbekannte Entscheidung abgelehnt');
ok(P.setzeEinwilligung('ki', 'ja').ok && !P.erlaubt('ki'), 'Nur echtes true zählt als Zustimmung');

// Textversion ändert sich → neu fragen
P.setzeEinwilligung('logos', true); ok(P.erlaubt('logos'), 'logos erlaubt');
const alt = JSON.parse(st.m['a.profil']); alt.einwilligungen.logos.v = 0; st.m['a.profil'] = JSON.stringify(alt);
ok(!P.erlaubt('logos') && P.offen().includes('logos'), 'Geänderter Text: Zustimmung gilt nicht mehr, wird neu gefragt');

// Kaputter/fremder Speicher
st.m['a.profil'] = '{kaputt'; ok(P.lesen() === null, 'Kaputter Eintrag = kein Profil (kein Absturz)');
st.m['a.profil'] = JSON.stringify({ format: 'anderes', name: 'x' }); ok(P.lesen() === null, 'Fremdes Format = kein Profil');
st.m['a.profil'] = JSON.stringify({ format: 'centpilot-profil', name: 'Bob', einwilligungen: { ki: { ja: 'true', v: 1 }, evil: { ja: true, v: 1 } } });
ok(P.lesen().name === 'Bob' && !P.erlaubt('ki') && !('evil' in P.lesen().einwilligungen), 'Unbekannte/unsaubere Einwilligungen werden verworfen');
P.loeschen();

// Export / Import / Löschen
P.anlegen({ name: 'Cara', art: 'alles' }); P.setzeEinwilligung('bank', true);
const ex = P.exportieren(); const txt = JSON.stringify(ex);
ok(ex.format === 'centpilot-profil-export' && ex.profil.name === 'Cara', 'Export enthält das Profil');
ok(!/"(token|password|passwort|iban|apikey|secret)"/i.test(txt), 'Export enthält keine Schlüssel-Felder');
const st2 = mem(); const Q = CPP.create({ prefix: 'a', store: st2, now: () => t0 });
ok(Q.importieren(ex).ok && Q.lesen().name === 'Cara' && Q.erlaubt('bank'), 'Import auf anderem Gerät stellt Profil und Entscheidungen wieder her');
ok(Q.importieren({ format: 'x' }).grund === 'format' && Q.importieren(null).grund === 'format', 'Import: falsches Format abgelehnt');
ok(P.loeschen() === true && !P.vorhanden() && !('a.profil' in st.m), 'Löschen entfernt das Profil restlos');

// Getrennt je Speicher-Prefix (Dev / Live / Freunde-Beta)
const s3 = mem(); const D = CPP.create({ prefix: 'centpilot.dev.v1', store: s3 }), L = CPP.create({ prefix: 'moneypilot.v1', store: s3 });
D.anlegen({ name: 'Dev' });
ok(L.lesen() === null && D.lesen().name === 'Dev', 'Profile verschiedener App-Ausgaben bleiben getrennt');
// Speicher voll
const voll = { get: () => null, set: () => false, del: () => { } }; const V = CPP.create({ prefix: 'v', store: voll });
ok(V.anlegen({ name: 'x' }).grund === 'speicher', 'Speicher voll/gesperrt wird gemeldet statt verschluckt');

// Keine Daten des Entwicklers im Kern
const src = require('fs').readFileSync(__dirname + '/../billing/profil.js', 'utf8');
ok(!/https?:\/\/[a-z0-9.-]*supabase|MrTdog|Tom\b|@gmail/i.test(src), 'Kern enthält keine Server, Namen oder Adressen des Entwicklers');

// ---------- Oberfläche (nur mit Adresse): node tests/profil-test.js http://localhost:8000/dev/ [Schlüssel] ----------
async function ui(url, KEY) {
  const { chromium, devices } = require('playwright');
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block', acceptDownloads: true });
  const netz = []; await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith(url.replace(/dev\/?$/, '')) || u.startsWith('data:')) return r.continue(); netz.push(u); return r.abort(); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const kl = sel => p.$eval(sel, e => e.click());
  const ls = k => p.evaluate(k => localStorage.getItem(k), k);
  const frisch = async () => { await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500); };

  // Erster Start: Willkommen → Einrichten → Profil → Assistent
  await frisch();
  await kl('[data-w=setup]'); await p.waitForTimeout(200);
  await p.fill('input[name=bal]', '1200'); await p.click('#setupForm button'); await p.waitForTimeout(900);
  ok(await p.isVisible('#prForm'), 'Erster Start: Profil-Fenster erscheint nach der Einrichtung');
  ok((await p.$$eval('#prForm input[name=einw]:checked', e => e.length)) === 0 && (await p.$$eval('#prForm input[name=einw]', e => e.length)) === Object.keys(CPP.EINWILLIGUNGEN).length, 'Alle Entscheidungen sind anfangs aus');
  await p.fill('#prForm input[name=name]', '  Anna  '); await p.check('#prForm input[name=einw][value=wetter]');
  await p.click('#prForm button[type=submit]'); await p.waitForTimeout(700);
  let pr = JSON.parse(await ls(KEY + '.profil'));
  ok(pr.name === 'Anna' && pr.einwilligungen.wetter.ja === true && pr.einwilligungen.ki.ja === false, 'Profil gespeichert: Name, Wetter ja, KI nein');
  ok((await ls(KEY + '.logos')) === 'aus', 'Ohne Zustimmung bleiben Firmenlogos aus');
  ok((await p.innerText('#sheetBody')).includes('Schritt 1 von'), 'Danach startet der Einrichtungsassistent');
  await p.evaluate(() => document.querySelector('[data-ew=abbruch]').click()); await p.waitForTimeout(200);

  // Mehr → Profil
  await p.goto(url + '#mehr/profil'); await p.waitForTimeout(500);
  ok((await p.inputValue('#prForm input[name=name]')) === 'Anna' && await p.isChecked('#prForm input[name=einw][value=wetter]'), 'Mehr → Profil zeigt gespeicherte Werte');
  await p.check('#prForm input[name=art][value=ruhig]'); await p.check('#prForm input[name=ziel][value=sparen]'); await p.check('#prForm input[name=einw][value=logos]'); await p.uncheck('#prForm input[name=einw][value=wetter]');
  await kl('[data-act=profilSpeichern]'); await p.waitForTimeout(300);
  pr = JSON.parse(await ls(KEY + '.profil'));
  ok(pr.art === 'ruhig' && pr.ziele.join() === 'sparen' && pr.einwilligungen.logos.ja && pr.einwilligungen.wetter.ja === false, 'Ändern: Arbeitsweise, Ziel, Zustimmung erteilt/widerrufen');
  ok((await ls(KEY + '.logos')) === 'an', 'Zustimmung „Logos“ schaltet Logos ein');
  ok((await p.innerText('#view')).includes('Gespeichert'), 'Rückmeldung „Gespeichert“');
  await p.goto(url + '#mehr'); await p.waitForTimeout(400);
  ok((await p.innerText('#view')).includes('Profil'), 'Kachel „Profil“ steht unter Mehr');

  // Export: nur Profil, keine Umsätze/Schlüssel
  await p.goto(url + '#mehr/profil'); await p.waitForTimeout(400);
  const [dl] = await Promise.all([p.waitForEvent('download'), kl('[data-act=profilExport]')]);
  const txt = require('fs').readFileSync(await dl.path(), 'utf8'); const ex = JSON.parse(txt);
  ok(ex.format === 'centpilot-profil-export' && ex.profil.name === 'Anna' && !('tx' in ex) && !/startBalance|token/.test(txt), 'Export: nur Profil, keine Umsätze/Kontostand/Schlüssel');

  // Löschen: Profil
  await kl('[data-act=profilAsk][data-arg=profil]'); await kl('[data-act=profilLoeschDo]'); await p.waitForTimeout(300);
  ok((await ls(KEY + '.profil')) === null && (await ls(KEY)) !== null, 'Profil löschen entfernt nur das Profil, Umsätze bleiben');
  // Karte auf Heute + Nein danke
  await p.goto(url + '#heute'); await p.reload(); await p.waitForTimeout(500);
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.settings.viewChosen = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await p.reload(); await p.waitForTimeout(500);
  ok(!(await p.isVisible('.pr-angebot')) && await p.isVisible('[data-act=startWeg]'), 'Leerer Start: erst die Fixkosten-Frage, keine zweite Karte');
  await kl('[data-act=startWeg]'); await p.waitForTimeout(300);
  ok(await p.isVisible('.pr-angebot'), 'Ohne Profil: Karte „Dein Profil“ auf Heute');
  await kl('.pr-angebot [data-act=profilNein]'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('.pr-angebot')), '„Nein danke“ blendet sie aus');
  // Alles löschen (lifeos.v1 bleibt, fremde Schlüssel bleiben)
  await p.evaluate(() => { localStorage.setItem('lifeos.v1', '{"x":1}'); localStorage.setItem('anderer.schluessel', '1'); });
  await p.goto(url + '#mehr/profil'); await p.waitForTimeout(400);
  await kl('[data-act=profilAsk][data-arg=alles]'); await kl('[data-act=datenAllDel]'); await p.waitForTimeout(1200);
  const rest = await p.evaluate(() => Object.keys(localStorage));
  const eigene = rest.filter(k => k.startsWith(KEY)); ok(eigene.every(k => ['', '.geraet', '.zuletzt', '.nutzung', '.mehr'].includes(k.slice(KEY.length))) && !eigene.includes(KEY + '.profil') && !eigene.includes(KEY + '.einricht'), 'Alles löschen: Daten dieser Ausgabe entfernt (übrig: ' + eigene.join(',') + ')');
  ok(rest.includes('lifeos.v1') && rest.includes('anderer.schluessel'), 'Planen (lifeos) und fremde Einträge bleiben unberührt');
  ok(await p.isVisible('[data-w=setup]') && ((await ls(KEY)) === null || JSON.parse(await ls(KEY)).tx.length === 0), 'Danach wieder Willkommen-Fenster, leerer Stand');
  // Zustimmungen gelten wirklich: mit Profil, aber ohne Zustimmung, geht nichts an Server (Sync, KI, Bank)
  const seed = async einw => {
    await p.goto(url); await p.evaluate(([k, einw]) => {
      localStorage.clear(); const s = MP.demoState(); s.welcome = false; s.demo = false; s.settings.viewChosen = true; s.sync = { token: 'test-passwort-12' }; localStorage.setItem(k, JSON.stringify(s));
      const P = CPP.create({ prefix: k }); P.anlegen({ name: 'T' }); Object.keys(einw).forEach(id => P.setzeEinwilligung(id, einw[id]));
    }, [KEY, einw]); netz.length = 0;
  };
  const besuche = async hash => { await p.goto(url + hash); await p.reload(); await p.waitForTimeout(1800); const n = netz.filter(u => /supabase/.test(u)).length; netz.length = 0; return n; };
  const fr = /freund/.test(url); // Freunde-Beta hat ohne eigenen Server keine Zugriffe, dort nur die „kein Zugriff“-Prüfungen
  await seed({});
  ok(await besuche('#heute') === 0, 'Mit Profil ohne Zustimmung: kein Sync-Zugriff beim Start');
  ok(await besuche('#ki') === 0, 'KI-Seite: kein Zugriff ohne Zustimmung');
  ok(await besuche('#konten') === 0 && (await p.innerText('#view')).includes('Zustimmung'), 'Konten: kein Bankabruf, Seite nennt den Grund');
  ok(await besuche('#mehr/bank') === 0 && (fr || (await p.innerText('#view')).includes('noch aus')), 'Sync & Bank: Hinweis „noch aus“ mit Link zum Profil');
  await seed({ sync: true, ki: true, bank: true });
  ok(fr || await besuche('#heute') > 0, 'Mit Zustimmung (Sync): Zugriff wie bisher');
  ok(fr || await besuche('#ki') > 0, 'Mit Zustimmung (KI): KI-Seite fragt den Server');
  ok(fr || await besuche('#konten') > 0, 'Mit Zustimmung (Bank): Konten werden geholt');
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem(k + '.profil'); }, KEY); netz.length = 0;
  ok(fr || await besuche('#heute') > 0, 'Ohne Profil bleibt alles wie bisher (Toms eigene Nutzung)');
  netz.length = 0; // (Aufrufe oben gehen absichtlich ins Leere)
  ok(netz.length === 0, 'Keine Netzzugriffe nach außen' + (netz.length ? ': ' + netz.slice(0, 3).join(' ') : ''));
  ok(errs.length === 0, 'Keine Skriptfehler' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
}
(async () => {
  if (process.argv[2]) await ui(process.argv[2], process.argv[3] || 'centpilot.dev.v1');
  console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok'); process.exit(fails ? 1 : 0);
})();
