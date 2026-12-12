// @ts-check
/* LIFE OS – Life Planner, Rechenkern (ohne Oberfläche, in Node testbar).
   Muster wie CentPilot core.js: Datum als ISO "YYYY-MM-DD", Rechnen in UTC-Tagen, keine Abhängigkeiten.
   Datenmodell (state):
     tasks:  { id, title, emoji, color, due|null, time 'HH:MM'|null, dur (Minuten), prio 1..3 (1 = hoch), done, doneAt|null, repeat, goalId|null }
     events: { id, title, emoji, color, date, start 'HH:MM'|null, end 'HH:MM'|null, repeat, src? }
     src (nur bei Importen): { c: Quelle z. B. 'ics'|'csv', ext: externe ID|null, at: Importdatum }
     goals:  { id, title, emoji, image (data:image/…)|null, target|null (Anzahl erledigter Aufgaben), active }
     state:  { schema, name, headerImage|null, tasks, events, goals, focus: { 'YYYY-MM-DD': Fokus-Minuten } }
   repeat: 'none'|'daily'|'weekdays' (Mo–Fr)|'weekly'|'biweekly' (alle 2 Wochen)|'monthly'   */
const LP = (() => {
  const VERSION = '0.12.0';
  const SCHEMA = 2;
  const COLORS = ['cyan', 'violet', 'pink', 'orange', 'lime', 'sky'];
  const MAX_IMAGE = 600 * 1024; // Zeichen der data:-URL
  const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly'];
  const isWorkday = d => { const w = weekday(d); return w >= 1 && w <= 5; };
  const TOP_N = 3; // ADHS-freundlich: höchstens drei „wichtigste“ Aufgaben auf Heute

  // ---------- Datum ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const parts = s => s.split('-').map(Number);
  const isIso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDayNum(dayNum(s)) === s;
  const dayNum = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDayNum = n => { const t = new Date(n * 864e5); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const addMonths = (s, k) => { let [y, m, d] = parts(s); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return iso(y, m, Math.min(d, daysInMonth(y, m))); };
  const weekday = s => new Date(dayNum(s) * 864e5).getUTCDay(); // 0 = Sonntag
  const localToday = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  const isTime = s => s == null || (typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s));

  let seq = 0;
  const newId = p => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const empty = () => ({ schema: SCHEMA, tasks: [], events: [], goals: [], name: '', headerImage: null, focus: {} });

  // ---------- Emojis ----------
  // Schlüsselwort (klein, Wortanfang) → Emoji. Erste passende Regel gewinnt.
  const EMOJI_RULES = [
    ['arzt|zahnarzt|praxis|termin beim', '🩺'], ['apotheke|rezept abholen|medikament|tablette', '💊'],
    ['sport|training|gym|fitness|workout', '🏋️'], ['laufen|joggen|lauf', '🏃'], ['schwimm', '🏊'], ['rad|fahrrad', '🚴'], ['yoga|meditation', '🧘'],
    ['einkauf|einkaufen|supermarkt|rewe|edeka|lidl|aldi', '🛒'], ['koch|rezept|essen|abendessen|mittagessen|frühstück', '🍳'],
    ['müll|abfall', '🗑️'], ['putzen|aufräumen|staubsaug|wäsche', '🧹'], ['pflanz|garten|gießen', '🪴'],
    ['geburtstag|party|feier', '🎉'], ['geschenk', '🎁'], ['freund|treffen|spieleabend|date', '🫶'],
    ['frühschicht|spätschicht|nachtschicht|schicht|arbeit|büro|meeting|besprechung|tour|fahrer|dispo', '💼'], ['mail|e-mail|antworten', '✉️'], ['anruf|anrufen|telefon', '📞'],
    ['flug|flughafen|urlaub|reise|koffer', '✈️'], ['auto|tanken|werkstatt|tüv', '🚗'], ['zug|bahn|bus', '🚆'],
    ['geld|rechnung|überweis|bank|steuer|budget|miete', '💶'], ['unterlagen|dokument|formular|antrag', '📄'],
    ['lesen|buch', '📚'], ['lernen|kurs|schule|prüfung', '🎓'], ['film|serie|kino', '🎬'], ['musik|konzert', '🎵'],
    ['spiel|gaming|zocken|simulator', '🎮'], ['friseur|haare', '💇'], ['schlaf|bett|nickerchen', '😴'], ['wasser trinken|trinken', '💧'],
    ['hund|katze|tier', '🐾'], ['baby|kind|kita', '🧸'], ['paket|post|versand', '📦'], ['reparatur|reparieren|werkzeug', '🔧'],
  ].map(([words, emoji]) => ({ re: new RegExp('(^|[^a-zäöüß])(' + words + ')', 'i'), emoji }));
  const DEFAULT_EMOJI = { task: '✅', event: '📅', goal: '🎯' };
  function suggestEmoji(title, kind = 'task') {
    const t = String(title || '');
    for (const r of EMOJI_RULES) if (r.re.test(t)) return r.emoji;
    return DEFAULT_EMOJI[kind] || '✅';
  }
  const cleanEmoji = (e, kind, title) => {
    const s = typeof e === 'string' ? e.trim() : '';
    return s && s.length <= 16 && !/[<>&"'\w]/.test(s) ? s : suggestEmoji(title, kind);
  };
  const cleanColor = c => (COLORS.includes(c) ? c : COLORS[0]);
  function cleanImage(img) {
    if (img == null || img === '') return null;
    if (typeof img !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) throw new Error('Bildformat nicht unterstützt');
    if (img.length > MAX_IMAGE) throw new Error('Bild zu groß');
    return img;
  }

  // ---------- Prüfen ----------
  function cleanTitle(t) {
    const s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    if (!s) throw new Error('Titel fehlt');
    if (s.length > 200) throw new Error('Titel zu lang (max. 200 Zeichen)');
    return s;
  }
  function checkRepeat(r) { if (!REPEATS.includes(r)) throw new Error('Unbekannte Wiederholung: ' + r); return r; }

  // ---------- Aufgaben ----------
  function addTask(state, { title = '', due = null, time = null, dur = 30, prio = 2, repeat = 'none', goalId = null, emoji = null, color = null } = {}) {
    if (due != null && !isIso(due)) throw new Error('Ungültiges Datum');
    if (!isTime(time)) throw new Error('Uhrzeit im Format HH:MM');
    if (time && !due) throw new Error('Uhrzeit braucht ein Datum');
    if (!(Number.isInteger(dur) && dur >= 5 && dur <= 480)) throw new Error('Dauer zwischen 5 und 480 Minuten');
    if (![1, 2, 3].includes(prio)) throw new Error('Priorität muss 1, 2 oder 3 sein');
    checkRepeat(repeat);
    if (repeat !== 'none' && !due) throw new Error('Wiederholung braucht ein Fälligkeitsdatum');
    if (goalId && !state.goals.some(g => g.id === goalId)) throw new Error('Ziel nicht gefunden');
    const ti = cleanTitle(title);
    const t = { id: newId('t'), title: ti, emoji: cleanEmoji(emoji, 'task', ti), color: cleanColor(color), due, time: time || null, dur, prio, done: false, doneAt: null, repeat, goalId };
    state.tasks.push(t);
    return t;
  }

  function nextDue(due, repeat) {
    if (repeat === 'daily') return addDays(due, 1);
    if (repeat === 'weekdays') { let d = addDays(due, 1); while (!isWorkday(d)) d = addDays(d, 1); return d; }
    if (repeat === 'weekly') return addDays(due, 7);
    if (repeat === 'biweekly') return addDays(due, 14);
    if (repeat === 'monthly') return addMonths(due, 1);
    return null;
  }

  /* Erledigen. Wiederholende Aufgaben: die erledigte bleibt als Verlauf (für Ziele),
     eine neue Instanz mit dem nächsten Termin wird angelegt. */
  function completeTask(state, id, today = localToday()) {
    const t = state.tasks.find(x => x.id === id);
    if (!t) throw new Error('Aufgabe nicht gefunden');
    if (t.done) return null;
    t.done = true; t.doneAt = today;
    if (t.repeat !== 'none') {
      let due = nextDue(t.due, t.repeat);
      while (dayNum(due) < dayNum(today)) due = nextDue(due, t.repeat); // überfällige Serie nicht stapeln
      const copy = { ...t, id: newId('t'), due, done: false, doneAt: null };
      t.repeat = 'none';
      state.tasks.push(copy);
      return copy;
    }
    return null;
  }

  function undoTask(state, id) {
    const t = state.tasks.find(x => x.id === id);
    if (!t) throw new Error('Aufgabe nicht gefunden');
    t.done = false; t.doneAt = null;
  }

  function removeById(list, id) { const i = list.findIndex(x => x.id === id); if (i < 0) throw new Error('Nicht gefunden'); return list.splice(i, 1)[0]; }
  const deleteTask = (state, id) => removeById(state.tasks, id);

  // ---------- Termine ----------
  function addEvent(state, { title = '', date = '', start = null, end = null, repeat = 'none', emoji = null, color = null } = {}) {
    if (!isIso(date)) throw new Error('Ungültiges Datum');
    if (!isTime(start) || !isTime(end)) throw new Error('Uhrzeit im Format HH:MM');
    if (start && end && end < start) throw new Error('Ende liegt vor Beginn');
    checkRepeat(repeat);
    const ti = cleanTitle(title);
    const e = { id: newId('e'), title: ti, emoji: cleanEmoji(emoji, 'event', ti), color: cleanColor(color), date, start: start || null, end: end || null, repeat };
    state.events.push(e);
    return e;
  }
  const deleteEvent = (state, id) => removeById(state.events, id);

  function occursOn(ev, day) {
    const a = dayNum(ev.date), b = dayNum(day);
    if (b < a) return false;
    if (ev.repeat === 'none') return a === b;
    if (ev.repeat === 'daily') return true;
    if (ev.repeat === 'weekdays') return isWorkday(day);
    if (ev.repeat === 'weekly') return (b - a) % 7 === 0;
    if (ev.repeat === 'biweekly') return (b - a) % 14 === 0;
    if (ev.repeat === 'monthly') {
      const [, , d0] = parts(ev.date), [y, m, d] = parts(day);
      return d === Math.min(d0, daysInMonth(y, m));
    }
    return false;
  }

  function eventsOn(state, day) {
    return state.events.filter(e => occursOn(e, day))
      .sort((x, y) => (x.start || '99:99').localeCompare(y.start || '99:99') || x.title.localeCompare(y.title));
  }

  // ---------- Ziele ----------
  function addGoal(state, { title = '', target = null, emoji = null, image = null } = {}) {
    if (target != null && !(Number.isInteger(target) && target > 0)) throw new Error('Ziel-Anzahl muss eine positive ganze Zahl sein');
    const ti = cleanTitle(title);
    const g = { id: newId('g'), title: ti, emoji: cleanEmoji(emoji, 'goal', ti), image: cleanImage(image), target, active: true };
    state.goals.push(g);
    return g;
  }
  function deleteGoal(state, id) {
    const g = removeById(state.goals, id);
    state.tasks.forEach(t => { if (t.goalId === id) t.goalId = null; });
    return g;
  }
  function goalProgress(state, id) {
    const g = state.goals.find(x => x.id === id);
    if (!g) throw new Error('Ziel nicht gefunden');
    const linked = state.tasks.filter(t => t.goalId === id);
    const done = linked.filter(t => t.done).length;
    const open = linked.filter(t => !t.done).length;
    const pct = g.target ? Math.min(100, Math.round(done / g.target * 100)) : null;
    return { goal: g, done, open, pct };
  }

  // ---------- Bearbeiten ----------
  /* Ändern = prüfen wie beim Anlegen, dann übernehmen (id und Erledigt-Status bleiben). */
  function updateTask(state, id, patch) {
    const t = state.tasks.find(x => x.id === id); if (!t) throw new Error('Aufgabe nicht gefunden');
    const tmp = { ...state, tasks: [] };
    const n = addTask(tmp, { ...t, ...patch });
    Object.assign(t, { ...n, id: t.id, done: t.done, doneAt: t.doneAt });
    return t;
  }
  function updateEvent(state, id, patch) {
    const e = state.events.find(x => x.id === id); if (!e) throw new Error('Termin nicht gefunden');
    const n = addEvent({ events: [] }, { ...e, ...patch });
    Object.assign(e, { ...n, id: e.id });
    return e;
  }
  function updateGoal(state, id, patch) {
    const g = state.goals.find(x => x.id === id); if (!g) throw new Error('Ziel nicht gefunden');
    const n = addGoal({ goals: [] }, { ...g, ...patch });
    Object.assign(g, { ...n, id: g.id, active: g.active });
    return g;
  }
  function setHeaderImage(state, img) { state.headerImage = cleanImage(img); }

  // ---------- Zeitleiste und Fortschritt ----------
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fromMin = m => { m = Math.max(0, Math.min(m, 23 * 60 + 59)); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
  /* Termine und Aufgaben mit Uhrzeit eines Tages, nach Beginn sortiert. */
  function timeline(state, day) {
    const ev = eventsOn(state, day).filter(e => e.start).map(e => ({ kind: 'event', id: e.id, title: e.title, emoji: e.emoji, color: e.color, start: e.start, end: e.end, done: false, repeat: e.repeat }));
    const ts = state.tasks.filter(t => t.due === day && t.time).map(t => ({ kind: 'task', id: t.id, title: t.title, emoji: t.emoji, color: t.color, start: t.time, end: fromMin(toMin(t.time) + t.dur), done: t.done, repeat: t.repeat }));
    return [...ev, ...ts].sort((a, b) => toMin(a.start) - toMin(b.start) || (a.kind === 'event' ? -1 : 1) || a.title.localeCompare(b.title));
  }
  /* Tagesfortschritt: am Tag fällige Aufgaben (inkl. erledigter). Heute zählen auch Überfällige, die heute erledigt wurden. */
  function dayProgress(state, day) {
    const rel = state.tasks.filter(t => t.due === day || (t.done && t.doneAt === day && t.due && dayNum(t.due) < dayNum(day)));
    const done = rel.filter(t => t.done).length;
    return { done, total: rel.length, pct: rel.length ? Math.round(done / rel.length * 100) : 0 };
  }
  /* Montag bis Sonntag der Woche von day, mit Anzahl Einträgen je Tag. */
  function week(state, day) {
    const mon = addDays(day, -((weekday(day) + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      return { day: d, count: eventsOn(state, d).length + state.tasks.filter(t => !t.done && t.due === d).length };
    });
  }

  // ---------- Tag planen (klassischer Planer, ohne KI) ----------
  /* Verteilt offene Aufgaben ohne Uhrzeit in freie Lücken zwischen Terminen und Aufgaben mit Uhrzeit.
     Reihenfolge: Überfälliges und Wichtiges zuerst. Ändert nichts – liefert nur einen Vorschlag.
     opts: from/to = Planungsfenster, buffer = Minuten Puffer zwischen Blöcken, now = frühester Beginn (heute),
     overdue = Überfälliges und wichtige Aufgaben ohne Datum mit einplanen (sinnvoll nur für heute). */
  function planDay(state, day, { from = '08:00', to = '21:00', buffer = 10, now = null, overdue = true } = {}) {
    if (!isIso(day) || !isTime(from) || !isTime(to) || (now != null && !isTime(now))) throw new Error('Ungültige Planungsangaben');
    const busy = [];
    for (const e of eventsOn(state, day)) if (e.start) busy.push([toMin(e.start), toMin(e.end || fromMin(toMin(e.start) + 30))]);
    for (const t of state.tasks) if (t.due === day && t.time && !t.done) busy.push([toMin(t.time), toMin(t.time) + t.dur]);
    busy.sort((a, b) => a[0] - b[0]);
    const candidates = state.tasks.filter(t => !t.done && !t.time && (t.due === day || (overdue && ((t.due && dayNum(t.due) < dayNum(day)) || (!t.due && t.prio === 1)))))
      .sort((a, b) => (a.due && dayNum(a.due) < dayNum(day) ? 0 : 1) - (b.due && dayNum(b.due) < dayNum(day) ? 0 : 1) || byImportance(a, b));
    let start = toMin(from);
    if (now) start = Math.max(start, Math.ceil(toMin(now) / 5) * 5);
    const end = toMin(to);
    const plan = [], rest = [];
    const fits = (s, d) => busy.every(([a, b]) => s + d + buffer <= a || s >= b + buffer);
    for (const t of candidates) {
      let s = start, placed = false;
      while (s + t.dur <= end) {
        if (fits(s, t.dur)) { placed = true; break; }
        const clash = busy.filter(([a, b]) => !(s + t.dur + buffer <= a || s >= b + buffer)).reduce((m, [, b]) => Math.max(m, b + buffer), s + 5);
        s = Math.ceil(clash / 5) * 5;
      }
      if (placed) { plan.push({ id: t.id, title: t.title, emoji: t.emoji, time: fromMin(s), end: fromMin(s + t.dur) }); busy.push([s, s + t.dur]); busy.sort((a, b) => a[0] - b[0]); }
      else rest.push({ id: t.id, title: t.title, emoji: t.emoji });
    }
    plan.sort((a, b) => toMin(a.time) - toMin(b.time));
    return { day, plan, rest };
  }
  /* Übernimmt einen (ggf. vom Nutzer gekürzten) Vorschlag. Gibt die vorherigen Werte für „Rückgängig“ zurück. */
  function applyPlan(state, day, plan) {
    const before = [];
    for (const p of plan) {
      const t = state.tasks.find(x => x.id === p.id);
      if (!t || t.done || !isTime(p.time)) continue;
      before.push({ id: t.id, due: t.due, time: t.time });
      t.due = day; t.time = p.time;
    }
    return before;
  }
  function restore(state, before) { for (const b of before) { const t = state.tasks.find(x => x.id === b.id); if (t) { t.due = b.due; t.time = b.time; } } }

  // ---------- Heute ----------
  function greeting(hour, name = '') {
    const g = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Hallo' : hour < 22 ? 'Guten Abend' : 'Gute Nacht';
    return name ? `${g}, ${name}` : g;
  }

  const byImportance = (a, b) => a.prio - b.prio || (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);

  /* Alles, was die Startseite braucht – reine Berechnung, keine Seiteneffekte. */
  function todayView(state, day = localToday(), hour = 9) {
    const open = state.tasks.filter(t => !t.done);
    const untimed = open.filter(t => !(t.due === day && t.time)); // Aufgaben mit Uhrzeit stehen in der Zeitleiste
    const overdue = open.filter(t => t.due && dayNum(t.due) < dayNum(day)).sort(byImportance);
    const dueToday = open.filter(t => t.due === day).sort(byImportance);
    const undated = open.filter(t => !t.due).sort(byImportance);
    const top = [...overdue, ...dueToday, ...undated].filter(t => untimed.includes(t)).sort((a, b) => {
      const rank = t => (t.due && dayNum(t.due) <= dayNum(day) ? 0 : 1);
      return rank(a) - rank(b) || byImportance(a, b);
    }).slice(0, TOP_N);
    const doneToday = state.tasks.filter(t => t.done && t.doneAt === day).length;
    const hints = [];
    if (overdue.length) hints.push({ kind: 'overdue', text: overdue.length === 1 ? '1 Aufgabe ist überfällig.' : `${overdue.length} Aufgaben sind überfällig.` });
    const tomorrow = eventsOn(state, addDays(day, 1));
    if (tomorrow.length) hints.push({ kind: 'tomorrow', text: `Morgen: ${tomorrow.length} Termin${tomorrow.length > 1 ? 'e' : ''}, erster: ${tomorrow[0].title}${tomorrow[0].start ? ' um ' + tomorrow[0].start : ''}.` });
    return {
      day, weekday: weekday(day),
      greeting: greeting(hour, state.name),
      events: eventsOn(state, day),
      top, overdue, dueToday, doneToday,
      goals: state.goals.filter(g => g.active).map(g => goalProgress(state, g.id)),
      hints,
    };
  }

  // ---------- Sync: Ende-zu-Ende-Verschlüsselung (Muster CentPilot MP.seal / authCode) ----------
  // Sync-Passwort verlässt das Gerät nie. Daraus entstehen getrennt:
  //  - Schlüssel: PBKDF2-SHA-256, 600.000 Runden, Zufalls-Salz → AES-GCM-256 (verschlüsselt den Stand)
  //  - Prüfcode: PBKDF2-SHA-256, 600.000 Runden, festes Salz 'lifeos-auth-v1' (identifiziert das Konto beim Server)
  //  Aus dem Prüfcode lässt sich der Schlüssel nicht berechnen (anderes Salz, Einwegfunktion).
  const CRYPTO_V = 'lifeos-aesgcm-v1';
  const KDF_ROUNDS = 600000;
  const MIN_PASS = 12;
  const b64 = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  function checkPass(pass) { if (typeof pass !== 'string' || pass.length < MIN_PASS) throw new Error(`Sync-Passwort: mindestens ${MIN_PASS} Zeichen`); }
  async function kdf(pass, salt, usage) {
    const c = globalThis.crypto.subtle;
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, [usage === 'bits' ? 'deriveBits' : 'deriveKey']);
    const p = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KDF_ROUNDS };
    return usage === 'bits' ? new Uint8Array(await c.deriveBits(p, base, 256)) : c.deriveKey(p, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function syncCode(pass) {
    checkPass(pass);
    const bits = await kdf(pass, new TextEncoder().encode('lifeos-auth-v1'), 'bits');
    return b64(bits).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function seal(obj, pass) {
    checkPass(pass);
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = /** @type {CryptoKey} */ (await kdf(pass, salt, 'key'));
    const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { enc: CRYPTO_V, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  async function unseal(data, pass) {
    if (!data || data.enc !== CRYPTO_V) throw new Error('Unbekanntes Sync-Format');
    const key = /** @type {CryptoKey} */ (await kdf(pass, unb64(data.salt), 'key'));
    try { return JSON.parse(new TextDecoder().decode(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, key, unb64(data.ct)))); }
    catch { throw new Error('Entschlüsseln fehlgeschlagen. Stimmt das Sync-Passwort?'); }
  }
  /* Bilder bleiben im Gerät (Datenmenge, Datenschutz): vor dem Hochladen entfernen, nach dem Herunterladen lokale wieder einsetzen. */
  function forSync(state) { const o = JSON.parse(serialize(state)); o.headerImage = null; for (const g of o.goals) g.image = null; return o; }
  function fromSync(obj, local) {
    const s = parse(JSON.stringify(obj));
    s.headerImage = local.headerImage;
    for (const g of s.goals) { const l = local.goals.find(x => x.id === g.id); if (l) g.image = l.image; }
    return s;
  }
  /* Fingerabdruck des Inhalts (ohne Bilder) zum Erkennen lokaler Änderungen. */
  function fingerprint(state) { const t = JSON.stringify(forSync(state)); let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + t.length; }
  /* Entscheidung beim Sync. local = lokal geändert seit letztem Sync, remoteRev/knownRev = Revisionen. */
  const isEmpty = state => !state.tasks.length && !state.events.length && !state.goals.length;
  function syncAction({ knownRev, remoteRev, localChanged, localEmpty = false }) {
    if (remoteRev == null) return 'upload';            // noch nichts auf dem Server
    if (localEmpty && remoteRev !== knownRev) return 'download'; // neues, leeres Gerät: nichts zu verlieren
    if (remoteRev === knownRev) return localChanged ? 'upload' : 'none';
    return localChanged ? 'conflict' : 'download';     // Server neuer
  }

  // ---------- Erinnerungen ----------
  // Was jetzt fällig ist: Beginn liegt höchstens `lead` Minuten in der Zukunft und ist nicht älter als 5 Minuten.
  // seen = Schlüssel bereits gezeigter Erinnerungen (damit nichts doppelt kommt).
  function dueReminders(state, day, now, { lead = 10, seen = [] } = {}) {
    const n = toMin(now), skip = new Set(seen);
    return timeline(state, day)
      .filter(x => !x.done && toMin(x.start) - n <= lead && toMin(x.start) - n >= -5)
      .map(x => ({ ...x, key: `${day}|${x.kind}|${x.id}|${x.start}`, inMin: toMin(x.start) - n }))
      .filter(x => !skip.has(x.key));
  }

  // ---------- Wochenrückblick ----------
  function addFocus(state, day, minutes) {
    if (!isIso(day) || !(minutes > 0)) return;
    state.focus = state.focus || {};
    state.focus[day] = Math.min(24 * 60, (state.focus[day] || 0) + Math.round(minutes));
  }
  /* Woche Mo–So um `day`: erledigte Aufgaben je Tag, Fokus-Minuten, Serie (Tage in Folge bis heute mit mindestens einem Haken). */
  function weekReview(state, day) {
    const mon = addDays(day, -((weekday(day) + 6) % 7));
    const doneOn = d => state.tasks.filter(t => t.done && t.doneAt === d).length;
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(mon, i); return { day: d, done: doneOn(d), focus: (state.focus || {})[d] || 0 }; });
    let streak = 0; for (let d = day; doneOn(d) > 0 && streak < 366; d = addDays(d, -1)) streak++;
    const total = days.reduce((a, x) => a + x.done, 0), focus = days.reduce((a, x) => a + x.focus, 0);
    const best = days.reduce((a, x) => (x.done > a.done ? x : a), days[0]);
    return { from: mon, to: addDays(mon, 6), days, total, focus, streak, best: best.done ? best.day : null };
  }

  // ---------- Import (I1) ----------
  // Übernimmt neutrale Einträge aus import.js. Erkennt Dubletten über die externe ID
  // oder über gleichen Titel + Datum + Uhrzeit. dry = nur zählen, nichts ändern.
  const SRC = ['ics', 'csv'];
  const cleanSrc = v => v && SRC.includes(v.c) ? { c: v.c, ext: typeof v.ext === 'string' ? v.ext.slice(0, 260) : null, at: isIso(v.at) ? v.at : null } : null;
  const norm = t => String(t).trim().replace(/\s+/g, ' ').toLowerCase();
  function mergeImport(state, items, { source = 'ics', dry = false, today = localToday() } = {}) {
    if (!SRC.includes(source)) throw new Error('Unbekannte Quelle');
    const r = { added: 0, updated: 0, dupes: 0, events: 0, tasks: 0, errors: 0 };
    const target = dry ? JSON.parse(serialize(state)) : state;
    const byExt = new Map();
    for (const x of [...target.events, ...target.tasks]) if (x.src && x.src.ext) byExt.set(x.src.ext, x);
    const keyE = e => `${norm(e.title)}|${e.date}|${e.start || ''}`;
    const keyT = t => `${norm(t.title)}|${t.due || ''}`;
    const seenE = new Set(target.events.map(keyE)), seenT = new Set(target.tasks.filter(t => !t.done).map(keyT));
    for (const it of items) {
      try {
        const src = { c: source, ext: it.extId || null, at: today };
        const old = it.extId && byExt.get(it.extId);
        if (it.kind === 'event') {
          if (old && 'date' in old) {
            if (old.title === cleanTitle(it.title) && old.date === it.date && old.start === (it.start || null) && old.end === (it.end || null) && old.repeat === it.repeat) { r.dupes++; continue; }
            updateEvent(target, old.id, { title: it.title, date: it.date, start: it.start || null, end: it.end || null, repeat: it.repeat || 'none' }); old.src = src; r.updated++; continue;
          }
          if (seenE.has(keyE({ title: it.title, date: it.date, start: it.start }))) { r.dupes++; continue; }
          const e = addEvent(target, { title: it.title, date: it.date, start: it.start || null, end: it.end || null, repeat: it.repeat || 'none' });
          e.src = src; seenE.add(keyE(e)); if (src.ext) byExt.set(src.ext, e); r.added++; r.events++;
        } else if (it.kind === 'task') {
          if (old && 'due' in old) { r.dupes++; continue; }
          if (seenT.has(keyT({ title: it.title, due: it.due || null }))) { r.dupes++; continue; }
          const t = addTask(target, { title: it.title, due: it.due || null, time: it.due && it.time ? it.time : null });
          t.src = src; seenT.add(keyT(t)); if (src.ext) byExt.set(src.ext, t); r.added++; r.tasks++;
        } else r.errors++;
      } catch { r.errors++; }
    }
    return r;
  }

  // ---------- Speichern, Export, Löschen ----------
  function serialize(state) { return JSON.stringify({ app: 'lifeos', version: VERSION, ...state }); }
  function parse(json) {
    let o; try { o = JSON.parse(json); } catch { throw new Error('Keine gültige Datei'); }
    if (!o || o.app !== 'lifeos') throw new Error('Keine Life-OS-Datei');
    if (o.schema !== 1 && o.schema !== SCHEMA) throw new Error('Unbekannte Datenversion');
    const s = empty();
    s.name = typeof o.name === 'string' ? o.name.slice(0, 60) : '';
    try { s.headerImage = cleanImage(o.headerImage); } catch { s.headerImage = null; }
    const img = v => { try { return cleanImage(v); } catch { return null; } };
    for (const g of o.goals || []) { const ti = cleanTitle(g.title); s.goals.push({ id: String(g.id), title: ti, emoji: cleanEmoji(g.emoji, 'goal', ti), image: img(g.image), target: Number.isInteger(g.target) && g.target > 0 ? g.target : null, active: g.active !== false }); }
    const goalIds = new Set(s.goals.map(g => g.id));
    for (const t of o.tasks || []) { const ti = cleanTitle(t.title), due = isIso(t.due) ? t.due : null; s.tasks.push({ id: String(t.id), title: ti, emoji: cleanEmoji(t.emoji, 'task', ti), color: cleanColor(t.color), due, time: due && t.time && isTime(t.time) ? t.time : null, dur: Number.isInteger(t.dur) && t.dur >= 5 && t.dur <= 480 ? t.dur : 30, prio: [1, 2, 3].includes(t.prio) ? t.prio : 2, done: !!t.done, doneAt: isIso(t.doneAt) ? t.doneAt : null, repeat: REPEATS.includes(t.repeat) && due ? t.repeat : 'none', goalId: goalIds.has(t.goalId) ? t.goalId : null, ...(cleanSrc(t.src) ? { src: cleanSrc(t.src) } : {}) }); }
    if (o.focus && typeof o.focus === 'object') for (const [d, m] of Object.entries(o.focus)) if (isIso(d) && Number.isFinite(m) && m > 0) s.focus[d] = Math.min(24 * 60, Math.round(m));
    for (const e of o.events || []) if (isIso(e.date)) { const ti = cleanTitle(e.title); s.events.push({ id: String(e.id), title: ti, emoji: cleanEmoji(e.emoji, 'event', ti), color: cleanColor(e.color), date: e.date, start: e.start && isTime(e.start) ? e.start : null, end: e.end && isTime(e.end) ? e.end : null, repeat: REPEATS.includes(e.repeat) ? e.repeat : 'none', ...(cleanSrc(e.src) ? { src: cleanSrc(e.src) } : {}) }); }
    return s;
  }

  return { VERSION, SCHEMA, REPEATS, TOP_N, COLORS, empty, isIso, addDays, addMonths, localToday, weekday,
    suggestEmoji, addTask, completeTask, undoTask, deleteTask, nextDue, updateTask,
    addEvent, deleteEvent, occursOn, eventsOn, updateEvent,
    addGoal, deleteGoal, goalProgress, updateGoal, setHeaderImage,
    timeline, dayProgress, week, planDay, applyPlan, restore,
    greeting, todayView, serialize, parse, mergeImport, dueReminders, addFocus, weekReview,
    MIN_PASS, syncCode, seal, unseal, forSync, fromSync, fingerprint, syncAction, isEmpty };
})();
if (typeof module !== 'undefined') module.exports = LP;
