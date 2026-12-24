// Assistent (24.12.2026). Kern: node tests/assistent-test.js · Oberfläche: node tests/assistent-test.js http://localhost:8000/ [Key]
// Nur erfundene Beispieldaten. Face ID wird mit dem virtuellen Prüfgerät von Chromium getestet, nicht mit echter Hardware.
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const url = process.argv[2], KEY = process.argv[3] || 'moneypilot.v1';

async function kern() {
  const A = require('../assistent.js'), now = '2026-12-24';
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const x = (date, amount, payee, m = {}) => ({ date, amount, payee, purpose: '', cat: 'Alltag', ...m });
  const ids = l => l.map(y => y.id);
  ok(A.verhalten([], now).length === 0 && A.verhalten([x('2026-12-01', -5, 'A')], now).length === 0, 'Ohne genug Daten: keine Erkenntnis');

  const gleich = []; for (let i = 0; i < 120; i++) gleich.push(x(plus(now, -i), -20, 'Laden ' + i));
  ok(A.verhalten(gleich, now).length === 0, 'Gleichmäßige Ausgaben: nichts wird hineingelesen');

  const we = gleich.map(t => [0, 6].includes(new Date(t.date + 'T00:00:00Z').getUTCDay()) ? { ...t, amount: -45 } : t), r1 = A.verhalten(we, now);
  ok(ids(r1).includes('wochenende') && /45 €.*20 €/.test(r1.find(y => y.id === 'wochenende').s), 'Wochenende: erkannt, Zahlen stimmen');

  const ge = []; for (const m of ['2026-09', '2026-10', '2026-11']) { ge.push(x(m + '-01', 2000, 'Gehalt')); for (let d = 1; d <= 30; d++) ge.push(x(`${m}-${String(d).padStart(2, '0')}`, d <= 5 ? -50 : -20, 'Markt ' + m + d)); }
  const g = A.verhalten(ge, '2026-11-30').find(y => y.id === 'eingang');
  ok(g && /50 €.*20 €/.test(g.s) && /3 Geldeingänge/.test(g.basis), 'Nach Geldeingang: erkannt mit Grundlage');
  ok(!A.verhalten(ge.map(t => t.amount < 0 ? { ...t, ref: 'Fix' } : t), '2026-11-30').some(y => y.id === 'eingang'), 'Fixkosten zählen nicht als Alltagsausgabe');

  const abo = ['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05'].map(d => x(d, -9.99, 'Streamo')).concat(x('2026-12-05', -12.99, 'Streamo'));
  const p = A.verhalten(abo, now).find(y => y.art === 'preis');
  ok(p && p.s.includes('12,99 € statt 9,99 €') && p.s.includes('36,00 €'), 'Teurer gewordene Zahlung erkannt, Jahresbetrag stimmt');
  ok(!A.verhalten(abo.map((t, i) => ({ ...t, amount: -(20 + i * 7) })), now).some(y => y.art === 'preis'), 'Schwankende Beträge sind keine Preiserhöhung');
  ok(A.verhalten([x('2026-12-01', -5, 'Energie', { purpose: 'Mahngebühr' })], now).some(y => y.id === 'gebuehr'), 'Mahngebühr erkannt');
  ok(!A.verhalten([x('2026-12-01', -5, 'Hartmahn & Co')], now).length, 'Firmenname mit „mahn“ ist keine Mahngebühr');
  ok(!A.verhalten([x('2027-01-01', -5, 'Mahngebühr')], now).length, 'Buchungen in der Zukunft zählen nicht');

  const d = A.leer(), w = r1.find(y => y.id === 'wochenende');
  A.urteilen(d, w, 'nein', now);
  ok(A.sichtbar(r1, d, now).every(y => y.id !== 'wochenende') && d.strenge.wochenende === 1, '„Stimmt nicht“: verschwindet, Regel wird strenger');
  A.urteilen(d, w, 'nein', now); ok(d.strenge.wochenende === 1, 'Doppelt getippt zählt einmal');
  ok(A.sichtbar(r1, d, plus(now, 90)).some(y => y.id === 'wochenende'), 'Nach 90 Tagen darf es wieder auftauchen');
  A.urteilen(d, w, 'ja', now); ok(A.kontext(r1, d).includes('vom Nutzer bestätigt'), 'KI-Text nennt Bestätigtes als bestätigt');

  const i = { now, tx: [x('2026-12-10', -90, 'Lieferando')], cats: [{ cat: 'Freizeit', now: 200, avg: 100 }], toepfe: [], fix: [{ name: 'a' }, { name: 'b' }, { name: 'c' }], ziele: 0, uebrig: 120, genutzt: () => 0 }, e0 = A.leer();
  ok(ids(A.erweiterungen(i, e0)).join() === 'topf:Freizeit,vertraege,kochen,ziel', 'Erweiterungen passen zu den Daten');
  e0.erw.kochen = { st: 'nein', at: '2020-01-01' }; e0.erw.ziel = { st: 'spaeter', at: '2026-12-01' };
  ok(ids(A.erweiterungen(i, e0)).join() === 'topf:Freizeit,vertraege', '„Kein Interesse“ bleibt weg, „Später“ pausiert 30 Tage');
  ok(ids(A.erweiterungen({ ...i, now: '2027-01-01' }, e0)).includes('ziel'), 'Nach 30 Tagen kommt „Später“ wieder');

  ok(['{kaputt', 'null', '[]', '{"urteil":3,"gate":{"x":1},"log":"a"}'].every(s => { const o = A.lesen(s); return !o.gate && Array.isArray(o.log) && !o.lernen && o.schutz.geld; }), 'Kaputter Speicher: sichere Grundwerte');
  ok(!A.codeOk('123456') && !A.codeOk('111111') && !A.codeOk('12345') && A.codeOk('493817'), 'Schwache Codes werden abgelehnt');
  const gate = await A.codeSetzen('493817');
  ok(!JSON.stringify(gate).includes('493817'), 'Code steht nicht im Speicher');
  ok((await A.codePruefen(gate, '493817')).ok, 'Richtiger Code');
  const t0 = Date.now(); let l; for (let k = 0; k < 5; k++) l = await A.codePruefen(gate, '000000', t0);
  ok(!l.ok && l.warte === 60, 'Nach 5 Fehlversuchen 60 Sekunden Pause');
  ok(!(await A.codePruefen(gate, '493817', t0 + 1000)).ok, 'In der Pause hilft auch der richtige Code nicht');
  ok((await A.codePruefen(gate, '493817', t0 + 61000)).ok && gate.falsch === 0, 'Danach geht es wieder');

  // Face-ID-Antwort: echte Signaturprüfung mit selbst erzeugtem Schlüssel
  const c = require('crypto'), { publicKey, privateKey } = c.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pass = { id: 'AA==', key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), alg: -7 }, ch = c.randomBytes(32), H = 'app.example', O = 'https://' + H;
  const antwort = (o = {}) => {
    const cd = Buffer.from(JSON.stringify({ type: o.type || 'webauthn.get', challenge: (o.ch || ch).toString('base64url'), origin: o.origin || O }));
    const ad = Buffer.concat([c.createHash('sha256').update(o.host || H).digest(), Buffer.from([o.flags ?? 5, 0, 0, 0, 0])]);
    return { clientDataJSON: cd, authenticatorData: ad, signature: c.sign('sha256', Buffer.concat([ad, c.createHash('sha256').update(cd).digest()]), o.key || privateKey) };
  };
  let gut = true; for (let k = 0; k < 40; k++) gut = gut && await A.antwortPruefen(pass, ch, antwort(), O, H);
  ok(gut, 'Face ID: gültige Antworten werden angenommen (40 Signaturen)');
  const fremd = c.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  for (const [n, o] of [['alte Anfrage', { ch: c.randomBytes(32) }], ['fremde Seite', { origin: 'https://x.example' }], ['fremder Host', { host: 'x' }], ['ohne Gesichtsprüfung', { flags: 1 }], ['fremder Schlüssel', { key: fremd }], ['falscher Typ', { type: 'webauthn.create' }]])
    ok(!(await A.antwortPruefen(pass, ch, antwort(o), O, H)), 'Face ID: ' + n + ' wird abgelehnt');

  // v0.33.0: Jahreszahlungen, doppelte Abos, steigende Kategorien
  const lauf = tx => A.verhalten(tx, now), hat = (l, id) => l.find(y => y.id.startsWith(id)), voll = x('2026-01-02', -5, 'Kiosk');
  const jahr = lauf([voll, x('2026-01-05', -120, 'Hausrat Versicherung')]), jahr2 = lauf([x('2025-01-04', -80, 'Verein'), x('2026-01-05', -80, 'Verein')]);
  ok(hat(jahr, 'jahr:') && hat(jahr2, 'jahr:').sicher === 'hoch', 'Jahreszahlung wird vorher angekündigt');
  ok(!hat(lauf([voll, x('2026-01-05', -120, 'Möbelhaus')]), 'jahr:') && !hat(lauf([x('2026-01-05', -80, 'Verein'), x('2026-06-05', -80, 'Verein')]), 'jahr:'), 'Einmaliger Einkauf oder kurzer Abstand: keine Ankündigung');
  const zwei = (n, t) => [x(plus(now, -t), -10, n), x(plus(now, -t - 30), -10, n)];
  ok(hat(lauf([...zwei('Spotify', 5), ...zwei('Deezer', 8)]), 'doppelt:Musik') && !hat(lauf([...zwei('Netflix', 5), ...zwei('DAZN', 8)]), 'doppelt:'), 'Zwei Musik-Abos fallen auf, zwei Streaming-Abos nicht');
  ok(!hat(lauf([...zwei('Spotify', 5), x(plus(now, -8), -10, 'Deezer')]), 'doppelt:'), 'Neues Abo nur einmal bezahlt: kein Hinweis');
  const mon = (d, b, c) => ({ ...x(d, b, 'Laden ' + d), cat: c }), hoch = [mon('2026-08-20', -10, 'Freizeit'), mon('2026-09-10', -50, 'Freizeit'), mon('2026-10-10', -70, 'Freizeit'), mon('2026-11-10', -100, 'Freizeit')];
  ok(hat(lauf(hoch), 'steigt:Freizeit') && !hat(lauf(hoch.slice(1)), 'steigt:'), 'Steigende Kategorie nur mit drei vollen Monaten');

  // Tageszeit
  const dz = A.leer(); for (let k = 0; k < 4; k++) { A.zeitMerken(dz, 'umsaetze', 8, plus(now, -k * 2)); A.zeitMerken(dz, 'umsaetze', 9, plus(now, -k * 2)); }
  ok(dz.zeit['umsaetze|morgens'].n === 4 && A.zeitSeite(dz, 7, now).seite === 'umsaetze' && !A.zeitSeite(dz, 20, now), 'Seite nach Tageszeit: einmal pro Tag gezählt, ab 4 Tagen');
  ok(!A.zeitSeite(dz, 7, plus(now, 40)) && !A.zeitMerken(dz, 'heute', 8, now) && !A.zeitMerken(dz, 'ki?frage=x', 8, now), 'Altes zählt nicht, Startseite und fremde Adressen auch nicht');

  // Lagebericht
  const lb = { jetzt: '10:00', now, daily: 23.4, rest: 200, light: 'green', termine: [{ t: 'Zahnarzt', von: '14:00' }, { t: 'Früh', von: '08:00' }], ueber: 2, offen: 3, faellig: [{ name: 'Miete', amount: -700, date: now }, { name: 'Gehalt', amount: 2000, date: now }], wichtig: 'Konto wird knapp: 12 €' };
  const ls = A.lagebericht(lb).join(' '), lv = A.lagebericht({ ...lb, verborgen: true }).join(' ');
  ok(/23 €/.test(ls) && /14:00/.test(ls) && !/Früh/.test(ls) && /2 Aufgaben sind überfällig/.test(ls) && /700 €.*Miete/.test(ls) && !/Gehalt/.test(ls), 'Lagebericht: Geld, nächster Termin, Überfälliges, Fälliges');
  ok(!/€|\d{3}/.test(lv) && /eine Zahlung/.test(lv), 'Beträge ausgeblendet: Lagebericht nennt keine');
  ok(/fehlen 50 €/.test(A.lagebericht({ ...lb, rest: -50 })[0]) && /Fixkosten/.test(A.lagebericht({ start: true })[0]) && A.lagebericht({ jetzt: '1', daily: 5, rest: 5, light: 'green' }).length === 2, 'Lagebericht: Minus, Neustart und leerer Tag');

  // Gesprächsmodus
  const viel = A.saetze('**Heute** hast du am 24. Dezember um 14 Uhr einen Termin. Danach z. B. einkaufen! 🙂 Und', 0, false);
  ok(viel.teile.length === 2 && viel.teile[0].endsWith('einen Termin.') && !/[*🙂]/u.test(viel.teile.join()), 'Sätze: Datum und Abkürzung trennen nicht, Zeichen fallen weg');
  ok(A.saetze('**Heute** hast du am 24. Dezember um 14 Uhr einen Termin. Danach z. B. einkaufen! 🙂 Und Schluss.', viel.ab, true).teile.join() === 'Und Schluss.', 'Rest wird am Ende gesprochen, nichts doppelt');
  ok(A.saetze('Liste:\n- Einkaufen\n- Sport', 0, true).teile.join('|') === 'Liste:|Einkaufen|Sport' && !A.saetze('```js\nx\n```', 0, true).teile.length, 'Listen einzeln, Programmtext gar nicht');
  ok([['Ja', 1], ['ja bitte', 1], ['Okay, mach das', 1], ['Nein danke.', -1], ['Okay, was steht morgen an?', 0], ['Ja aber erst morgen', 0], ['Neun Uhr', 0]].every(([t, w]) => A.jaNein(t) === w), 'Ja und Nein nur, wenn der ganze Satz so gemeint ist');
  ok(A.sprachBefehl('Stopp.') === 'ende' && A.sprachBefehl('Okay, das war\'s, danke') === 'ende' && A.sprachBefehl('Moment mal') === 'pause' && A.sprachBefehl('Noch einmal bitte') === 'nochmal' && !A.sprachBefehl('Stopp meine Abos') && !A.sprachBefehl('Was kostet das'), 'Steuerwörter: Ende, Pause, noch einmal');

  // Server-Werkzeug der KI
  const L = await import('../sync/ki-chat/logic.mjs');
  if (L.TOOLS.some(t => t.name === 'erweiterung_vorschlagen')) {
    ok(JSON.stringify(L.sanitizeActions([{ name: 'erweiterung_vorschlagen', input: { titel: ' Tankpreis ', nutzen: 'du tankst oft' } }])) === '[{"art":"erweiterung","titel":"Tankpreis","nutzen":"du tankst oft"}]', 'KI-Werkzeug „Erweiterung vorschlagen“ wird geprüft übernommen');
    ok(L.sanitizeActions([{ name: 'erweiterung_vorschlagen', input: { titel: '' } }]).length === 0, 'Leerer Vorschlag fällt weg');
    ok(L.sanitizeActions([{ name: 'geld_ueberweisen', input: { betrag: 5 } }]).length === 0, 'Unbekannte Werkzeuge (Überweisen) fallen weg');
  } else ok(false, 'KI-Werkzeug „erweiterung_vorschlagen“ fehlt');
  const fs = require('fs'), path = require('path'), doc = fs.readFileSync(path.join(__dirname, '../docs/assistent/KI-PROMPT.md'), 'utf8');
  ok(doc.includes('```text\n' + L.CHAT_SYSTEM + '\n```'), 'docs/assistent/KI-PROMPT.md enthält den aktuellen Prompt wörtlich');
  ok(!/jarvis|iron man/i.test(L.CHAT_SYSTEM), 'Kein fremder Markenname fest im Prompt');
}
(async () => { if (url) await require('./assistent-ui.js')(url, KEY, ok); else await kern(); console.log(fails ? fails + ' FEHLER' : 'Alles ok'); process.exit(fails ? 1 : 0); })().catch(e => { console.error(e); process.exit(1); });
