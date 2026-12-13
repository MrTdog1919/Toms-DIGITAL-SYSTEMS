// @ts-check
/* LIFE OS – Datei-Import (I1): Kalenderdateien (.ics) und Tabellen (.csv) lesen.
   Reine Funktionen ohne Oberfläche, in Node testbar. Ergebnis sind neutrale Einträge,
   die LP.mergeImport() in den Zustand übernimmt:
     { kind: 'event', title, date, start|null, end|null, repeat, extId }
     { kind: 'task',  title, due|null, time|null, extId }
   Nichts verlässt das Gerät. Wiederholungen, die das Datenmodell nicht abbilden kann,
   werden als einzelne Termine im Zeitfenster [heute, heute + horizon] ausgerollt. */
const LPImport = (() => {
  const MAX_BYTES = 5 * 1024 * 1024;
  const MAX_ITEMS = 2000;
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const dayNum = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDayNum = n => { const t = new Date(n * 864e5); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDayNum(dayNum(s)) === s;
  const weekday = s => new Date(dayNum(s) * 864e5).getUTCDay();
  const localTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } };

  // ---------- Zeitzonen ----------
  // Wandelt eine Uhrzeit in Zeitzone tz (oder UTC) in die lokale Zeit des Geräts um.
  function tzOffsetMs(tz, utcMs) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
  }
  function toLocal(y, mo, d, hh, mi, { utc = false, tz = null } = {}) {
    let ms;
    if (utc) ms = Date.UTC(y, mo - 1, d, hh, mi);
    else if (tz && tz !== localTz()) {
      try { const guess = Date.UTC(y, mo - 1, d, hh, mi); ms = guess - tzOffsetMs(tz, guess - tzOffsetMs(tz, guess)); }
      catch { ms = null; } // unbekannte Zeitzone → als lokale Zeit behandeln
    }
    if (ms == null) return { date: iso(y, mo, d), time: `${pad(hh)}:${pad(mi)}` };
    const t = new Date(ms);
    return { date: iso(t.getFullYear(), t.getMonth() + 1, t.getDate()), time: `${pad(t.getHours())}:${pad(t.getMinutes())}` };
  }

  // ---------- ICS ----------
  const unescape = v => v.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N') ? ' ' : c);
  function lines(text) {
    return text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(Boolean);
  }
  function prop(line) { // NAME;PARAM=x:VALUE
    const i = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/); // erster Doppelpunkt außerhalb von Anführungszeichen
    if (i < 0) return null;
    const [name, ...params] = line.slice(0, i).split(';');
    const p = {};
    for (const x of params) { const [k, v = ''] = x.split('='); p[k.toUpperCase()] = v.replace(/^"|"$/g, ''); }
    return { name: name.toUpperCase(), params: p, value: line.slice(i + 1) };
  }
  // DTSTART-Wert → { date, time|null }
  function when(pr) {
    if (!pr) return null;
    const v = pr.value.trim();
    let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m || pr.params.VALUE === 'DATE') { m = m || v.match(/^(\d{4})(\d{2})(\d{2})/); if (!m) return null; const date = iso(+m[1], +m[2], +m[3]); return validDate(date) ? { date, time: null } : null; }
    m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    const r = toLocal(+m[1], +m[2], +m[3], +m[4], +m[5], { utc: !!m[7], tz: pr.params.TZID || null });
    return validDate(r.date) ? r : null;
  }
  function rrule(v) {
    const r = {};
    for (const part of (v || '').split(';')) { const [k, x] = part.split('='); if (k) r[k.toUpperCase()] = x; }
    return r;
  }
  const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  // Alle Vorkommen eines wiederkehrenden Termins im Fenster [from, to]
  function expand(start, rule, exdates, from, to) {
    const freq = rule.FREQ, step = Math.max(1, parseInt(rule.INTERVAL || '1', 10) || 1);
    const count = rule.COUNT ? parseInt(rule.COUNT, 10) : Infinity;
    const until = rule.UNTIL ? (rule.UNTIL.match(/^(\d{4})(\d{2})(\d{2})/) || []).slice(1, 4).join('-') : null;
    const days = rule.BYDAY ? rule.BYDAY.split(',').map(x => BYDAY[x.slice(-2)]).filter(x => x != null) : null;
    const out = []; let n = 0;
    const take = d => { n++; if (d >= from && d <= to && !exdates.has(d)) out.push(d); };
    const done = d => n >= count || (until && d > until) || d > to;
    if (freq === 'DAILY') {
      for (let d = start; !done(d); d = addDays(d, step)) take(d);
    } else if (freq === 'WEEKLY') {
      const wd = days && days.length ? days.sort() : [weekday(start)];
      let weekStart = addDays(start, -weekday(start));
      for (let guard = 0; guard < 2000; guard++, weekStart = addDays(weekStart, 7 * step)) {
        for (const w of wd) { const d = addDays(weekStart, w); if (d < start) continue; if (done(d)) return out; take(d); }
      }
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      const [y0, m0, d0] = start.split('-').map(Number);
      for (let k = 0; k < 2400; k += step) {
        const months = freq === 'YEARLY' ? k * 12 : k;
        const y = y0 + Math.floor((m0 - 1 + months) / 12), m = (m0 - 1 + months) % 12 + 1;
        const d = iso(y, m, d0);
        if (!validDate(d)) continue; // z. B. 31. Februar: nach RFC 5545 übersprungen
        if (done(d)) break;
        take(d);
      }
    }
    return out;
  }

  /** @param {string} text @param {{ today: string, horizon?: number }} opts */
  function parseICS(text, { today, horizon = 56 }) {
    if (typeof text !== 'string' || !/BEGIN:VCALENDAR/i.test(text)) throw new Error('Keine Kalenderdatei (.ics)');
    if (text.length > MAX_BYTES) throw new Error('Datei zu groß (max. 5 MB)');
    const to = addDays(today, horizon);
    const items = []; let skipped = 0, past = 0;
    let cur = null;
    for (const line of lines(text)) {
      const p = prop(line); if (!p) continue;
      if (p.name === 'BEGIN' && /^(VEVENT|VTODO)$/i.test(p.value)) { cur = { type: p.value.toUpperCase(), props: {}, ex: [], nested: 0 }; continue; }
      if (!cur) continue;
      if (p.name === 'END' && p.value.toUpperCase() === cur.type) {
        const r = component(cur, today, to);
        if (r.skip) skipped++; else if (r.past) past++; else items.push(...r.items);
        cur = null; continue;
      }
      if (p.name === 'BEGIN') { cur.nested = (cur.nested || 0) + 1; continue; } // VALARM o. Ä.
      if (p.name === 'END') { cur.nested--; continue; }
      if (cur.nested) continue;
      if (p.name === 'EXDATE') { for (const v of p.value.split(',')) { const w = when({ ...p, value: v }); if (w) cur.ex.push(w.date); } continue; }
      if (!(p.name in cur.props)) cur.props[p.name] = p;
    }
    if (items.length > MAX_ITEMS) throw new Error(`Zu viele Einträge (${items.length}, max. ${MAX_ITEMS})`);
    return { items, skipped, past };
  }

  function component(c, today, to) {
    const P = c.props;
    const title = P.SUMMARY ? unescape(P.SUMMARY.value).trim().slice(0, 120) : '';
    const uid = P.UID ? P.UID.value.trim().slice(0, 200) : null;
    if (!title) return { skip: true };
    if (P.STATUS && /CANCELLED/i.test(P.STATUS.value)) return { skip: true };
    if (c.type === 'VTODO') {
      if ((P.STATUS && /COMPLETED/i.test(P.STATUS.value)) || P.COMPLETED) return { skip: true };
      const due = when(P.DUE) || when(P.DTSTART);
      return { items: [{ kind: 'task', title, due: due ? due.date : null, time: due ? due.time : null, extId: uid ? 'ics:' + uid : null }] };
    }
    const s = when(P.DTSTART);
    if (!s) return { skip: true };
    const e = when(P.DTEND);
    let end = e && e.date === s.date && s.time && e.time && e.time >= s.time ? e.time : null;
    if (!end && s.time && P.DURATION) {
      const m = P.DURATION.value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/);
      if (m) { const mins = (+m[1] || 0) * 60 + (+m[2] || 0); const [hh, mm] = s.time.split(':').map(Number); const t = hh * 60 + mm + mins; if (t < 24 * 60) end = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; }
    }
    const base = { kind: 'event', title, start: s.time, end };
    if (!P.RRULE) {
      if (s.date < today) return { past: true };
      return { items: [{ ...base, date: s.date, repeat: 'none', extId: uid ? 'ics:' + uid : null }] };
    }
    const rule = rrule(P.RRULE.value);
    const step = parseInt(rule.INTERVAL || '1', 10) || 1;
    const simple = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly' }[rule.FREQ];
    const plainWeekly = rule.FREQ !== 'WEEKLY' || !rule.BYDAY || rule.BYDAY.split(',').length === 1 && BYDAY[rule.BYDAY.slice(-2)] === weekday(s.date);
    const plainMonthly = rule.FREQ !== 'MONTHLY' || (!rule.BYDAY && !rule.BYMONTHDAY);
    if (simple && step === 1 && !rule.COUNT && !rule.UNTIL && !c.ex.length && plainWeekly && plainMonthly && !rule.BYMONTH && !rule.BYSETPOS) {
      return { items: [{ ...base, date: s.date, repeat: simple, extId: uid ? 'ics:' + uid : null }] };
    }
    // Häufige Sonderfälle, die das Datenmodell direkt kennt: alle 2 Wochen, werktags (Mo–Fr)
    if (!rule.COUNT && !rule.UNTIL && !c.ex.length && !rule.BYMONTH && !rule.BYSETPOS) {
      if (rule.FREQ === 'WEEKLY' && step === 2 && plainWeekly) return { items: [{ ...base, date: s.date, repeat: 'biweekly', extId: uid ? 'ics:' + uid : null }] };
      const wd = weekday(s.date);
      if (rule.FREQ === 'WEEKLY' && step === 1 && rule.BYDAY && rule.BYDAY.split(',').map(x => x.slice(-2)).sort().join() === 'FR,MO,TH,TU,WE' && wd >= 1 && wd <= 5) return { items: [{ ...base, date: s.date, repeat: 'weekdays', extId: uid ? 'ics:' + uid : null }] };
    }
    const unsupported = (rule.FREQ === 'MONTHLY' && (rule.BYDAY || rule.BYMONTHDAY)) || rule.BYSETPOS || rule.BYMONTH || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(rule.FREQ);
    if (unsupported) return { skip: true };
    const dates = expand(s.date, rule, new Set(c.ex), today, to);
    if (!dates.length) return { past: true };
    return { items: dates.map(d => ({ ...base, date: d, repeat: 'none', extId: uid ? `ics:${uid}@${d}` : null })) };
  }

  // ---------- CSV ----------
  function csvRows(text) {
    const first = text.split('\n', 1)[0];
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : first.includes('\t') && !first.includes(',') ? '\t' : ',';
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  function csvDate(v) { const d = rawDate(v); return d && validDate(d) ? d : null; }
  function rawDate(v) {
    v = (v || '').trim(); let m;
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/))) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
    if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return iso(+m[3], +m[1], +m[2]); // US-Format wie im Google-Export
    return null;
  }
  function csvTime(v) {
    const m = (v || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
    if (!m) return null;
    let h = +m[1]; const mi = +m[2];
    if (m[3]) { const pm = /p/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : null;
  }
  const COLS = {
    title: /^(titel|title|subject|betreff|name|aufgabe|task|content|inhalt|termin|summary)$/,
    date: /^(datum|date|start ?date|startdatum|beginn|start|fällig|faellig|due|due ?date|fälligkeit)$/,
    time: /^(uhrzeit|zeit|time|start ?time|startzeit|von)$/,
    end: /^(ende|end ?time|endzeit|bis|end)$/,
    type: /^(typ|type|art|kind)$/,
  };
  /** @param {string} text @param {{ today?: string }} [opts] */
  function parseCSV(text, { today } = {}) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Leere Datei');
    if (text.length > MAX_BYTES) throw new Error('Datei zu groß (max. 5 MB)');
    const rows = csvRows(text.replace(/^﻿/, ''));
    if (rows.length < 2) throw new Error('Keine Datenzeilen gefunden');
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = k => head.findIndex(h => COLS[k].test(h));
    const ci = { title: col('title'), date: col('date'), time: col('time'), end: col('end'), type: col('type') };
    if (ci.title < 0) throw new Error('Spalte für den Titel fehlt (z. B. „Titel“ oder „Subject“)');
    const calendarLike = head.some(h => /start ?date|startdatum|beginn|start ?time|startzeit|all day/.test(h));
    const items = []; let skipped = 0, past = 0;
    for (const r of rows.slice(1)) {
      const title = (r[ci.title] || '').trim().slice(0, 120);
      if (!title) { skipped++; continue; }
      const date = ci.date >= 0 ? csvDate(r[ci.date]) : null;
      if (ci.date >= 0 && (r[ci.date] || '').trim() && !date) { skipped++; continue; }
      const time = ci.time >= 0 ? csvTime(r[ci.time]) : null;
      const typ = ci.type >= 0 ? (r[ci.type] || '').trim().toLowerCase() : '';
      const isTask = /^(task|aufgabe|todo|to-do|erinnerung|reminder)$/.test(typ) || (!/^(event|termin)$/.test(typ) && !calendarLike);
      if (isTask) { items.push({ kind: 'task', title, due: date, time: date ? time : null, extId: null }); continue; }
      if (!date) { skipped++; continue; }
      if (today && date < today) { past++; continue; }
      let end = ci.end >= 0 ? csvTime(r[ci.end]) : null;
      if (!time || (end && end < time)) end = null;
      items.push({ kind: 'event', title, date, start: time, end, repeat: 'none', extId: null });
    }
    if (items.length > MAX_ITEMS) throw new Error(`Zu viele Einträge (${items.length}, max. ${MAX_ITEMS})`);
    return { items, skipped, past };
  }

  function parseFile(name, text, opts) {
    if (/\.ics$/i.test(name) || /^\s*BEGIN:VCALENDAR/i.test(text)) return parseICS(text, opts);
    if (/\.(csv|tsv|txt)$/i.test(name)) return parseCSV(text, opts);
    throw new Error('Nur .ics- oder .csv-Dateien');
  }

  return { parseICS, parseCSV, parseFile, expand, MAX_ITEMS };
})();
if (typeof module !== 'undefined') module.exports = LPImport;
