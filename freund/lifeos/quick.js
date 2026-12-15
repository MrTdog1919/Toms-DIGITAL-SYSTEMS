// @ts-check
/* LIFE OS – Schnell-Eingabe: versteht kurze Sätze wie
     „morgen 15 Uhr Zahnarzt“, „Fr 9:30–10 Teammeeting“, „Müll rausbringen jeden Montag“,
     „Steuer !! bis 31.1.“, „in 3 Tagen Paket abholen 20 min“.
   Reine Funktion, keine Netzwerkzugriffe, in Node testbar.
   Ergebnis: { kind: 'task'|'event', title, date|null, time|null, end|null, dur|null, prio, repeat, found: [Text der erkannten Teile] } */
const LPQuick = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const dayNum = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDayNum = n => { const t = new Date(n * 864e5); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const valid = s => fromDayNum(dayNum(s)) === s;
  const weekday = s => new Date(dayNum(s) * 864e5).getUTCDay();

  const DAYS = [['sonntag', 'sonntag', 'sonntags'], ['mo', 'montag', 'montags'], ['di', 'dienstag', 'dienstags'], ['mi', 'mittwoch', 'mittwochs'], ['do', 'donnerstag', 'donnerstags'], ['fr', 'freitag', 'freitags'], ['sa', 'samstag', 'samstags', 'sonnabend']];
  const dayIdx = w => DAYS.findIndex(names => names.includes(w.toLowerCase().replace(/\.$/, '')));
  const DAYRE = DAYS.flat().sort((a, b) => b.length - a.length).join('|');
  const EVENT_WORDS = /(^|\s)(termin|arzt|zahnarzt|meeting|besprechung|treffen|geburtstag|party|feier|konzert|kino|flug|zug|friseur|praxis|call|telefonat|date|essen gehen)(\s|$)/i;

  // nächstes Vorkommen dieses Wochentags nach heute („am Freitag“ an einem Freitag = in einer Woche)
  const nextWeekday = (today, wd) => addDays(today, (wd - weekday(today) + 7) % 7 || 7);
  const time = (h, m = 0) => (h >= 0 && h < 24 && m >= 0 && m < 60 ? `${pad(h)}:${pad(m)}` : null);
  const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);

  // Regeln: [Muster, Verarbeitung]. Jede Regel entfernt ihren Treffer aus dem Text.
  /** @param {string} input @param {{ today: string, now?: string|null }} opts */
  function parse(input, { today, now = null }) {
    let text = ` ${String(input || '').replace(/\s+/g, ' ').trim()} `;
    const r = { kind: 'task', title: '', date: null, time: null, end: null, dur: null, prio: 2, repeat: 'none', found: [] };
    const take = (re, fn) => { text = text.replace(re, (...m) => { const ok = fn(...m); if (ok === false) return m[0]; r.found.push(m[0].trim()); return ' '; }); };
    const year = +today.slice(0, 4);

    // Priorität
    take(/\s?!{1,3}(?=\s)|\s(?:wichtig|dringend)(?=\s)/i, () => { r.prio = 1; });
    // Wiederholung
    take(new RegExp(`\\s(?:jeden|jede|jedes|immer)\\s+(${DAYRE})\\.?(?=\\s)`, 'i'), (_, d) => { r.repeat = 'weekly'; r.date = weekday(today) === dayIdx(d) ? today : nextWeekday(today, dayIdx(d)); });
    take(new RegExp(`\\s(?:jeden|jede)\\s+(?:zweiten|2\\.)\\s+(${DAYRE})\\.?(?=\\s)`, 'i'), (_, d) => { r.repeat = 'biweekly'; r.date = weekday(today) === dayIdx(d) ? today : nextWeekday(today, dayIdx(d)); });
    take(/\s(alle (?:2|zwei) wochen|zweiwöchentlich|14-tägig|vierzehntägig|jede zweite woche)(?=\s)/i, () => { r.repeat = 'biweekly'; });
    take(/\s(werktags|jeden werktag|an werktagen|mo-fr|mo–fr|montags bis freitags)(?=\s)/i, () => { r.repeat = 'weekdays'; });
    take(/\s(täglich|jeden tag|jeden morgen|jeden abend)(?=\s)/i, () => { r.repeat = 'daily'; });
    take(/\s(wöchentlich|jede woche)(?=\s)/i, () => { r.repeat = 'weekly'; });
    take(/\s(monatlich|jeden monat)(?=\s)/i, () => { r.repeat = 'monthly'; });
    take(new RegExp(`\\s(${DAYS.map(d => d[2]).join('|')})(?=\\s)`, 'i'), (_, d) => { r.repeat = 'weekly'; r.date = weekday(today) === dayIdx(d) ? today : nextWeekday(today, dayIdx(d)); });
    // Zeitspanne „9:30–10“, „von 9 bis 10 Uhr“
    take(/\s(?:von\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\s*)?(?:-|–|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?(?=\s)/i, (_, h1, m1, h2, m2) => {
      const a = time(+h1, +(m1 || 0)), b = time(+h2, +(m2 || 0)); if (!a || !b || b <= a) return false; r.time = a; r.end = b; r.dur = toMin(b) - toMin(a);
    });
    // Uhrzeit „15 Uhr“, „15:30“, „um 9“, „9.30 Uhr“
    take(/\s(?:um\s+)?(\d{1,2})[:.](\d{2})(?:\s*uhr)?(?=\s)/i, (_, h, m) => { const t = time(+h, +m); if (!t || r.time) return false; r.time = t; });
    take(/\s(?:um\s+)?(\d{1,2})\s*uhr(?=\s)/i, (_, h) => { const t = time(+h); if (!t || r.time) return false; r.time = t; });
    take(/\sum\s+(\d{1,2})(?=\s)/i, (_, h) => { const t = time(+h); if (!t || r.time) return false; r.time = t; });
    take(/\s(früh|morgens|vormittags|mittags|nachmittags|abends)(?=\s)/i, (_, w) => { if (r.time) return false; r.time = { früh: '07:00', morgens: '08:00', vormittags: '10:00', mittags: '12:00', nachmittags: '15:00', abends: '19:00' }[w.toLowerCase()]; });
    // Dauer „45 min“, „1h“, „1,5 Std“, „2 Stunden“
    take(/\s(\d+(?:[.,]\d+)?)\s*(h|std\.?|stunden?|min\.?|minuten?)(?=\s)/i, (_, n, u) => { const v = parseFloat(n.replace(',', '.')); const m = /^m/i.test(u) ? v : v * 60; if (!(m >= 5 && m <= 480)) return false; r.dur = Math.round(m / 5) * 5; });
    // Datum
    take(/\s(heute)(?=\s)/i, () => { r.date = today; });
    take(/\s(übermorgen)(?=\s)/i, () => { r.date = addDays(today, 2); });
    take(/\s(morgen)(?=\s)/i, () => { r.date = addDays(today, 1); });
    take(/\sin\s+(\d{1,3})\s+(tag|tagen|woche|wochen)(?=\s)/i, (_, n, u) => { r.date = addDays(today, +n * (/^w/i.test(u) ? 7 : 1)); });
    take(/\s(?:am\s+|bis\s+|ab\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/, (_, d, m, y) => {
      let yy = y ? (y.length === 2 ? 2000 + +y : +y) : year; let s = iso(yy, +m, +d);
      if (!valid(s)) return false; if (!y && s < today) s = iso(yy + 1, +m, +d); if (!valid(s)) return false; r.date = s;
    });
    take(new RegExp(`\\s(?:(nächsten|nächste|kommenden)\\s+)?(?:am\\s+)?(${DAYRE})\\.?(?=\\s)`, 'i'), (_, next, d) => { if (r.date) return false; r.date = nextWeekday(today, dayIdx(d)); });
    take(/\s(nächste woche)(?=\s)/i, () => { if (r.date) return false; r.date = nextWeekday(today, 1); });

    // Titel: Rest, Füllwörter am Rand weg
    let title = text.replace(/\s+/g, ' ').trim().replace(/^(am|um|bis|ab|und|,|-)\s+/i, '').replace(/\s+(am|um|bis|ab|und|,|-)$/i, '').trim();
    if (/^termin\b/i.test(title)) { r.kind = 'event'; title = title.replace(/^termin:?\s*/i, '') || 'Termin'; }
    r.title = title.charAt(0).toUpperCase() + title.slice(1);
    if (r.kind !== 'event' && (r.end || (r.time && EVENT_WORDS.test(` ${title} `)))) r.kind = 'event';
    if (r.repeat !== 'none' && !r.date) r.date = today;
    if ((r.time || r.dur) && !r.date) r.date = now && r.time && r.time < now ? addDays(today, 1) : today;
    return r;
  }

  // Für die Vorschau: Satz, der beschreibt, was angelegt wird
  /** @param {ReturnType<typeof parse>} r @param {{ today: string }} opts */
  function describe(r, { today }) {
    if (!r.title) return '';
    const day = !r.date ? 'ohne Datum' : r.date === today ? 'heute' : r.date === addDays(today, 1) ? 'morgen' : `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][weekday(r.date)]} ${+r.date.slice(8)}.${+r.date.slice(5, 7)}.`;
    const bits = [r.kind === 'event' ? '📅 Termin' : '✅ Aufgabe', day];
    if (r.time) bits.push(r.end ? `${r.time}–${r.end}` : r.time);
    if (r.dur && !r.end) bits.push(`${r.dur} Min.`);
    if (r.repeat !== 'none') bits.push({ daily: '🔁 täglich', weekdays: '🔁 werktags', weekly: '🔁 wöchentlich', biweekly: '🔁 alle 2 Wochen', monthly: '🔁 monatlich' }[r.repeat]);
    if (r.prio === 1) bits.push('❗ wichtig');
    return bits.join(' · ');
  }

  return { parse, describe };
})();
if (typeof module !== 'undefined') module.exports = LPQuick;
