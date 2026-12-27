/* CentPilot – Selbsttest mit den echten Daten auf diesem Gerät (26.12.2026).
   Öffnet die App in einem Rahmen, rechnet mit einer Kopie nach und fragt die Verbindungen ab. Schreibt selbst nichts in deine Daten.
   Das Ergebnis enthält nur Punkte mit „ok/warn/fehler/aus“ und kurzen Texten: keine Beträge, keine Empfänger, kein Sync-Passwort. */
(() => {
  const testmodus = () => { try { return localStorage.getItem('centpilot.testmodus') === 'an'; } catch (e) { return false; } }; // wie in app.js: Im Testmodus arbeitet die Haupt-App mit der Kopie
  const APPS = { live: { name: 'CentPilot', get key() { return testmodus() ? 'centpilot.dev.v1' : 'moneypilot.v1'; }, pfad: './' }, dev: { name: 'CP Dev', key: 'centpilot.dev.v1', pfad: './dev/' } };
  const SERVER = 'https://hcmuusxtdonazyrupgui.supabase.co/functions/v1/';
  const SEITEN = ['heute', 'planen', 'umsaetze', 'mehr', 'woche', 'ausblick', 'konten', 'vertraege', 'import', 'baukasten', 'ki',
    ...['recurring', 'incomes', 'goals', 'debts', 'statistik', 'pilot', 'assistent', 'categories', 'rules', 'tarif', 'einstellungen', 'verbindungen', 'bank', 'daten', 'kochen', 'fokus', 'gewohnheiten', 'unterwegs', 'profil'].map(x => 'mehr/' + x)];
  const NAME = { heute: 'Heute', planen: 'Planen', umsaetze: 'Umsätze', mehr: 'Mehr', woche: 'Woche', ausblick: 'Ausblick', konten: 'Konten', vertraege: 'Verträge', import: 'Import', baukasten: 'Baukasten', ki: 'KI', 'mehr/recurring': 'Fixkosten', 'mehr/incomes': 'Einnahmen', 'mehr/goals': 'Sparziele', 'mehr/debts': 'Schulden', 'mehr/statistik': 'Statistik', 'mehr/pilot': 'Pilot', 'mehr/assistent': 'Assistent', 'mehr/categories': 'Kategorien', 'mehr/rules': 'Regeln', 'mehr/tarif': 'Mein Tarif', 'mehr/einstellungen': 'Einstellungen', 'mehr/verbindungen': 'Verbindungen', 'mehr/bank': 'Sync & Bank', 'mehr/daten': 'Daten', 'mehr/kochen': 'Kochen', 'mehr/fokus': 'Fokus', 'mehr/gewohnheiten': 'Gewohnheiten', 'mehr/unterwegs': 'Unterwegs', 'mehr/profil': 'Profil' };
  const ZEICHEN = { ok: '<path d="m5 12.5 4.5 4.500L19 7.500"/>', warn: '<path d="M12 7v6M12 17v.2"/><circle cx="12" cy="12" r="9.500"/>', fehler: '<path d="M6 6l12 12M18 6 6 18"/>', aus: '<path d="M6 12h12"/>' };
  const WORT = { ok: 'In Ordnung', warn: 'Ansehen', fehler: 'Fehler', aus: 'Nicht geprüft' };
  const $ = id => document.getElementById(id), warte = ms => new Promise(r => setTimeout(r, ms));
  const TAG = 864e5, STD = 36e5;
  const les = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const zahl = (n, eins, viele) => n + ' ' + (n === 1 ? eins : viele);
  let app = new URLSearchParams(location.search).get('app') === 'dev' ? 'dev' : 'live', punkte = [], version = '', ende = '', laeuft = false;

  const zeigeApp = () => document.querySelectorAll('[data-app]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.app === app)));
  function schritt(t, anteil) { $('schritt').textContent = t; if (anteil !== undefined) $('bal').style.width = Math.round(anteil * 100) + '%'; }
  function punkt(gruppe, id, name, status, text) { punkte.push({ gruppe, id, name, status, text: text || '' }); zeichne(); }
  // Ein Punkt darf den Test nie abbrechen: Wirft die Prüfung, ist das ein Fehler dieses Punktes.
  async function pruefe(gruppe, id, name, fn) { let r; try { r = await fn(); } catch (e) { r = ['fehler', 'Die Prüfung ist abgebrochen: ' + String((e && e.message) || e).replace(/\d[\d.,]*/g, '#').slice(0, 120)]; } punkt(gruppe, id, name, r[0], r[1]); }
  function zeichne() {
    const box = $('liste'); box.textContent = '';
    [...new Set(punkte.map(p => p.gruppe))].forEach(g => {
      const k = document.createElement('div'), h = document.createElement('h2'), ul = document.createElement('ul'); k.className = 'karte'; k.style.gap = '4px'; h.textContent = g; k.append(h, ul);
      punkte.filter(p => p.gruppe === g).forEach(p => {
        const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); li.className = p.status; li.dataset.id = p.id;
        li.innerHTML = `<svg viewBox="0 0 24 24" role="img" aria-label="${WORT[p.status]}">${ZEICHEN[p.status]}</svg>`; b.textContent = p.name; s.textContent = p.text; li.append(b); if (p.text) li.append(s); ul.append(li);
      });
      box.append(k);
    });
  }

  async function oeffne() {
    const f = $('app'), A = APPS[app], start = Date.now(), fehler = [];
    f.src = 'about:blank'; await warte(50);
    const geladen = new Promise((ok, nein) => { f.addEventListener('load', ok, { once: true }); setTimeout(() => nein(new Error('CentPilot lädt nicht')), 20000); });
    f.src = A.pfad + '#heute'; await geladen;
    const w = f.contentWindow, d = w.document;
    if (!w.document.getElementById('view')) throw new Error(d.querySelector('.maint') ? 'Gerade ist der Wartungs-Hinweis an' : 'CentPilot lädt nicht');
    w.addEventListener('error', e => fehler.push(String(e.message || ''))); w.addEventListener('unhandledrejection', e => fehler.push(String((e.reason && e.reason.message) || e.reason || '')));
    for (let i = 0; i < 100 && !d.getElementById('view').childElementCount; i++) await warte(100);
    const dauer = Date.now() - start;
    if (d.documentElement.classList.contains('gesperrt')) { schritt('CentPilot ist gesperrt. Bitte einmal im Handy-Bild entsperren.'); for (let i = 0; i < 600 && d.documentElement.classList.contains('gesperrt'); i++) await warte(200); if (d.documentElement.classList.contains('gesperrt')) throw new Error('CentPilot wurde nicht entsperrt'); }
    return { w, d, dauer, start, fehler };
  }

  async function frage(MP, token, funktion, body) { // nur lesende Status-Abfragen
    const kopf = async alt => ({ 'content-type': 'application/json', ...(alt ? { 'x-mp-token': token } : { 'x-mp-auth': await MP.authCode(token) }) });
    let r = await fetch(SERVER + funktion, { method: 'POST', headers: await kopf(false), body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (r.status === 401) r = await fetch(SERVER + funktion, { method: 'POST', headers: await kopf(true), body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const d = await r.json().catch(() => ({})); if (!r.ok || d.ok === false) throw new Error('Server antwortet mit ' + r.status); return d;
  }
  const inTagen = iso => Math.floor((Date.parse(iso) - Date.now()) / TAG);

  async function testen() {
    if (laeuft) return; laeuft = true; punkte = []; zeichne(); $('fertig').hidden = true; $('lauf').hidden = false; $('los').disabled = true;
    const A = APPS[app], K = A.key; let vorher = les(K);
    try {
      if (!vorher || vorher.welcome || vorher.demo) { punkt('Deine Daten', 'daten', 'Daten auf diesem Gerät', 'fehler', `In ${A.name} liegen hier keine echten Daten. Öffne CentPilot auf diesem Gerät und trag unter Mehr → Sync & Bank dein Sync-Passwort ein.`); return; }
      schritt('CentPilot wird geöffnet …', .04); $('handy').hidden = false;
      let R; try { R = await oeffne(); } catch (e) { punkt('Alle Seiten', 'start', 'CentPilot startet', 'fehler', e.message + '.'); return; }
      const { w, d } = R, MP = w.eval('MP');
      version = ((d.querySelector('script[src*="app.js"]') || {}).src || '').split('v=')[1] || '';
      schritt('Verbindungen werden abgefragt …', .1);
      const token = vorher.sync && vorher.sync.token;
      if (token) for (let i = 0; i < 60; i++) { const s = les(K) || {}; if (s.cloudErr || (s.cloudAt || 0) >= R.start) break; await warte(200); } // der Abgleich beim Öffnen läuft von selbst
      await warte(600);

      /* ---------- Verbindungen ---------- */
      const G1 = 'Verbindungen', S1 = les(K) || vorher;
      await pruefe(G1, 'sync', 'Abgleich zwischen PC und iPhone', () => !token ? ['aus', 'Auf diesem Gerät ist kein Sync-Passwort eingetragen.'] : S1.cloudErr ? ['fehler', 'Der letzte Abgleich hat nicht geklappt.'] : (S1.cloudAt || 0) >= R.start - 60e3 ? ['ok', 'Gerade eben abgeglichen.'] : ['warn', 'Beim Öffnen kam keine Antwort vom Server.']);
      let banken = null;
      if (token) try { banken = (await frage(MP, token, 'mp-sync/status', {})).banks || []; } catch (e) { banken = null; }
      if (token && !banken) punkt(G1, 'bank', 'Banken', 'fehler', 'Der Bank-Server antwortet nicht.');
      else if (!token || !banken.length) punkt(G1, 'bank', 'Banken', 'aus', 'Keine Bank verbunden.');
      else for (const b of banken) await pruefe(G1, 'bank-' + String(b.bank || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24), String(b.bank || 'Bank').slice(0, 40), () => {
        const frei = b.valid_until ? inTagen(b.valid_until) : null, alt = b.last_sync ? (Date.now() - Date.parse(b.last_sync)) / STD : Infinity;
        if (frei !== null && frei < 0) return ['fehler', 'Die Freigabe ist abgelaufen. Verbinde die Bank neu.'];
        if (b.last_error) return ['fehler', 'Der letzte Abruf hat nicht geklappt.'];
        if (alt > 26) return ['warn', alt === Infinity ? 'Noch nie abgerufen.' : `Letzter Abruf vor ${Math.round(alt / 24)} Tagen.`];
        return [frei !== null && frei < 14 ? 'warn' : 'ok', `Abruf vor ${Math.max(1, Math.round(alt))} Std` + (frei === null ? '.' : `, Freigabe noch ${zahl(frei, 'Tag', 'Tage')}.`)];
      });
      const salden = les(K + '.salden');
      await pruefe(G1, 'guthaben', 'Guthaben von der Bank', () => {
        if (!token || !banken || !banken.length) return ['aus', 'Keine Bank verbunden.']; if (!salden || !(salden.accounts || []).length) return ['warn', 'Es gibt noch keinen Stand. Öffne „Konten“ und tippe auf „Aktualisieren“.'];
        const t = salden.accounts.map(a => Date.parse(a.asOf)).filter(Number.isFinite), alt = t.length ? (Date.now() - Math.min(...t)) / STD : Infinity;
        const hinweise = w.saldenHinweise ? w.saldenHinweise(salden) : (salden.errors || []).map(e => ({ bank: String(e).split(':')[0], grund: 'fehler', text: 'Die Bank hat keinen neuen Stand geliefert.' })); // ältere App noch im Zwischenspeicher
        const ernst = hinweise.find(h => h.grund !== 'limit'), limit = hinweise.find(h => h.grund === 'limit'), nenne = h => `${h.bank.slice(0, 40)}: ${h.text}`;
        if (ernst) return ['warn', nenne(ernst)];
        if (w.saldenOhne(salden).length || alt > 36 || (limit && limit.offen)) return ['warn', limit ? nenne(limit) : 'Der älteste Stand ist über einen Tag alt.'];
        return ['ok', limit ? nenne(limit) : `${zahl(salden.accounts.length, 'Konto', 'Konten')} mit frischem Stand.`]; // Limit erreicht, letzter Stand noch frisch und keine neuen Umsätze: geht von selbst vorbei
      });
      let google = null, gFehler = false; if (token) try { google = await frage(MP, token, 'gcal', { op: 'status' }); } catch (e) { gFehler = true; }
      const teil = (id, name, x) => pruefe(G1, id, name, () => { if (!token) return ['aus', 'Braucht den Abgleich.']; if (gFehler) return ['fehler', 'Der Server antwortet nicht.']; if (!x || !x.verbunden) return x && x.abgelaufen ? ['fehler', 'Die Anmeldung ist abgelaufen. Melde Google neu an.'] : ['aus', 'Nicht verbunden.']; const t = x.bis ? inTagen(x.bis) : null; return t === null ? ['ok', 'Verbunden.'] : t < 2 ? ['warn', t < 0 ? 'Die Anmeldung ist abgelaufen.' : 'Die Anmeldung endet in weniger als 2 Tagen.'] : ['ok', `Verbunden, Anmeldung noch ${zahl(t, 'Tag', 'Tage')}.`]; });
      const kto = (google && google.konto) || {}; await teil('kalender', 'Google Kalender', kto.kalender || (google && { verbunden: google.connected, abgelaufen: google.abgelaufen, bis: google.bis })); await teil('postfach', 'Gmail-Postfach', kto.postfach);
      await pruefe(G1, 'ki', 'KI-Chat', async () => { if (!token) return ['aus', 'Braucht den Abgleich.']; const k = await frage(MP, token, 'ki-chat', { check: true }); return k.ready ? ['ok', 'Bereit. Der Test stellt keine Frage und kostet nichts.'] : ['warn', 'Die KI ist gerade nicht bereit.']; });

      /* ---------- Daten ---------- */
      schritt('Daten werden geprüft …', .25);
      const G2 = 'Deine Daten', S = les(K) || vorher, kopie = () => JSON.parse(JSON.stringify(S)), bank = typeof w.saldenStand === 'function' ? w.saldenStand() : null;
      let C = null;
      await pruefe(G2, 'lesbar', 'Buchungen sind lesbar', () => { const tx = Array.isArray(S.tx) ? S.tx : null; if (!tx) return ['fehler', 'Die Liste der Buchungen fehlt.']; if (!tx.length) return ['warn', 'Es gibt noch keine Buchungen.']; const kaputt = tx.filter(t => !/^\d{4}-\d\d-\d\d$/.test(t.date || '') || !Number.isFinite(+t.amount)).length; return kaputt ? ['fehler', `${zahl(kaputt, 'Buchung hat', 'Buchungen haben')} kein gültiges Datum oder keinen Betrag.`] : ['ok', 'Jede hat Datum und Betrag.']; });
      await pruefe(G2, 'doppelt', 'Keine doppelten Bank-Buchungen', () => { const ids = (S.tx || []).map(t => t.bankId).filter(Boolean), n = ids.length - new Set(ids).size; return n ? ['fehler', `${zahl(n, 'Buchung ist', 'Buchungen sind')} doppelt gespeichert.`] : ['ok', '']; });
      await pruefe('Rechnen', 'rechnen', 'CentPilot rechnet ohne Fehler', () => { C = MP.compute(kopie(), undefined, bank); const f = [C.rest, C.daily, C.konto && C.konto.stand, C.daysLeft].filter(x => !Number.isFinite(x)).length; return f ? ['fehler', 'Eine Zahl auf „Heute“ ist ungültig.'] : ['ok', '']; });
      if (C) {
        await pruefe(G2, 'frisch', 'Buchungen sind aktuell', () => C.daysSinceTx > 7 ? ['warn', `Die neueste Buchung ist ${C.daysSinceTx > 900 ? 'nicht vorhanden' : C.daysSinceTx + ' Tage alt'}.`] : ['ok', '']);
        await pruefe(G2, 'kategorien', 'Kategorien sind zugeordnet', () => { const n = C.uncategorized, g = MP.offenGruende ? MP.offenGruende(C) : {}, warum = [[g.laden, 'unbekannte Namen'], [g.person, 'an Personen'], [g.dienst, 'PayPal & Co.'], [g.zweck, 'ohne Empfänger']].filter(x => x[0]).map(x => x.join(' ')).join(', '); const neu = MP.offenSeit ? MP.offenSeit(C, 90) : 0, wo = K === APPS.dev.key ? 'Test-Kopie: ' : ''; return n > 15 ? ['warn', `${wo}${n} Buchungen ohne Kategorie, ${neu} jünger als 90 Tage${warum && ` (${warum})`}. Siehe Umsätze, Hinweise.`] : ['ok', n ? `${wo}${zahl(n, 'Buchung ist', 'Buchungen sind')} noch offen.` : '']; });
        await pruefe(G2, 'fixkosten', 'Fixkosten sind eingetragen', () => (S.recurring || []).some(r => r.name && +r.amount) ? ['ok', ''] : ['warn', 'Ohne Fixkosten sind Tagesbudget und Kaufcheck zu großzügig.']);
        await pruefe('Rechnen', 'kontostand', 'Kontostand auf „Heute“ = Summe deiner Konten', () => {
          if (!bank) return ['aus', 'Es gibt gerade keinen vollständigen Stand von der Bank.'];
          const jetzt = les(K + '.salden') || salden, summe = (jetzt.accounts || []).filter(a => a.currency === 'EUR').reduce((x, a) => x + (+a.amount || 0), 0), el = d.querySelector('#view .hero-konto b'); // Stand frisch lesen: Die App kann ihn gerade erneuert haben
          if (Math.abs(MP.compute(les(K), undefined, w.saldenStand()).konto.stand - summe) > .011) return ['fehler', 'CentPilot rechnet mit einer anderen Summe.'];
          if (!el) return ['ok', 'Gerechnet stimmt es. Auf „Heute“ ist der Kontostand bei dir nicht sichtbar.'];
          const m = el.textContent.replace(/\s/g, '').match(/([-−]?[\d.]+(?:,\d+)?)€/), z = m ? parseFloat(m[1].replace('−', '-').replace(/\./g, '').replace(',', '.')) : NaN;
          if (!m) return ['ok', 'Gerechnet stimmt es. Auf „Heute“ sind deine Beträge verborgen.'];
          return Math.abs(z - summe) <= 1 ? ['ok', ''] : ['fehler', 'Auf „Heute“ steht eine andere Zahl als bei „Konten“.'];
        });
        await pruefe('Rechnen', 'kaufcheck', 'Kaufcheck antwortet sinnvoll', () => { const gross = MP.buyCheck(C, Math.max(1e6, Math.abs(C.rest) * 10)), klein = MP.buyCheck(C, .01); if (!gross || !klein) return ['fehler', 'Der Kaufcheck gibt keine Antwort.']; if (gross.verdict !== 'nein') return ['fehler', 'Bei einem riesigen Preis kommt kein „Nein“.']; return C.rest > C.buffer + 1 && klein.verdict === 'nein' ? ['fehler', 'Bei einem Cent kommt „Nein“, obwohl Geld übrig ist.'] : ['ok', 'Mit sehr kleinem und sehr großem Preis geprobt.']; });
        await pruefe('Rechnen', 'ausgabe', 'Neue Ausgabe zählt sofort', () => { const s = kopie(); s.tx.push({ id: 'selbsttest', date: C.now, amount: -10, payee: 'Selbsttest', purpose: '', ownCat: 'Freizeit', ownRef: '', note: '' }); const n = MP.compute(s, undefined, bank), ab = Math.round((C.rest - n.rest) * 100) / 100; return ab === 10 ? ['ok', 'Mit einer Kopie geprobt, gespeichert wurde nichts.'] : ['fehler', 'Eine Probe-Ausgabe ändert den Rest des Monats nicht richtig.']; });
        await pruefe('Rechnen', 'verschluesselung', 'Abgleich verliert nichts', async () => { const teil = MP.sharedPart(kopie()), pw = 'probe-' + w.crypto.randomUUID(), zu = await MP.seal(teil, pw), auf = await MP.unseal(zu, pw), text = JSON.stringify(zu); if (JSON.stringify(auf) !== JSON.stringify(teil)) return ['fehler', 'Nach dem Entschlüsseln fehlt etwas.']; if (/"tx"|"payee"/.test(text)) return ['fehler', 'Die Daten sind nicht richtig verschlüsselt.']; const m = MP.mergeState(JSON.parse(JSON.stringify(teil)), JSON.parse(JSON.stringify(teil))), weg = ['tx', 'recurring', 'incomes', 'debts', 'goals'].find(k => (m[k] || []).length !== (teil[k] || []).length); return weg ? ['fehler', 'Beim Zusammenführen ändert sich die Zahl der Einträge.'] : ['ok', 'Verschlüsselt, entschlüsselt und verglichen.']; });
      }

      /* ---------- Alle Seiten ---------- */
      const G3 = 'Alle Seiten', kaputt = [], breit = [], P = w.Storage.prototype, setItem = P.setItem, stand0 = les(K);
      P.setItem = function (k, v) { if (/\.(nutzung|zuletzt|gesehen|assistent)$/.test(k)) return; return setItem.call(this, k, v); }; // Der Rundgang soll nicht als deine Nutzung zählen
      R.fehler.length = 0; const start0 = (les(K + '.fehler') || []).filter(x => x.v === version && Date.now() - Date.parse(x.at + 'Z') < 7 * TAG).length;
      const basis = w.location.href.split('#')[0], gehe = async s => { w.location.replace(basis + '#' + s); await warte(260); }; // volle Adresse: „#…“ allein würde diese Test-Seite in den Rahmen laden
      const inhalt = {}, zuBreit = () => d.documentElement.scrollWidth > w.innerWidth + 1;
      try { for (let i = 0; i < SEITEN.length; i++) {
        const s = SEITEN[i]; schritt('Seite „' + NAME[s] + '“ wird geöffnet …', .4 + .55 * i / SEITEN.length);
        const n = R.fehler.length; await gehe(s); if (w.document !== d) throw new Error('CentPilot wurde beim Seitenwechsel neu geladen');
        const v = d.getElementById('view'); inhalt[s] = v ? v.textContent.replace(/\s+/g, ' ').trim() : ''; const doppelt = i && Object.keys(inhalt).find(x => x !== s && inhalt[x] === inhalt[s]); // gleicher Inhalt wie eine andere Seite = die Seite gibt es nicht (mehr)
        if (doppelt || !v || !v.childElementCount || v.dataset.err || /Diese Seite konnte nicht angezeigt werden|konnte nicht (starten|berechnet werden)/i.test(v.textContent) || R.fehler.length > n) kaputt.push(NAME[s]);
        else if (zuBreit()) { await warte(700); if (zuBreit()) breit.push(NAME[s]); } // zweiter Blick: Beim Seitenwechsel schiebt sich die Seite kurz herein
      } await gehe('heute'); } finally { P.setItem = setItem; }
      punkt(G3, 'seiten', `Alle ${SEITEN.length} Seiten öffnen sich`, kaputt.length ? 'fehler' : 'ok', kaputt.length ? 'Probleme bei: ' + kaputt.join(', ') + '.' : 'Mit deinen echten Daten geöffnet.');
      punkt(G3, 'handy', 'Passt auf den Handy-Bildschirm', breit.length ? 'warn' : 'ok', breit.length ? 'Zu breit: ' + breit.join(', ') + '.' : '');
      punkt(G3, 'tempo', 'CentPilot startet schnell', R.dauer > 4000 ? 'warn' : 'ok', `Offen nach ${(R.dauer / 1000).toFixed(1).replace('.', ',')} Sekunden.`);
      await pruefe(G3, 'protokoll', 'Fehlerprotokoll der letzten 7 Tage', () => start0 ? ['warn', `${zahl(start0, 'technischer Fehler', 'technische Fehler')} in dieser Version. Details unter Mehr → Daten.`] : ['ok', 'Keine technischen Fehler in dieser Version.']);
      await pruefe(G3, 'version', 'Neueste Version', async () => { const t = await (await fetch(A.pfad + 'index.html', { cache: 'no-store' })).text(), neu = (t.match(/app\.js\?v=([\w.-]+)/) || [])[1]; return neu && neu !== version ? ['warn', `Hier läuft ${version}, online ist ${neu}. Lade CentPilot einmal neu.`] : ['ok', 'Version ' + version + '.']; });
      await pruefe(G3, 'speicher', 'Platz im Browser-Speicher', () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } const p = Math.round(n / 5.2e6 * 100); return p > 80 ? ['warn', `${p} % belegt. Leg ein Backup an (Mehr → Daten).`] : ['ok', `${Math.max(1, p)} % belegt.`]; });
      await pruefe(G3, 'unveraendert', 'Der Test hat nichts verändert', () => { const nach = les(K), kern = x => { const o = MP.sharedPart(x); delete o.mt; return JSON.stringify(o); }; return kern(stand0) === kern(nach) ? ['ok', ''] : nach.cloudVer !== stand0.cloudVer || (nach.tx || []).length !== (stand0.tx || []).length ? ['ok', 'Nebenbei kam ein normaler Abgleich an.'] : ['warn', 'Beim Öffnen der Seiten hat CentPilot etwas gespeichert.']; });
    } catch (e) { punkt('Alle Seiten', 'abbruch', 'Der Test ist nicht bis zum Ende gelaufen', 'fehler', String((e && e.message) || e).slice(0, 140) + '.');
    } finally {
      ende = new Date().toISOString(); schritt('Fertig.', 1); $('lauf').hidden = true; $('app').src = 'about:blank'; $('handy').hidden = true; $('los').disabled = false; $('los').textContent = 'Noch einmal testen'; $('los').classList.add('z'); laeuft = false;
      const f = punkte.filter(p => p.status === 'fehler').length, a = punkte.filter(p => p.status === 'warn').length, o = punkte.filter(p => p.status === 'ok').length;
      $('erg').textContent = f ? `${zahl(f, 'Fehler', 'Fehler')} gefunden, ${o} von ${punkte.length} Punkten in Ordnung.` : a ? `Es läuft. ${zahl(a, 'Punkt solltest', 'Punkte solltest')} du dir ansehen.` : `Alles in Ordnung, ${o} Punkte geprüft.`;
      $('fertig').hidden = false; $('kopst').textContent = 'Kopiert wird „geht“ oder „geht nicht“ je Punkt, dazu Anzahlen. Keine Beträge, keine Namen.';
    }
  }

  function ergebnis() { // CPT1.<base64 von JSON>: a=App, v=Version, z=Ende des Tests, g=Gerät, p=[[id, gruppe, name, status, text]]
    const u = navigator.userAgent, g = /iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : 'PC';
    const j = JSON.stringify({ a: app, v: version, z: ende || new Date().toISOString(), g, p: punkte.map(p => [p.id, p.gruppe, p.name, p.status, p.text.slice(0, 200)]) });
    return 'CPT1.' + btoa(String.fromCharCode(...new TextEncoder().encode(j)));
  }
  async function kopieren() {
    const t = ergebnis(); let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) { const f = document.createElement('textarea'); f.value = t; f.readOnly = true; f.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(f); f.select(); try { ok = document.execCommand('copy'); } catch (x) { /* unten melden */ } f.remove(); }
    $('kopst').textContent = ok ? 'Kopiert. Geh zurück in die Firmen-App, Bereich „Testen“, und tippe auf „Ergebnis einfügen“.' : 'Kopieren geht hier nicht. Mach ein Bildschirmfoto vom Ergebnis.';
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-app]'); if (b && !laeuft) { app = b.dataset.app; zeigeApp(); } });
  $('los').addEventListener('click', testen); $('kopie').addEventListener('click', kopieren);
  zeigeApp(); window.CP_SELBSTTEST = { ergebnis: () => ergebnis(), punkte: () => punkte.slice() };
})();
