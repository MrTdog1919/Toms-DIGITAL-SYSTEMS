/* CentPilot – Rechenkern (ohne Oberfläche, auch in Node testbar).
   Logik übernommen aus der Excel-Version v0.2:
   - Alle Umsätze mit Vorzeichen (Minus = Ausgabe).
   - Kategorie/Bezug per Regel (erste passende gewinnt), eigene Angabe hat Vorrang.
   - Umsatz mit Bezug schließt den Planposten im selben Monat → keine Doppelzählung.
   - Restbudget = Kontostand Monatsende (gebucht) − offene Fixkosten/Abos − offene Raten. */
const MP = (() => {
  // ---------- Datum (ISO "YYYY-MM-DD", Rechnen in UTC-Tagen) ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const parts = s => s.split('-').map(Number);
  const dayNum = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDayNum = n => { const t = new Date(n * 864e5); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthStart = s => { const [y, m] = parts(s); return iso(y, m, 1); };
  const monthEnd = s => { const [y, m] = parts(s); return iso(y, m, daysInMonth(y, m)); };
  const addMonths = (s, k) => { let [y, m, d] = parts(s); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return iso(y, m, Math.min(d, daysInMonth(y, m))); };
  const monthDiff = (a, b) => { const [ya, ma] = parts(a), [yb, mb] = parts(b); return (ya - yb) * 12 + ma - mb; };
  const localToday = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  const round2 = x => Math.round(x * 100) / 100;

  // ---------- Standarddaten ----------
  const CATS = [
    ['Gehalt', 'in'], ['Prämie', 'in'], ['Erstattung', 'in'], ['Zuschuss', 'in'], ['Nebeneinkunft', 'in'], ['Sonstige Einnahmen', 'in'],
    ['Wohnen', 'out'], ['Energie', 'out'], ['Kommunikation', 'out'], ['Streaming & Abos', 'out', 40],
    ['Versicherung', 'out'], ['Mobilität', 'out', 150], ['Lebensmittel', 'out', 450], ['Drogerie', 'out', 40],
    ['Essen gehen', 'out', 100], ['Freizeit', 'out', 120], ['Shopping', 'out', 100], ['Kleidung', 'out', 80],
    ['Gesundheit', 'out'], ['Kredit & Raten', 'out'], ['Fitness', 'out', null, false], ['Sonstige Ausgaben', 'out'],
    ['Umbuchung', 'transfer'],
  ].map(([name, type, limit = null, active = true]) => ({ name, type, limit, active }));

  const RULES = [
    ['UMBUCHUNG', 'Umbuchung'], ['SPARTOPF', 'Umbuchung'], ['POCKET', 'Umbuchung'], ['VAULT', 'Umbuchung'],
    ['GEHALT', 'Gehalt'], ['LOHN', 'Gehalt'], ['ERSTATTUNG', 'Erstattung'],
    ['PRAEMIE', 'Prämie'], ['PRÄMIE', 'Prämie'], ['BONUS', 'Prämie'], ['ZUSCHUSS', 'Zuschuss'], ['KINDERGELD', 'Zuschuss'], ['WOHNGELD', 'Zuschuss'],
    ['MIETE', 'Wohnen', 'Miete'], ['STROM', 'Energie', 'Strom'], ['MOBILFUNK', 'Kommunikation', 'Handyvertrag'],
    ['KFZ-VERS', 'Versicherung', 'Kfz-Versicherung'], ['DARLEHEN 4711', 'Kredit & Raten', 'Autokredit'],
    ['NETFLIX', 'Streaming & Abos', 'Netflix'], ['AMAZON PRIME', 'Streaming & Abos', 'Amazon Prime'],
    ['SPOTIFY', 'Streaming & Abos'], ['DISNEY', 'Streaming & Abos'], ['RUNDFUNK', 'Wohnen'],
    ['REWE', 'Lebensmittel'], ['EDEKA', 'Lebensmittel'], ['LIDL', 'Lebensmittel'], ['ALDI', 'Lebensmittel'],
    ['KAUFLAND', 'Lebensmittel'], ['NETTO', 'Lebensmittel'], ['PENNY', 'Lebensmittel'],
    ['DM-DROGERIE', 'Drogerie'], ['ROSSMANN', 'Drogerie'], ['ARAL', 'Mobilität'], ['SHELL', 'Mobilität'],
    ['ESSO', 'Mobilität'], ['TOTALENERGIES', 'Mobilität'], ['DB VERTRIEB', 'Mobilität'], ['BVG', 'Mobilität'],
    ['LIEFERANDO', 'Essen gehen'], ['APOTHEKE', 'Gesundheit'], ['AMAZON', 'Shopping'], ['ZALANDO', 'Kleidung'],
  ].map(([word, cat, ref = '']) => ({ word, cat, ref }));

  // Einnahmearten für die Auswahl im Eintragen-Fenster (Kategorie, Symbol, Beschriftung, Beispiel „Von wem?“)
  const INCOME_TYPES = [
    ['Gehalt', '💼', 'Gehalt', 'z. B. Arbeitgeber'], ['Prämie', '🎁', 'Prämie', 'z. B. Weihnachtsgeld, Bonus'],
    ['Erstattung', '↩️', 'Erstattung', 'z. B. Krankenkasse, Rücksendung'], ['Zuschuss', '🤝', 'Zuschuss', 'z. B. Kindergeld, Wohngeld'],
    ['Sonstige Einnahmen', '➕', 'Sonstiges', 'z. B. Verkauf, Geschenk'],
  ];
  // Welche Einnahmeart passt zum gesprochenen/getippten Text? ('' = keine eindeutige)
  function incomeCatFor(text) {
    const t = ' ' + String(text || '').toLowerCase() + ' ';
    if (/(^|\s)(gehalt|lohn|monatsgehalt)(?=\s)/.test(t)) return 'Gehalt';
    if (/(^|\s)(prämie|praemie|bonus|weihnachtsgeld|urlaubsgeld|provision)(?=\s)/.test(t)) return 'Prämie';
    if (/(^|\s)(erstattung|zurück|zurückbekommen|rückzahlung|gutschrift)(?=\s)/.test(t)) return 'Erstattung';
    if (/(^|\s)(zuschuss|kindergeld|wohngeld|bafög|elterngeld)(?=\s)/.test(t)) return 'Zuschuss';
    return '';
  }

  let idc = 0;
  const uid = () => Date.now().toString(36) + (idc++).toString(36) + Math.random().toString(36).slice(2, 6);

  function emptyState() {
    return {
      version: 1,
      // calm/round/confirmDel/undoSec/startTab: Einstellungen (Mehr → Einstellungen). Alte Stände ohne diese Felder bekommen die Standardwerte.
      settings: { startBalance: 0, startDate: '', buffer: 150, testDate: '', calm: false, round: false, confirmDel: true, undoSec: 10, startTab: 'heute' },
      categories: CATS.map(c => ({ ...c })),
      rules: RULES.map(r => ({ ...r })),
      recurring: [], incomes: [], debts: [], tx: [], corrections: [], wishlist: [], goals: [], deleted: {},
    };
  }

  function demoState() {
    const s = emptyState();
    s.settings = { startBalance: 700, startDate: '2026-10-01', buffer: 150, testDate: '2026-11-15' };
    s.recurring = [
      ['Miete', 'Fixkosten', 'Wohnen', 750, 1, '2026-01-01'], ['Strom', 'Fixkosten', 'Energie', 85, 1, '2026-01-28'],
      ['Handyvertrag', 'Fixkosten', 'Kommunikation', 20, 1, '2026-03-15'], ['Kfz-Versicherung', 'Fixkosten', 'Versicherung', 120, 3, '2026-01-01'],
      ['Netflix', 'Abo', 'Streaming & Abos', 13.99, 1, '2026-02-05'], ['Amazon Prime', 'Abo', 'Streaming & Abos', 89.9, 12, '2026-07-10'],
      ['Fitnessstudio', 'Abo', 'Fitness', 29.9, 1, '2026-03-01', '2026-09-30'],
    ].map(([name, type, cat, amount, interval, first, cancelled = '']) => ({ id: uid(), name, type, cat, amount, interval, first, cancelled }));
    s.incomes = [{ id: uid(), name: 'Gehalt', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-10-01', end: '' }];
    s.debts = [
      { id: uid(), name: 'Autokredit', creditor: 'Musterbank (fiktiv)', principal: 3000, firstRate: '2026-10-01', rate: 150 },
      { id: uid(), name: 'Ratenkauf Laptop', creditor: 'Elektro-Shop (fiktiv)', principal: 600, firstRate: '2026-12-15', rate: 50 },
    ];
    s.tx = [
      ['2026-10-01', 'Arbeitgeber Muster GmbH', 'GEHALT 10/2026', 2400], ['2026-10-01', 'Hausverwaltung Beispiel', 'MIETE OKTOBER WHG 3', -750],
      ['2026-10-01', 'Muster Versicherung AG', 'KFZ-VERSICHERUNG Q4', -120], ['2026-10-01', 'Musterbank AG', 'DARLEHEN 4711 RATE 10/2026', -150],
      ['2026-10-03', 'PODWELT GmbH', 'Monatsabo', -10.99], ['2026-10-04', 'REWE Markt GmbH', 'Kartenzahlung', -160],
      ['2026-10-05', 'NETFLIX.COM', 'Netflix Abo', -13.99], ['2026-10-08', 'ARAL Station 123', 'Kartenzahlung', -65],
      ['2026-10-11', 'EDEKA Center', 'Kartenzahlung', -160], ['2026-10-12', 'Modehaus Beispiel', 'Kartenzahlung', -250, 'Kleidung', 'Winterjacke'],
      ['2026-10-15', 'FunkNetz Mobil GmbH', 'MOBILFUNK RECHNUNG 10/2026', -20], ['2026-10-17', '', 'Kino und Essen', -91.01, 'Freizeit', 'Bar bezahlt'],
      ['2026-10-18', 'LIDL Dienstleistung', 'Kartenzahlung', -160], ['2026-10-22', 'SHELL Deutschland', 'Kartenzahlung', -65],
      ['2026-10-25', 'ALDI SUED', 'Kartenzahlung', -160], ['2026-10-28', 'Stadtwerke Beispiel', 'STROM ABSCHLAG 10/2026', -85],
      ['2026-11-01', 'Hausverwaltung Beispiel', 'MIETE NOVEMBER WHG 3', -750], ['2026-11-02', 'Arbeitgeber Muster GmbH', 'GEHALT 11/2026', 2400],
      ['2026-11-03', 'PODWELT GmbH', 'Monatsabo', -10.99], ['2026-11-05', 'NETFLIX.COM', 'Netflix Abo', -13.99],
      ['2026-11-07', 'REWE Markt GmbH', 'Kartenzahlung', -95], ['2026-11-10', 'Krankenkasse Beispiel', 'ERSTATTUNG Brille', 35],
      ['2026-11-10', 'ARAL Station 123', 'Kartenzahlung', -60], ['2026-11-13', 'Buchladen Seitenweise', 'Kartenzahlung', -24.99],
      ['2026-11-14', 'KAUFLAND', 'Kartenzahlung', -85],
    ].map(([date, payee, purpose, amount, ownCat = '', note = '']) => ({ id: uid(), date, payee, purpose, amount, ownCat, ownRef: '', note }));
    s.demo = true;
    return s;
  }

  // ---------- Einsortieren ----------
  function classify(state, t) {
    const hay = ((t.payee || '') + ' ' + (t.purpose || '')).toLowerCase();
    // Einnahme-Regeln (z. B. „BONUS“ → Prämie) gelten nur für Geldeingänge, nie für Ausgaben
    const inSet = new Set((state.categories || []).filter(c => c.type === 'in').map(c => c.name));
    const rule = state.rules.find(r => r.word && hay.includes(r.word.toLowerCase()) && !(t.amount < 0 && inSet.has(r.cat)));
    const cat = t.ownCat || (rule ? rule.cat : (t.amount > 0 ? 'Sonstige Einnahmen' : 'Unkategorisiert'));
    const ref = t.ownRef || (rule && rule.ref) || '';
    return { cat, ref };
  }

  const today = state => state.settings.testDate || localToday();

  // ---------- Umbuchungen ----------
  // Kategorie vom Typ "transfer" (z. B. Umbuchung) oder automatisch erkannt:
  // gleicher Tag, genau entgegengesetzter Betrag, zwei verschiedene eigene Bankkonten.
  function markTransfers(state, tx) {
    const tCats = new Set(state.categories.filter(c => c.type === 'transfer').map(c => c.name));
    const firstT = state.categories.find(c => c.type === 'transfer');
    const open = {};
    tx.forEach(t => {
      if (tCats.has(t.cat)) { t.transfer = true; return; }
      if (t.ownCat || !t.bankId || !firstT || Math.abs(t.amount) < 0.01) return;
      const k = `${t.date}|${Math.abs(t.amount).toFixed(2)}`;
      const list = open[k] || (open[k] = []);
      const i = list.findIndex(o => Math.sign(o.amount) === -Math.sign(t.amount) && (!o.acct || !t.acct || o.acct !== t.acct));
      if (i >= 0) { const o = list.splice(i, 1)[0]; for (const x of [o, t]) { x.transfer = true; x.cat = firstT.name; x.autoTransfer = true; } }
      else list.push(t);
    });
  }

  // ---------- Hauptrechnung ----------
  function compute(state, now = today(state)) {
    const tx = state.tx.filter(t => t.date && Number.isFinite(+t.amount))
      .map(t => ({ ...t, amount: +t.amount, ...classify(state, t) }))
      .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    markTransfers(state, tx);
    const all = tx;
    const btx = tx.filter(t => !t.transfer); // Umbuchungen zählen weder als Ein- noch als Ausgabe
    const cur = monthStart(now);
    const startDay = state.settings.startDate || '0000-00-00';
    const first = state.settings.startDate ? monthStart(state.settings.startDate) : cur;
    const inMonth = (t, s, e) => t.date >= s && t.date <= e;
    const refBooked = (name, s, e) => tx.some(t => t.ref === name && inMonth(t, s, e));
    const debtRest = d => round2(+d.principal + tx.filter(t => t.ref === d.name).reduce((a, t) => a + t.amount, 0));

    const months = [];
    let prevClose = +state.settings.startBalance || 0;
    for (let m = first; m <= cur; m = addMonths(m, 1)) {
      const s = m, e = monthEnd(m);
      const mt = btx.filter(t => inMonth(t, s, e) && t.date >= startDay); // vor dem Stichtag zählt nichts
      const inc = mt.filter(t => t.amount > 0).reduce((a, t) => a + t.amount, 0);
      const exp = -mt.filter(t => t.amount < 0).reduce((a, t) => a + t.amount, 0);
      const refExp = -mt.filter(t => t.amount < 0 && t.ref).reduce((a, t) => a + t.amount, 0);
      const corr = state.corrections.filter(c => c.month && c.month >= s && c.month <= e).reduce((a, c) => a + (+c.amount || 0), 0);
      const open = prevClose + corr;
      const close = open + inc - exp;
      let planOpen = 0;
      for (const r of state.recurring) {
        if (!r.name || !r.first) continue;
        const md = monthDiff(s, r.first);
        if (md >= 0 && md % (+r.interval || 1) === 0 && (!r.cancelled || r.cancelled >= s) && !refBooked(r.name, s, e)) planOpen += +r.amount || 0;
      }
      let ratesOpen = 0;
      for (const d of state.debts) {
        if (!d.name || !d.firstRate) continue;
        const rest = debtRest(d);
        if (d.firstRate <= e && rest > 0 && !refBooked(d.name, s, e)) ratesOpen += Math.min(+d.rate || 0, rest);
      }
      months.push({ month: s, inc: round2(inc), exp: round2(exp), variable: round2(exp - refExp), corr, open: round2(open), close: round2(close), planOpen: round2(planOpen), ratesOpen: round2(ratesOpen) });
      prevClose = close;
    }
    const M = months[months.length - 1] || { close: 0, planOpen: 0, ratesOpen: 0, variable: 0, inc: 0, exp: 0 };
    const rest = round2(M.close - M.planOpen - M.ratesOpen);
    const daysLeft = dayNum(monthEnd(now)) - dayNum(now) + 1;
    const daily = Math.max(0, rest) / daysLeft;
    const free = Math.max(0, rest) + M.variable;
    const spentShare = free <= 0 ? (M.variable > 0 ? 1 : 0) : M.variable / free;
    const [ny, nm, nd] = parts(now);
    const monthGone = (nd - 1) / daysInMonth(ny, nm);
    const buffer = +state.settings.buffer || 0;
    const light = rest < 0 ? 'red' : (rest < buffer || spentShare > monthGone + 0.15) ? 'yellow' : 'green';

    // Fälligkeiten
    const items = [];
    const consider = (name, type, amount, start, iv, end, alive) => {
      if (!name || !start) return;
      const mthis = monthDiff(cur, start);
      const dueThis = alive && mthis >= 0 && mthis % iv === 0 && (!end || end >= cur);
      const [, , sd] = parts(start);
      const [cy, cm] = parts(cur);
      const dateThis = iso(cy, cm, Math.min(sd, daysInMonth(cy, cm)));
      const booked = refBooked(name, cur, monthEnd(cur));
      const mnext = mthis + 1;
      const k = mnext <= 0 ? 0 : Math.ceil(mnext / iv) * iv;
      const dn = addMonths(start, k);
      const next = alive && (!end || dn <= end) ? dn : '';
      const date = dueThis && !booked ? dateThis : next;
      if (!date) return;
      items.push({ name, type, amount: +amount || 0, date, overdue: dueThis && !booked && dateThis < now, booked });
    };
    state.recurring.forEach(r => consider(r.name, r.type, r.amount, r.first, +r.interval || 1, r.cancelled, true));
    state.debts.forEach(d => consider(d.name, 'Rate', Math.min(+d.rate || 0, Math.max(0, debtRest(d))), d.firstRate, 1, '', debtRest(d) > 0));
    items.sort((a, b) => a.date < b.date ? -1 : 1);

    // Regelmäßige Einnahmen (z. B. Gehalt): zählen erst fürs Budget, wenn sie gebucht sind.
    // Als eingegangen gilt: Umsatz mit diesem Bezug im Monat oder Geldeingang derselben Kategorie ohne anderen Bezug.
    const incomeNames = new Set((state.incomes || []).map(i => i.name));
    const incomeIn = (inc, s, e) => tx.some(t => inMonth(t, s, e) && t.amount > 0 && !t.transfer &&
      (t.ref === inc.name || (!(t.ref && incomeNames.has(t.ref)) && inc.cat && t.cat === inc.cat)));
    const incoming = [];
    (state.incomes || []).forEach(inc => {
      if (!inc.name || !inc.first) return;
      const iv = +inc.interval || 1, end = inc.end || '';
      const mthis = monthDiff(cur, inc.first);
      const dueThis = mthis >= 0 && mthis % iv === 0 && (!end || end >= cur);
      const [, , sd] = parts(inc.first); const [cy, cm] = parts(cur);
      const dateThis = iso(cy, cm, Math.min(sd, daysInMonth(cy, cm)));
      const received = dueThis && incomeIn(inc, cur, monthEnd(cur));
      const mnext = mthis + 1;
      const dn = addMonths(inc.first, mnext <= 0 ? 0 : Math.ceil(mnext / iv) * iv);
      const next = !end || dn <= end ? dn : '';
      const open = dueThis && !received;
      const date = open ? dateThis : next;
      if (!date) return;
      incoming.push({ name: inc.name, cat: inc.cat, type: 'Einnahme', amount: +inc.amount || 0, date, received, late: open && dateThis < now, openThisMonth: open });
    });
    incoming.sort((a, b) => a.date < b.date ? -1 : 1);
    const soon = items.filter(i => i.amount > 0 && i.date <= addDays(now, 7));

    // Hinweise je Umsatz
    const key = t => `${t.date}|${t.amount}|${(t.payee || '').toLowerCase()}`;
    const keyCount = {}; tx.forEach(t => { keyCount[key(t)] = (keyCount[key(t)] || 0) + 1; });
    const aboKey = t => `${(t.payee || '').toLowerCase()}|${t.amount}`;
    const aboCount = {}; btx.forEach(t => { if (t.amount <= -3 && !t.ref && t.payee) aboCount[aboKey(t)] = (aboCount[aboKey(t)] || 0) + 1; });
    const aboSeen = new Set();
    const aboCandidates = [];
    btx.forEach(t => {
      t.hint = keyCount[key(t)] > 1 ? 'Doppelt?' : t.cat === 'Unkategorisiert' ? 'Kategorie fehlt'
        : (t.amount <= -3 && !t.ref && t.payee && aboCount[aboKey(t)] >= 2) ? 'Mögliches Abo' : '';
      if (t.amount <= -3 && !t.ref && t.payee && aboCount[aboKey(t)] >= 2 && !aboSeen.has(aboKey(t))) {
        aboSeen.add(aboKey(t)); aboCandidates.push({ payee: t.payee, amount: -t.amount });
      }
    });

    // Budget-Töpfe (aktueller Monat)
    const curTx = btx.filter(t => inMonth(t, cur, monthEnd(cur)));
    const pots = state.categories.filter(c => c.type === 'out' && +c.limit > 0).map(c => {
      const spent = Math.abs(round2(-curTx.filter(t => t.cat === c.name && t.amount < 0).reduce((a, t) => a + t.amount, 0)));
      return { name: c.name, limit: +c.limit, spent, share: spent / +c.limit };
    });

    // ---------- Ausblick: was kommt in den nächsten 30 Tagen? ----------
    // Alle geplanten Abbuchungen (Fixkosten, Abos, Raten) und erwarteten Einnahmen bis now+H.
    // Diesen Monat schon gebuchte Posten zählen nicht noch einmal. Überfälliges steht auf "heute".
    const H = 30, until = addDays(now, H), fc = [];
    const occ = (name, type, amount, start, iv, end, sign, isBooked) => {
      if (!name || !start || !(+amount)) return;
      for (let k = 0; k < 600; k += iv) {
        const d = addMonths(start, k);
        if (d > until) break;
        if (end && d > end) break;
        const ms = monthStart(d);
        if (ms < cur) continue;
        if (ms === cur && isBooked(cur)) continue;
        const late = d < now;
        fc.push({ name, type, amount: round2(sign * Math.abs(+amount)), date: late ? now : d, late });
      }
    };
    state.recurring.forEach(r => occ(r.name, r.type || 'Fixkosten', r.amount, r.first, +r.interval || 1, r.cancelled, -1, m => refBooked(r.name, m, monthEnd(m))));
    state.debts.forEach(d => { const rest = debtRest(d); if (rest > 0) occ(d.name, 'Rate', Math.min(+d.rate || 0, rest), d.firstRate, 1, '', -1, m => refBooked(d.name, m, monthEnd(m))); });
    (state.incomes || []).forEach(i => occ(i.name, 'Einnahme', i.amount, i.first, +i.interval || 1, i.end, 1, m => incomeIn(i, m, monthEnd(m))));
    fc.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount);
    // Alltagsausgaben pro Tag: Schnitt des Vormonats (sonst bisheriger Monat)
    const prevM = months.length > 1 ? months[months.length - 2] : null;
    const [py, pm] = prevM ? parts(prevM.month) : [0, 0];
    const perDay = round2(prevM && prevM.variable > 0 ? prevM.variable / daysInMonth(py, pm) : (M.variable || 0) / Math.max(1, nd));
    let bal = round2(M.close), low = { bal, date: now };
    const curve = [{ date: now, bal, start: true }]; // Startpunkt: Kontostand jetzt, vor den heutigen Posten
    for (let i = 0; i <= H; i++) {
      const d = addDays(now, i);
      if (i > 0) bal -= perDay;
      fc.filter(f => f.date === d).forEach(f => { bal += f.amount; });
      bal = round2(bal);
      curve.push({ date: d, bal });
      if (bal < low.bal) low = { bal, date: d };
    }
    const sumOut = round2(-fc.filter(f => f.amount < 0).reduce((a, f) => a + f.amount, 0));
    const sumIn = round2(fc.filter(f => f.amount > 0).reduce((a, f) => a + f.amount, 0));
    const monthlyFixed = round2(state.recurring.filter(r => r.name && (!r.cancelled || r.cancelled >= now)).reduce((a, r) => a + Math.abs(+r.amount || 0) / (+r.interval || 1), 0));
    const yearlyAbos = round2(state.recurring.filter(r => r.name && r.type === 'Abo' && (!r.cancelled || r.cancelled >= now)).reduce((a, r) => a + Math.abs(+r.amount || 0) * 12 / (+r.interval || 1), 0));
    const forecast = { days: H, until, list: fc, perDay, sumOut, sumIn, start: round2(M.close), end: curve[curve.length - 1].bal, low, curve, monthlyFixed, yearlyAbos, belowBuffer: low.bal < buffer };

    const lastTx = tx.length ? tx[0].date : '';
    return {
      now, cur, months, M, rest, daysLeft, daily, light, spentShare, monthGone, buffer, tx: all, items, soon, pots,
      incoming, incomingSoon: incoming.filter(i => i.date <= addDays(now, 7)), incomeLate: incoming.filter(i => i.late),
      nextIncome: incoming.find(i => i.date >= now) || null,
      expectedOpen: round2(incoming.filter(i => i.openThisMonth).reduce((a, i) => a + i.amount, 0)),
      forecast, aboCandidates, lastTx, daysSinceTx: lastTx ? dayNum(now) - dayNum(lastTx) : 999,
      uncategorized: btx.filter(t => t.cat === 'Unkategorisiert').length,
      duplicates: btx.filter(t => t.hint === 'Doppelt?').length,
      transfers: all.filter(t => t.transfer).length,
      overdue: items.filter(i => i.overdue),
      debts: state.debts.map(d => ({ ...d, rest: Math.max(0, debtRest(d)), months: +d.rate > 0 ? Math.ceil(Math.max(0, debtRest(d)) / +d.rate) : null })),
    };
  }

  // ---------- Erkennung: Abos & Fixkosten (läuft komplett auf dem Gerät, ohne KI-Dienst, ohne Kosten) ----------
  // Sucht wiederkehrende Abbuchungen: gleicher Empfänger (bereinigt), ähnlicher Betrag, regelmäßiger Abstand
  // (monatlich, vierteljährlich, halbjährlich, jährlich). Ergebnis sind nur Vorschläge – du bestätigst oder lehnst ab.
  const BRANDS = [
    // [Suchmuster, Anzeigename ('' = Empfängername nehmen), Typ, Kategorie]
    [/netflix/, 'Netflix', 'Abo', 'Streaming & Abos'], [/spotify/, 'Spotify', 'Abo', 'Streaming & Abos'],
    [/disney/, 'Disney+', 'Abo', 'Streaming & Abos'], [/amazon ?prime|prime video|amzn ?prime/, 'Amazon Prime', 'Abo', 'Streaming & Abos'],
    [/dazn/, 'DAZN', 'Abo', 'Streaming & Abos'], [/\bsky\b|wow tv/, 'Sky/WOW', 'Abo', 'Streaming & Abos'],
    [/youtube/, 'YouTube Premium', 'Abo', 'Streaming & Abos'], [/audible/, 'Audible', 'Abo', 'Streaming & Abos'],
    [/apple|itunes|icloud/, 'Apple', 'Abo', 'Streaming & Abos'], [/google ?(one|play|storage)/, 'Google', 'Abo', 'Streaming & Abos'],
    [/crunchyroll/, 'Crunchyroll', 'Abo', 'Streaming & Abos'], [/paramount/, 'Paramount+', 'Abo', 'Streaming & Abos'],
    [/rtl ?\+|joyn/, 'TV-Abo', 'Abo', 'Streaming & Abos'], [/xbox|game ?pass/, 'Xbox Game Pass', 'Abo', 'Streaming & Abos'],
    [/playstation|psn/, 'PlayStation Plus', 'Abo', 'Streaming & Abos'], [/nintendo/, 'Nintendo Online', 'Abo', 'Streaming & Abos'],
    [/microsoft|office ?365/, 'Microsoft 365', 'Abo', 'Streaming & Abos'], [/adobe/, 'Adobe', 'Abo', 'Streaming & Abos'],
    [/openai|chatgpt/, 'ChatGPT', 'Abo', 'Streaming & Abos'], [/anthropic|claude\.ai/, 'Claude', 'Abo', 'Streaming & Abos'],
    [/patreon/, 'Patreon', 'Abo', 'Streaming & Abos'], [/fitness|mcfit|gym|clever ?fit|urban ?sports/, 'Fitnessstudio', 'Abo', 'Fitness'],
    [/deutschlandticket|d-ticket/, 'Deutschlandticket', 'Abo', 'Mobilität'],
    [/beitragsservice|rundfunk/, 'Rundfunkbeitrag', 'Fixkosten', 'Wohnen'],
    [/miete|hausverwaltung|wohnungsbau|hausgeld/, '', 'Fixkosten', 'Wohnen'],
    [/strom|stadtwerke|vattenfall|eon\b|e\.on|enbw|gasag|abschlag/, '', 'Fixkosten', 'Energie'],
    [/telekom|vodafone|o2|telefonica|1&1|congstar|mobilfunk|internet|dsl/, '', 'Fixkosten', 'Kommunikation'],
    [/versicherung|allianz|huk|ergo|axa|devk|r\+v|krankenkasse/, '', 'Fixkosten', 'Versicherung'],
    [/darlehen|kredit|ratenkauf|finanzierung/, '', 'Fixkosten', 'Kredit & Raten'],
  ];
  const ABO_WORDS = /\b(abo|abonnement|monatsabo|jahresabo|mitgliedschaft|membership|subscription|premium|plus)\b/;
  const VARIABLE_CATS = ['Lebensmittel', 'Drogerie', 'Mobilität', 'Essen gehen', 'Freizeit', 'Shopping', 'Kleidung'];
  const NOISE = /\b(gmbh|ag|se|kg|co|ltd|inc|llc|eu|sarl|s\.a\.r\.l|bv|b\.v|ug|ohg|e\.?v|deutschland|germany|europe|payments?|services?|digital|online|com|de|www|sagt danke|lastschrift|kartenzahlung|sepa|rechnung|rg|nr|kd|kunde|zahlung|ref|mandat)\b/g;
  const fold = s => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  // Empfänger bereinigen: "NETFLIX.COM 123" → "netflix", "PAYPAL *SPOTIFY" → "spotify"
  function payeeKey(t) {
    let p = fold(t.payee);
    const via = /^(paypal|pp\.|klarna|google pay|apple pay|sumup|stripe)/.test(p);
    if (via) { const star = p.split('*')[1]; p = star ? star : fold(t.purpose); }
    if (!p.trim()) p = fold(t.purpose);
    p = p.replace(/\.(com|de|net|eu|io)\b/g, ' ').replace(/[^a-z0-9&+ ]+/g, ' ').replace(NOISE, ' ').replace(/\b\d[\d ]*\b/g, ' ').replace(/\s+/g, ' ').trim();
    return p.split(' ').filter(w => w.length > 1).slice(0, 2).join(' ');
  }
  const prettyName = k => k.split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  const IVS = [[1, 6], [3, 10], [6, 15], [12, 20]]; // Monate, erlaubte Abweichung in Tagen
  const IV_TXT = { 1: 'monatlich', 3: 'vierteljährlich', 6: 'halbjährlich', 12: 'jährlich' };
  function findInterval(dates) {
    const gaps = []; for (let i = 1; i < dates.length; i++) gaps.push(dayNum(dates[i]) - dayNum(dates[i - 1]));
    if (!gaps.length) return null;
    for (const [iv, tol] of IVS) {
      const len = 30.44 * iv;
      const per = gaps.map(g => Math.round(g / len));
      if (per.some(n => n < 1)) continue;
      if (!gaps.every((g, i) => Math.abs(g - per[i] * len) <= tol + per[i] * 2)) continue;
      const single = per.filter(n => n === 1).length;
      if (single / per.length < 0.6) continue;
      return { iv, missed: per.reduce((a, n) => a + n - 1, 0), allSingle: single === per.length };
    }
    return null;
  }
  const near = (a, b) => Math.abs(a - b) <= Math.max(1, 0.15 * Math.max(a, b));
  const nameHit = (rName, key) => { const n = fold(rName).replace(/[^a-z0-9 ]+/g, ' '); return key.split(' ').some(w => w.length > 2 && n.includes(w)) || n.split(' ').some(w => w.length > 3 && key.includes(w)); };
  const detSig = s => `${s.kind}|${s.key}|${s.interval || 0}|${Math.round(s.amount)}|${s.kind === 'zuordnen' ? s.name : ''}`;

  function detectRecurring(state, now = today(state), declined = {}) {
    const tx = state.tx.filter(t => t.date && Number.isFinite(+t.amount) && +t.amount <= -0.5)
      .map(t => ({ ...t, amount: +t.amount, ...classify(state, t) }));
    markTransfers(state, tx);
    const groups = {};
    tx.filter(t => !t.transfer).forEach(t => { const k = payeeKey(t); if (k) (groups[k] = groups[k] || []).push(t); });
    const rec = (state.recurring || []).filter(r => r.name && !(r.cancelled && r.cancelled < now));
    const refNames = new Set([...(state.recurring || []).map(r => r.name), ...(state.debts || []).map(d => d.name)]);
    const out = [];
    Object.keys(groups).forEach(key => {
      // Beträge bündeln: ähnliche Beträge (±15 %, mind. 1 €) gehören zusammen (z. B. Preiserhöhung)
      const list = groups[key].sort((a, b) => -a.amount - -b.amount);
      const clusters = [];
      list.forEach(t => { const c = clusters[clusters.length - 1]; if (c && near(-c[0].amount, -t.amount)) c.push(t); else clusters.push([t]); });
      clusters.forEach(cl => {
        cl.sort((a, b) => a.date < b.date ? -1 : 1);
        const last = cl[cl.length - 1], amount = -last.amount;
        const open = cl.filter(t => !t.ref);
        if (!open.length) return; // alles schon zugeordnet
        const hay = fold(cl.map(t => t.payee + ' ' + t.purpose).join(' '));
        const brand = BRANDS.find(b => b[0].test(hay));
        // 1) Gehört zu etwas, das du schon angelegt hast? → zuordnen
        const known = cl.find(t => t.ref && refNames.has(t.ref));
        const target = known ? rec.find(r => r.name === known.ref) || { name: known.ref }
          : rec.find(r => near(Math.abs(+r.amount || 0), amount) && (nameHit(r.name, key) || (brand && brand[1] && fold(r.name).includes(fold(brand[1]).split(/[ /+]/)[0]))));
        if (target) {
          const s = { kind: 'zuordnen', key, name: target.name, amount, interval: +target.interval || 0, count: open.length, txIds: open.map(t => t.id), last: last.date, score: 90,
            reason: `${open.length} ${open.length === 1 ? 'Buchung passt' : 'Buchungen passen'} zu „${target.name}“` };
          s.sig = detSig(s); if (!declined[s.sig]) out.push(s);
          return;
        }
        // 2) Neues Abo / neue Fixkosten?
        if (cl.length < 2) return;
        const dates = [...new Set(cl.map(t => t.date))].sort();
        if (dates.length < 2) return;
        const f = findInterval(dates);
        if (!f) return;
        const nextDue = addMonths(last.date, f.iv);
        const stale = dayNum(now) > dayNum(nextDue) + 10;
        if (dayNum(now) > dayNum(addMonths(last.date, 2 * f.iv)) + 10) return; // lange nichts mehr → vermutlich beendet
        const variable = VARIABLE_CATS.includes(cl[0].cat) && !brand;
        const aboWord = ABO_WORDS.test(hay);
        const exact = cl.every(t => t.amount === cl[0].amount);
        let score = dates.length >= 5 ? 85 : dates.length === 4 ? 75 : dates.length === 3 ? 65 : 45;
        if (f.allSingle) score += 10; else score -= 5 * f.missed;
        if (brand || aboWord) score += 10;
        if (exact) score += 5;
        if (variable) score -= 35;
        if (stale) score -= 15;
        score = Math.max(0, Math.min(99, score));
        if (score < 50) return;
        const type = brand ? brand[2] : aboWord ? 'Abo' : amount >= 40 ? 'Fixkosten' : 'Abo';
        const catOk = c => c && c !== 'Unkategorisiert' && (state.categories || []).some(x => x.name === c && x.type === 'out');
        const cat = brand && catOk(brand[3]) ? brand[3] : catOk(cl[0].cat) ? cl[0].cat : type === 'Abo' && catOk('Streaming & Abos') ? 'Streaming & Abos' : 'Sonstige Ausgaben';
        const name = brand && brand[1] ? brand[1] : prettyName(key);
        const why = [`${dates.length}× ${IV_TXT[f.iv]}`, exact ? 'immer gleicher Betrag' : 'ähnlicher Betrag'];
        if (brand || aboWord) why.push('typischer Abo-/Vertragsname');
        if (stale) why.push(`zuletzt am ${last.date.split('-').reverse().join('.')} – evtl. gekündigt?`);
        const s = { kind: 'neu', key, name, type, cat, amount: round2(amount), interval: f.iv, first: cl[0].date, last: last.date, next: nextDue, count: dates.length,
          txIds: open.map(t => t.id), score, level: score >= 75 ? 'sicher' : 'wahrscheinlich', stale, reason: why.join(' · ') };
        s.sig = detSig(s); if (!declined[s.sig]) out.push(s);
      });
    });
    return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'zuordnen' ? -1 : 1) || b.score - a.score || b.amount - a.amount);
  }

  // Vorschlag übernehmen: legt den Posten an (falls neu) und ordnet die Buchungen zu.
  // Gibt das „Merkmal“ zurück, mit dem künftige Buchungen automatisch zugeordnet werden.
  function acceptDetection(state, s, edit = {}) {
    let name = s.name;
    if (s.kind === 'neu') {
      const r = { id: uid(), name: edit.name || s.name, type: edit.type || s.type, cat: edit.cat || s.cat, amount: round2(edit.amount || s.amount), interval: +(edit.interval || s.interval),
        first: edit.first || s.first, cancelled: edit.cancelled || '', auto: true, mt: Date.now() };
      if (edit.account) r.account = edit.account;
      if (edit.contact) r.contact = edit.contact;
      let n = 2; while (state.recurring.some(x => x.name === r.name)) r.name = `${edit.name || s.name} ${n++}`;
      state.recurring.push(r); name = r.name;
    }
    const ids = new Set(s.txIds);
    state.tx.forEach(t => { if (ids.has(t.id) && !t.ownRef) { t.ownRef = name; t.mt = Date.now(); } });
    return { key: s.key, amount: s.kind === 'neu' ? round2(edit.amount || s.amount) : s.amount, name, ts: Date.now() };
  }
  // Bestätigte Merkmale anwenden: neue Bankbuchungen mit gleichem Empfänger und ähnlichem Betrag automatisch zuordnen.
  // Fehlt ein bestätigter Posten (z. B. weil ein neuer Stand vom anderen Gerät die Kopie ersetzt hat), wird er
  // wiederhergestellt – außer er wurde gelöscht. Gibt die Zahl der Änderungen zurück.
  function applyDetections(state, marks) {
    let n = 0;
    (marks || []).forEach(m => {
      if (m.rec && !state.recurring.some(r => r.id === m.rec.id || r.name === m.name) && !(state.deleted && state.deleted[m.rec.id])) { state.recurring.push({ ...m.rec, name: m.name }); n++; }
      if (!state.recurring.some(r => r.name === m.name) && !(state.debts || []).some(d => d.name === m.name)) return;
      state.tx.forEach(t => {
        if (t.ownRef || !(+t.amount < 0) || !t.date) return;
        if (classify(state, t).ref) return;
        if (payeeKey(t) === m.key && near(-t.amount, m.amount)) { t.ownRef = m.name; t.mt = Date.now(); n++; }
      });
    });
    return n;
  }

  // ---------- KI-Hilfe (optional, nur auf Knopfdruck): unklare Gruppen für die KI vorbereiten ----------
  // Gesendet werden nur Empfänger, gekürzter Verwendungszweck (lange Zahlen wie IBAN/Kundennummer werden zu #),
  // Beträge und Daten. Kein Kontostand, keine IBAN, keine Namen aus Notizen.
  const mask = s => String(s || '').replace(/[A-Z]{2}\d{2}[ \d]{10,}/gi, '#').replace(/\d[\d ./-]{3,}\d/g, '#').slice(0, 80);
  function kiCandidates(state, now = today(state), sugg = [], declined = {}, max = 60) {
    const since = addMonths(now, -13);
    const taken = new Set(sugg.map(s => s.key));
    const groups = {};
    state.tx.filter(t => t.date && t.date >= since && +t.amount <= -0.5 && !t.ownRef).forEach(t => {
      const c = classify(state, t); if (c.ref) return;
      const k = payeeKey(t); if (!k || taken.has(k)) return;
      (groups[k] = groups[k] || []).push(t);
    });
    return Object.keys(groups).filter(k => groups[k].length >= 2 && !Object.keys(declined).some(sig => sig.split('|')[1] === k))
      .sort((a, b) => groups[b].length - groups[a].length).slice(0, max)
      .map(k => {
        const list = groups[k].sort((a, b) => a.date < b.date ? -1 : 1).slice(-12);
        return { id: k, payee: mask(list[list.length - 1].payee), purpose: mask(list[list.length - 1].purpose), amounts: list.map(t => round2(-t.amount)), dates: list.map(t => t.date), txIds: list.map(t => t.id) };
      });
  }
  // Antwort der KI in einen normalen Vorschlag umwandeln (gleiche Knöpfe: Übernehmen / Anpassen / Nein)
  function kiToSuggestion(state, g, r) {
    if (!r || !r.recurring || !['Abo', 'Fixkosten'].includes(r.type) || !(r.confidence >= 60)) return null;
    const cats = (state.categories || []).filter(c => c.type === 'out').map(c => c.name);
    const s = { kind: 'neu', source: 'ki', key: g.id, name: String(r.name || prettyName(g.id)).slice(0, 40), type: r.type,
      cat: cats.includes(r.cat) ? r.cat : r.type === 'Abo' && cats.includes('Streaming & Abos') ? 'Streaming & Abos' : 'Sonstige Ausgaben',
      amount: round2(g.amounts[g.amounts.length - 1]), interval: [1, 3, 6, 12].includes(+r.interval) ? +r.interval : 1,
      first: g.dates[0], last: g.dates[g.dates.length - 1], count: g.dates.length, txIds: g.txIds,
      score: Math.min(99, Math.round(r.confidence)), level: r.confidence >= 80 ? 'sicher' : 'wahrscheinlich',
      reason: 'KI: ' + String(r.reason || '').slice(0, 120) };
    s.sig = detSig(s);
    return s;
  }

  // ---------- Kaufcheck ----------
  function buyCheck(c, price) {
    price = +price || 0;
    if (price <= 0) return null;
    const after = c.rest - price;
    const dailyAfter = Math.max(0, after) / c.daysLeft;
    if (after < 0) return { verdict: 'nein', after, dailyAfter, missing: -after };
    if (after < c.buffer || price > c.daily * 3) return { verdict: 'knapp', after, dailyAfter };
    return { verdict: 'ja', after, dailyAfter };
  }

  // ---------- CSV-Import ----------
  function splitLine(line, sep) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }
  const norm = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');
  const COLS = {
    date: ['buchungstag', 'buchung', 'buchungsdatum', 'datum', 'wertstellung', 'valutadatum', 'valuta', 'date'],
    amount: ['betrag', 'betrageur', 'umsatz', 'betraginEUR', 'amount'],
    payee: ['beguenstigterzahlungspflichtiger', 'auftraggeberempfaenger', 'empfaenger', 'zahlungsempfaenger', 'namezahlungsbeteiligter', 'auftraggeber', 'name', 'gegenpartei', 'payee'],
    purpose: ['verwendungszweck', 'buchungstext', 'beschreibung', 'umsatztext', 'purpose'],
  };
  function detect(header) {
    const n = header.map(norm);
    let score = 0;
    const pick = keys => {
      for (const k of keys) { const i = n.indexOf(norm(k)); if (i >= 0) { score += 2; return i; } }
      for (const k of keys) { if (norm(k).length < 6) continue; const i = n.findIndex(h => h.startsWith(norm(k)) && h.length < norm(k).length + 12); if (i >= 0) { score += 1; return i; } }
      return -1;
    };
    const map = { date: pick(COLS.date), amount: pick(COLS.amount), payee: pick(COLS.payee), purpose: pick(COLS.purpose) };
    if (map.purpose === map.payee) map.purpose = -1;
    map.score = header.filter(h => h).length >= 3 ? score : 0;
    return map;
  }
  function parseDate(s) {
    s = (s || '').trim();
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    return '';
  }
  function parseAmount(s) {
    s = (s || '').replace(/[€\s]|EUR/g, '');
    if (!s) return NaN;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.200 = tausendzweihundert
    else s = s.replace(/,/g, '');
    return +s;
  }
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
    const sep = (lines.slice(0, 30).join('\n').match(/;/g) || []).length >= (lines.slice(0, 30).join('\n').match(/,/g) || []).length / 2 ? ';' : ',';
    const rows = lines.map(l => splitLine(l, sep));
    let hi = 0, best = 0;
    rows.slice(0, 60).forEach((r, i) => { const m = detect(r); if (m.date >= 0 && m.amount >= 0 && m.score > best) { best = m.score; hi = i; } });
    const header = rows[hi] || [];
    const width = Math.max(...rows.slice(hi).map(r => r.length));
    return { header, rows: rows.slice(hi + 1).filter(r => r.length >= Math.min(3, width)), map: detect(header) };
  }
  function toTx(parsed, map) {
    const ok = [], bad = [];
    parsed.rows.forEach(r => {
      const date = parseDate(r[map.date]); const amount = parseAmount(r[map.amount]);
      if (!date || !Number.isFinite(amount)) { bad.push(r); return; }
      ok.push({ date, amount: round2(amount), payee: map.payee >= 0 ? r[map.payee] || '' : '', purpose: map.purpose >= 0 ? r[map.purpose] || '' : '' });
    });
    return { ok, bad };
  }
  const dupKey = t => `${t.date}|${round2(+t.amount)}|${(t.payee || '').trim().toLowerCase()}`;

  // ---------- Gerätesync: zwei Stände zusammenführen ----------
  // Nur diese Felder bleiben auf dem Gerät (nicht hochladen):
  const LOCAL_ONLY = ['sync', 'syncStatus', 'welcome', 'cloudVer', 'cloudDirty', 'cloudAt', 'cloudErr', 'demo'];
  function sharedPart(state) {
    const out = {};
    Object.keys(state).forEach(k => { if (!LOCAL_ONLY.includes(k)) out[k] = state[k]; });
    return out;
  }
  const LISTS = ['tx', 'recurring', 'incomes', 'debts', 'wishlist', 'corrections', 'goals'];
  // local/remote = geteilte Teile. Ergebnis = zusammengeführter geteilter Stand.
  function mergeState(local, remote) {
    if (!remote) return local;
    if (!local) return remote;
    if ((remote.resetAt || 0) > (local.resetAt || 0)) return remote;
    if ((local.resetAt || 0) > (remote.resetAt || 0)) return local;
    const newer = (local.mt || 0) > (remote.mt || 0) ? local : remote;
    const out = { ...newer };
    const deleted = { ...(remote.deleted || {}), ...(local.deleted || {}) };
    const cutoff = Date.now() - 120 * 864e5;
    Object.keys(deleted).forEach(k => { if (deleted[k] < cutoff) delete deleted[k]; });
    out.deleted = deleted;
    const key = x => (x && x.id) || JSON.stringify(x);
    LISTS.forEach(name => {
      const a = remote[name] || [], b = local[name] || [];
      if (!a.length && !b.length && !(name in newer)) return;
      const map = new Map();
      a.forEach(x => map.set(key(x), x));
      b.forEach(x => { const k = key(x); const r = map.get(k); if (!r || (x.mt || 0) > (r.mt || 0)) map.set(k, x); });
      let arr = [...map.values()].filter(x => !(x && x.id && deleted[x.id]));
      if (name === 'tx') {
        // Bankumsätze nur einmal (beide Geräte können sie geholt haben)
        const seen = new Set();
        arr = arr.filter(t => { if (!t.bankId) return true; if (seen.has(t.bankId)) return false; seen.add(t.bankId); return true; });
        arr.sort((x, y) => (x.date || '').localeCompare(y.date || ''));
      }
      out[name] = arr;
    });
    out.mt = Math.max(local.mt || 0, remote.mt || 0);
    return out;
  }

  // ---------- Spracheingabe: "12 Euro Mittagessen", "Gehalt 2000 Euro", "4,50 bei Rewe" ----------
  const NUMW = { null: 0, ein: 1, eins: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, hundert: 100, tausend: 1000 };
  const INCOME_WORDS = /(^|\s)(gehalt|lohn|einnahmen?|bekommen|erhalten|zurück(?:bekommen)?|erstattung|gutschrift|kindergeld|bonus|prämie|rente|zinsen|trinkgeld)(?=\s)/i;
  const EXPENSE_WORDS = /(^|\s)(ausgegeben|bezahlt|gezahlt|gekauft|ausgabe)(?=\s)/i;
  function parseSpoken(text) {
    let t = ' ' + String(text || '').toLowerCase().replace(/€/g, ' euro ').replace(/\s+/g, ' ') + ' ';
    Object.keys(NUMW).sort((a, b) => b.length - a.length).forEach(w => { t = t.replace(new RegExp(`(^|\\s)${w}(?=\\s)`, 'g'), `$1${NUMW[w]}`); });
    let amount = null, m;
    // "12 euro 50" / "12,50" / "12.50" / "12 euro und 50 cent"
    if ((m = t.match(/(\d+(?:[.,]\d{3})*)\s*euro\s*(?:und\s*)?(\d{1,2})(?:\s*cent)?(?=\s)/))) amount = parseFloat(m[1].replace(/[.,](?=\d{3}\b)/g, '')) + parseInt(m[2], 10) / 100;
    else if ((m = t.match(/(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)/))) { let n = m[1]; if (/[.,]\d{1,2}$/.test(n)) n = n.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'); else n = n.replace(/[.,]/g, ''); amount = parseFloat(n); }
    const income = INCOME_WORDS.test(t);
    const explicit = income ? 1 : EXPENSE_WORDS.test(t) ? -1 : 0;
    let rest = t.replace(m ? m[0] : '', ' ').replace(/\b(euro|cent|und|für|bei|im|in|beim|vom|von|ausgegeben|bezahlt|gezahlt|gekauft|habe|hab|ich|heute|einnahme|einnahmen|ausgabe)\b/g, ' ').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
    const payee = rest.split(' ').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    return { amount: amount && Number.isFinite(amount) ? round2(amount) : null, sign: income ? 1 : -1, explicit, payee };
  }

  // ---------- Serien & Abzeichen ----------
  function achievements(state, C) {
    const now = C.now;
    const tx = (C.tx || []).filter(t => !t.transfer);
    const moodTx = tx.filter(t => t.mood);
    const lastImpulse = moodTx.filter(t => t.mood === 'impuls').reduce((m, t) => t.date > m ? t.date : m, '');
    const firstMood = moodTx.reduce((m, t) => !m || t.date < m ? t.date : m, '');
    const since = lastImpulse ? addDays(lastImpulse, 1) : (firstMood || state.settings.startDate || now);
    const noImpulseDays = since > now ? 0 : dayNum(now) - dayNum(since) + 1;
    // Monate im Plus: abgeschlossene Monate mit Einnahmen ≥ Ausgaben, rückwärts gezählt
    const done = (C.months || []).filter(m => m.month < C.cur && (m.inc || m.exp));
    let plusStreak = 0; for (let i = done.length - 1; i >= 0; i--) { if (done[i].inc - done[i].exp >= 0) plusStreak++; else break; }
    const plusMonths = done.filter(m => m.inc - m.exp >= 0).length;
    const goalsDone = (state.goals || []).filter(g => g.target > 0 && g.saved >= g.target).length;
    const wishSaved = (state.stats && state.stats.wishSaved) || 0;
    const moods = { freude: 0, impuls: 0, reue: 0 };
    const moodSum = { freude: 0, impuls: 0, reue: 0 };
    const ms = monthStart(now);
    moodTx.filter(t => t.date >= ms).forEach(t => { if (moods[t.mood] != null) { moods[t.mood]++; moodSum[t.mood] += -t.amount; } });
    const B = (id, icon, name, got, hint) => ({ id, icon, name, got: !!got, hint });
    const badges = [
      B('mood1', '📝', 'Erste Stimmung notiert', moodTx.length >= 1, 'Nach einer Ausgabe kurz antippen, wie es sich anfühlt.'),
      B('noimp7', '🌱', '7 Tage ohne Impulskauf', noImpulseDays >= 7, 'Eine Woche keine Ausgabe als „Impuls“ markiert.'),
      B('noimp30', '🌳', '30 Tage ohne Impulskauf', noImpulseDays >= 30, 'Ein Monat ohne Impulskauf.'),
      B('wish1', '⏳', 'Merkliste-Held', wishSaved > 0, 'Einen Kauf nach 24 Stunden doch nicht gemacht.'),
      B('plus1', '✅', 'Monat im Plus', plusMonths >= 1, 'Ein ganzer Monat mit mehr Einnahmen als Ausgaben.'),
      B('plus3', '🏆', '3 Monate im Plus am Stück', plusStreak >= 3, 'Drei Monate hintereinander im Plus.'),
      B('goal1', '🎯', 'Sparziel erreicht', goalsDone >= 1, 'Ein Sparziel voll erreicht.'),
    ];
    return { noImpulseDays, plusStreak, plusMonths, goalsDone, wishSaved: round2(wishSaved), moods, moodSum, moodCount: moodTx.length, badges };
  }

  // ---------- Ende-zu-Ende-Verschlüsselung für den Gerätesync ----------
  // AES-256-GCM, Schlüssel per PBKDF2-SHA-256 (600.000 Runden) aus dem Sync-Passwort und einem zufälligen Salz.
  // Der Server speichert nur {enc:'cp1', s, iv, ct} und kann den Inhalt ohne Passwort nicht lesen.
  const CRYPTO_V = 'cp1', KDF_ROUNDS = 600000;
  const keyCache = new Map();
  const b64 = u8 => { let s = ''; u8.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function deriveKey(pass, salt) {
    const id = pass.length + ':' + b64(salt);
    if (keyCache.has(id) && keyCache.get(id).pass === pass) return keyCache.get(id).key;
    const c = globalThis.crypto.subtle;
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KDF_ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    keyCache.set(id, { pass, key });
    return key;
  }
  let sealSalt = null;
  const isSealed = d => !!(d && d.enc === CRYPTO_V && d.ct);
  async function seal(obj, pass) {
    if (!pass) throw new Error('Kein Sync-Passwort');
    sealSalt = sealSalt || globalThis.crypto.getRandomValues(new Uint8Array(16)); // pro Gerät und Sitzung, Schlüssel wird so nur einmal berechnet
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pass, sealSalt);
    const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { enc: CRYPTO_V, s: b64(sealSalt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  async function unseal(data, pass) {
    if (!isSealed(data)) return data; // ältere, unverschlüsselte Stände weiter lesen
    const key = await deriveKey(pass, unb64(data.s));
    try {
      const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, key, unb64(data.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { throw new Error('Daten lassen sich nicht entschlüsseln. Stimmt das Sync-Passwort?'); }
  }

  return { kiCandidates, kiToSuggestion, detectRecurring, acceptDetection, applyDetections, payeeKey, IV_TXT, seal, unseal, isSealed, INCOME_TYPES, incomeCatFor, parseSpoken, achievements, sharedPart, mergeState, LOCAL_ONLY, iso, addDays, addMonths, monthStart, monthEnd, dayNum, localToday, uid, emptyState, demoState, classify, compute, buyCheck, parseCSV, toTx, detect, parseDate, parseAmount, dupKey, today, round2 };
})();
if (typeof module !== 'undefined') module.exports = MP;
