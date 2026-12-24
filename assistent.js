// CentPilot Assistent-Kern (24.12.2026): Zahlungsverhalten lernen, Erweiterungen vorschlagen, Freigabe per Face ID oder Code.
// Ohne Oberfläche und ohne Netz. Läuft im Browser (<script>, globalThis.CPA) und in Node (require) für Tests.
//
// Grundsätze: Alles wird auf dem Gerät gerechnet. Jede Erkenntnis nennt ihre Grundlage (Zeitraum, Anzahl).
// „Stimmt nicht“ macht die Regel strenger, „Kein Interesse“ kommt nie wieder. Nichts wird bezahlt, nichts ändert sich von selbst.
(function (root) {
  'use strict';
  const TAG = 864e5;
  const ms = d => Date.parse(d + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const plus = (d, n) => iso(ms(d) + n * TAG);
  const diff = (a, b) => Math.round((ms(b) - ms(a)) / TAG);
  const eur = n => Math.round(n).toLocaleString('de-DE') + ' €';
  const eur2 = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const summe = l => l.reduce((a, t) => a - t.amount, 0);
  const median = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const haendler = t => String(t.payee || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const nachHaendler = l => { const g = new Map(); l.forEach(t => { const k = haendler(t); if (k) (g.get(k) || g.set(k, []).get(k)).push(t); }); return g; };

  // ---------- Zustand (nur auf dem Gerät) ----------
  const SCHUTZ_ARTEN = ['geld', 'loeschen', 'aendern', 'mail', 'anlegen'];
  function leer() {
    return { v: 1, name: '', lernen: false, muster: false, urteil: {}, strenge: {}, erw: {}, wuensche: [], log: [],
      schutz: { geld: true, loeschen: true, aendern: true, mail: true, anlegen: false }, gate: null };
  }
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  function lesen(roh) {
    const l = leer(); let d; try { d = obj(JSON.parse(roh || 'null')); } catch (e) { d = {}; }
    const s = obj(d.schutz), g = obj(d.gate);
    return { ...l, name: String(d.name || '').slice(0, 24), lernen: d.lernen === true, muster: d.muster === true,
      urteil: obj(d.urteil), strenge: obj(d.strenge), erw: obj(d.erw),
      wuensche: Array.isArray(d.wuensche) ? d.wuensche.filter(w => w && typeof w.t === 'string').slice(0, 30) : [],
      log: Array.isArray(d.log) ? d.log.slice(0, 50) : [],
      schutz: Object.fromEntries(SCHUTZ_ARTEN.map(k => [k, typeof s[k] === 'boolean' ? s[k] : l.schutz[k]])),
      gate: g.salt && g.hash ? g : null };
  }

  // ---------- Zahlungsverhalten ----------
  // tx: [{date, amount, payee, purpose, cat, transfer, ref}], ref = gehört zu Fixkosten. strenge: {art: Anzahl „stimmt nicht“}
  function verhalten(tx, now, strenge) {
    strenge = strenge || {};
    const f = art => 1 + 0.25 * Math.min(4, strenge[art] || 0);
    const out = [], add = (art, id, t, s, basis, sicher, href) => out.push({ art, id, t, s, basis, sicher, href });
    const alle = (tx || []).filter(t => t && t.date && t.date <= now && !t.transfer);
    const aus = alle.filter(t => t.amount < 0), alltag = aus.filter(t => !t.ref);
    const sicher = (n, tage) => n >= 40 && tage >= 80 ? 'hoch' : 'mittel';

    // 1) Nach dem Geldeingang: mehr Alltagsausgaben pro Tag als sonst?
    const seit = plus(now, -200), monate = new Map();
    alle.filter(t => t.amount >= 300 && t.date >= seit).forEach(t => { const m = t.date.slice(0, 7), b = monate.get(m); if (!b || t.amount > b.amount) monate.set(m, t); });
    const eing = [...monate.values()].map(t => t.date).filter(d => diff(d, now) >= 5).sort();
    if (eing.length >= 2) {
      const start = eing[0], l = alltag.filter(t => t.date >= start), nah = new Set(); eing.forEach(d => { for (let i = 0; i < 5; i++) nah.add(plus(d, i)); });
      const tage = diff(start, now) + 1, rest = tage - nah.size;
      if (l.length >= 20 && rest >= 20) {
        const a = summe(l.filter(t => nah.has(t.date))) / nah.size, b = summe(l.filter(t => !nah.has(t.date))) / rest;
        if (b > 0 && a / b >= 1.5 * f('eingang') && a - b >= 5) add('eingang', 'eingang', `Nach dem Geldeingang gibst du mehr aus`,
          `In den ersten 5 Tagen im Schnitt ${eur(a)} pro Tag, danach ${eur(b)}.`, `${l.length} Alltagsausgaben, ${eing.length} Geldeingänge seit ${start.split('-').reverse().join('.')}`, sicher(l.length, tage), '#heute');
      }
    }
    // 2) Wochenende gegen Werktage (letzte 90 Tage, ab der ersten Buchung)
    const l90 = alltag.filter(t => t.date >= plus(now, -89));
    if (l90.length >= 20) {
      const start = l90.reduce((a, t) => t.date < a ? t.date : a, now), tage = diff(start, now) + 1, we = d => [0, 6].includes(new Date(ms(d)).getUTCDay());
      let nWe = 0; for (let i = 0; i < tage; i++) if (we(plus(start, i))) nWe++;
      if (tage >= 28) {
        const a = summe(l90.filter(t => we(t.date))) / nWe, b = summe(l90.filter(t => !we(t.date))) / (tage - nWe);
        if (b > 0 && a / b >= 1.4 * f('wochenende') && a - b >= 5) add('wochenende', 'wochenende', 'Am Wochenende wird es teurer',
          `Samstag und Sonntag im Schnitt ${eur(a)} pro Tag, unter der Woche ${eur(b)}. Gezählt wird der Buchungstag.`, `${l90.length} Alltagsausgaben in ${tage} Tagen`, sicher(l90.length, tage), '#umsaetze');
      }
    }
    // 3) Viele kleine Beträge
    const klein = alltag.filter(t => t.date >= plus(now, -29) && -t.amount < 10);
    if (klein.length >= 12 * f('klein')) add('klein', 'klein', `${klein.length} kleine Ausgaben, zusammen ${eur(summe(klein))}`,
      'Beträge unter 10 € fallen einzeln kaum auf.', 'letzte 30 Tage', 'hoch', '#umsaetze');
    // 4) Gebühren durch verspätete oder geplatzte Zahlungen
    const geb = aus.filter(t => t.date >= plus(now, -180) && /mahn(geb|ung|kosten)|r(ü|ue)cklast|verzugs|inkasso|(ü|ue)berziehung|dispozins|sollzins/i.test((t.payee || '') + ' ' + (t.purpose || '')));
    if (geb.length >= 1 + (strenge.gebuehr || 0)) add('gebuehr', 'gebuehr', `Gebühren und Mahnkosten: ${eur2(summe(geb))}`,
      'Im Ausblick siehst du vorher, wann es knapp wird.', `${geb.length} ${geb.length === 1 ? 'Buchung' : 'Buchungen'} in 180 Tagen, am Text erkannt`, 'mittel', '#ausblick');
    // 5) Regelmäßige Zahlung ist teurer geworden
    nachHaendler(aus.filter(t => t.date >= plus(now, -400))).forEach((l, k) => {
      if (l.length < 4) return; l = [...l].sort((a, b) => a.date < b.date ? -1 : 1);
      const abst = l.slice(1).map((t, i) => diff(l[i].date, t.date)); if (!abst.every(x => x >= 24 && x <= 37)) return;
      const letzte = -l[l.length - 1].amount, vor = l.slice(0, -1).map(t => -t.amount), m = median(vor);
      if (diff(l[l.length - 1].date, now) > 45 || Math.max(...vor) - Math.min(...vor) > m * 0.02) return;
      if (letzte > m * 1.02 && letzte - m >= 0.5) add('preis', 'preis:' + k + ':' + letzte.toFixed(2), `${l[0].payee}: teurer geworden`,
        `Zuletzt ${eur2(letzte)} statt ${eur2(m)}. Das sind ${eur2((letzte - m) * 12)} mehr im Jahr.`, `${l.length} Abbuchungen im Monatsabstand`, 'hoch', '#mehr/recurring');
    });
    // 6) Bei einem Händler deutlich mehr als vorher (30 Tage gegen die 60 davor)
    const h = []; const g30 = nachHaendler(alltag.filter(t => t.date >= plus(now, -29))), g60 = nachHaendler(alltag.filter(t => t.date >= plus(now, -89) && t.date < plus(now, -29)));
    g30.forEach((l, k) => {
      const v = g60.get(k); if (l.length < 4 || !v || v.length < 3) return;
      const a = summe(l), b = summe(v) / 2; if (a >= 40 && a / b >= 1.5 * f('haendler')) h.push([a - b, k, l, a, b]);
    });
    h.sort((x, y) => y[0] - x[0]).slice(0, 2).forEach(([, k, l, a, b]) => add('haendler', 'haendler:' + k, `${l[0].payee}: mehr als sonst`,
      `${eur(a)} in den letzten 30 Tagen, davor ${eur(b)} pro 30 Tage.`, `${l.length} Einkäufe in 30 Tagen`, 'mittel', '#umsaetze'));
    return out;
  }
  // „stimmt nicht“ blendet 90 Tage aus und macht die Regel strenger, „stimmt“ bleibt bestätigt
  function sichtbar(liste, d, now) { return liste.filter(x => { const u = d.urteil[x.id]; return !u || u.w !== 'nein' || diff(u.at, now) >= 90; }); }
  function urteilen(d, x, w, now) {
    const alt = (d.urteil[x.id] || {}).w; d.urteil[x.id] = { w, at: now };
    if (w === 'nein' && alt !== 'nein') d.strenge[x.art] = Math.min(4, (d.strenge[x.art] || 0) + 1);
    if (w === 'ja' && d.strenge[x.art]) d.strenge[x.art]--;
    const k = Object.keys(d.urteil); if (k.length > 100) k.sort((a, b) => d.urteil[a].at < d.urteil[b].at ? -1 : 1).slice(0, k.length - 100).forEach(i => { delete d.urteil[i]; });
    return d;
  }

  // ---------- Erweiterungen: vorhandene Funktionen, die zu den eigenen Daten passen ----------
  // i: {tx, now, cats:[{cat, now, avg}], toepfe:[Namen], fix:[{name, end}], ziele:n, uebrig:€/Monat, genutzt:id=>Anzahl}
  function erweiterungen(i, d) {
    const out = [], add = (id, t, warum, href) => { const e = d.erw[id]; if (e && (e.st !== 'spaeter' || diff(e.at, i.now) < 30)) return; out.push({ id, t, warum, href }); };
    const n = id => (i.genutzt ? i.genutzt(id) : 0);
    const hoch = (i.cats || []).filter(c => c.avg > 20 && c.now > c.avg * 1.3 && !(i.toepfe || []).includes(c.cat) && c.cat !== 'Unkategorisiert').sort((a, b) => (b.now - b.avg) - (a.now - a.avg))[0];
    if (hoch) add('topf:' + hoch.cat, `Budget-Topf für ${hoch.cat}`, `Diesen Monat ${eur(hoch.now)}, sonst im Schnitt ${eur(hoch.avg)}. Ein Limit zeigt dir früh, wann es viel wird.`, '#mehr/categories');
    const ohne = (i.fix || []).filter(x => !x.end).length;
    if (ohne >= 3) add('vertraege', 'Vertragsfristen eintragen', `Bei ${ohne} Fixkosten fehlt das Vertragsende. Mit Datum erinnert dich die App vor der Kündigungsfrist.`, '#vertraege');
    const essen = (i.tx || []).filter(t => t.amount < 0 && !t.transfer && t.date <= i.now && t.date >= plus(i.now, -29) && /restaurant|liefer|essen gehen|gastro|imbiss|lieferando|wolt|uber eats/i.test((t.cat || '') + ' ' + (t.payee || '')));
    if (summe(essen) >= 80 && !n('kochen')) add('kochen', 'Kochideen mit Einkaufsliste', `${eur(summe(essen))} für Restaurant und Lieferdienst in 30 Tagen. Die Kochseite hast du noch nie geöffnet.`, '#mehr/kochen');
    if (!i.ziele && i.uebrig >= 50) add('ziel', 'Erstes Sparziel', `Zuletzt blieben im Schnitt ${eur(i.uebrig)} im Monat übrig. Ein Ziel gibt dem Geld einen Namen.`, '#mehr/goals');
    return out;
  }
  function bauauftrag(w) {
    return `Baue in CentPilot folgende Erweiterung.\n\nIdee: ${w.t}\nWarum: ${w.g || 'vom Nutzer gewünscht'}\n\nVorgaben: Prüfe zuerst, ob es die Funktion schon gibt. Kleinster nützlicher Schritt zuerst. Daten bleiben auf dem Gerät, keine Kosten ohne meine Zustimmung. Tests ergänzen, nur als Draft-PR, nichts mergen. Masterprompt: docs/assistent/KI-PROMPT.md.`;
  }
  // Text für die KI: nur Erkenntnisse als Sätze, keine einzelnen Buchungen. Bestätigtes zuerst, Abgelehntes gar nicht.
  function kontext(liste, d) {
    const z = [...liste].sort((a, b) => ((d.urteil[b.id] || {}).w === 'ja') - ((d.urteil[a.id] || {}).w === 'ja')).slice(0, 5)
      .map(x => `${x.t}: ${x.s} (${x.basis}; ${(d.urteil[x.id] || {}).w === 'ja' ? 'vom Nutzer bestätigt' : 'unbestätigt'})`);
    const nein = Object.keys(d.erw).filter(k => d.erw[k].st === 'nein').slice(0, 8), w = d.wuensche.slice(0, 8).map(x => x.t);
    return (z.length ? '\nGelerntes Zahlungsverhalten: ' + z.join(' | ') : '') + (nein.length ? '\nAbgelehnte Erweiterungen (nicht erneut vorschlagen): ' + nein.join(', ') : '') + (w.length ? '\nSchon auf der Wunschliste: ' + w.join(', ') : '');
  }

  // ---------- Freigabe: Code (Pflicht als Ersatzweg) und Face ID / Touch ID / Windows Hello über WebAuthn ----------
  // Grenze: Die Prüfung läuft auf dem Gerät. Sie schützt, wenn jemand dein entsperrtes Handy in der Hand hat, nicht gegen veränderten Programmcode.
  const cr = () => root.crypto, b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const url64 = s => un64(s.replace(/-/g, '+').replace(/_/g, '/'));
  const RUNDEN = 600000;
  const codeOk = c => /^\d{6}$/.test(c) && !/^(\d)\1{5}$/.test(c) && !'01234567890'.includes(c) && !'09876543210'.includes(c);
  async function ableiten(code, salt, runden) {
    const k = await cr().subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
    return b64(await cr().subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: un64(salt), iterations: runden }, k, 256));
  }
  async function codeSetzen(code) {
    if (!codeOk(code)) throw new Error('Bitte 6 Ziffern, nicht 123456 und nicht sechsmal dieselbe.');
    const salt = b64(cr().getRandomValues(new Uint8Array(16)));
    return { salt, runden: RUNDEN, hash: await ableiten(code, salt, RUNDEN), falsch: 0, bis: 0, pass: null };
  }
  // Ändert gate.falsch / gate.bis; der Aufrufer speichert. Ab 5 Fehlversuchen 1 Minute Pause, dann jeweils doppelt, höchstens 1 Stunde.
  async function codePruefen(gate, code, jetzt) {
    jetzt = jetzt || Date.now();
    if (gate.bis > jetzt) return { ok: false, warte: Math.ceil((gate.bis - jetzt) / 1000) };
    if (await ableiten(String(code), gate.salt, gate.runden) === gate.hash) { gate.falsch = 0; gate.bis = 0; return { ok: true }; }
    gate.falsch = (gate.falsch || 0) + 1;
    if (gate.falsch >= 5) gate.bis = jetzt + Math.min(3600, 60 * 2 ** (gate.falsch - 5)) * 1000;
    return { ok: false, warte: gate.bis > jetzt ? Math.ceil((gate.bis - jetzt) / 1000) : 0 };
  }
  async function faceGeht() {
    try { return !!(root.PublicKeyCredential && root.navigator.credentials && await root.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
  }
  async function faceEinrichten(name) {
    const c = await root.navigator.credentials.create({ publicKey: {
      challenge: cr().getRandomValues(new Uint8Array(32)), rp: { name: 'CentPilot' },
      user: { id: cr().getRandomValues(new Uint8Array(16)), name: 'CentPilot auf diesem Gerät', displayName: name || 'CentPilot' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
    const r = c.response, spki = r.getPublicKey && r.getPublicKey(), alg = r.getPublicKeyAlgorithm && r.getPublicKeyAlgorithm();
    if (!spki || ![-7, -257].includes(alg)) throw new Error('Dieses Gerät liefert keinen prüfbaren Schlüssel. Bitte den Code nutzen.');
    return { id: b64(c.rawId), key: b64(spki), alg };
  }
  function derZuRoh(der) { // ECDSA-Signatur: DER → 64 Byte für WebCrypto
    let p = 2; if (der[0] !== 0x30 || der[1] & 0x80) throw new Error('Signatur');
    const teil = () => { if (der[p] !== 2) throw new Error('Signatur'); const n = der[p + 1]; let v = der.slice(p + 2, p + 2 + n); p += 2 + n; while (v.length > 32 && v[0] === 0) v = v.slice(1); if (v.length > 32) throw new Error('Signatur'); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
    const r = teil(), s = teil(), o = new Uint8Array(64); o.set(r); o.set(s, 32); return o;
  }
  async function facePruefen(pass) {
    const ch = cr().getRandomValues(new Uint8Array(32));
    const c = await root.navigator.credentials.get({ publicKey: { challenge: ch, allowCredentials: [{ type: 'public-key', id: un64(pass.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    return antwortPruefen(pass, ch, c.response, root.location.origin, root.location.hostname);
  }
  async function antwortPruefen(pass, ch, r, origin, host) {
    const cd = new Uint8Array(r.clientDataJSON), ad = new Uint8Array(r.authenticatorData), d = JSON.parse(new TextDecoder().decode(cd));
    if (d.type !== 'webauthn.get' || d.origin !== origin || b64(url64(d.challenge)) !== b64(ch)) return false;
    if (b64(ad.slice(0, 32)) !== b64(await cr().subtle.digest('SHA-256', new TextEncoder().encode(host)))) return false;
    if ((ad[32] & 5) !== 5) return false; // anwesend (1) und per Face ID / Gerätecode geprüft (4)
    const alg = pass.alg === -7 ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await cr().subtle.importKey('spki', un64(pass.key), alg, false, ['verify']);
    const h = new Uint8Array(await cr().subtle.digest('SHA-256', cd)), daten = new Uint8Array(ad.length + 32); daten.set(ad); daten.set(h, ad.length);
    const sig = new Uint8Array(r.signature);
    return cr().subtle.verify(pass.alg === -7 ? { name: 'ECDSA', hash: 'SHA-256' } : alg, key, pass.alg === -7 ? derZuRoh(sig) : sig, daten);
  }

  const CPA = { SCHUTZ_ARTEN, leer, lesen, verhalten, sichtbar, urteilen, erweiterungen, bauauftrag, kontext, codeOk, codeSetzen, codePruefen, faceGeht, faceEinrichten, facePruefen, antwortPruefen };
  root.CPA = CPA;
  if (typeof module !== 'undefined' && module.exports) module.exports = CPA;
})(typeof globalThis !== 'undefined' ? globalThis : this);
