/* LIFE OS v0.2 – Oberfläche. Nutzertexte nur über textContent, nie als HTML. */
(() => {
  const KEY = 'lifeos.v1';
  const SKEY = 'lifeos.sync';
  const SYNC_URL = 'https://xjcbnvznnmyiwikqzwwm.supabase.co/functions/v1/lifeos-sync';
  const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const WD2 = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const REPEAT = { none: 'einmalig', daily: 'täglich', weekdays: 'werktags (Mo–Fr)', weekly: 'wöchentlich', biweekly: 'alle 2 Wochen', monthly: 'monatlich' };
  const PRIO = { 1: '🔥 Wichtig', 2: 'Normal', 3: 'Irgendwann' };
  const EMOJIS = '✅ 📅 🎯 💼 🛒 🍳 🩺 💊 🏋️ 🏃 🧘 🚴 🧹 🗑️ 🪴 🧺 📞 ✉️ 💶 📄 📚 🎓 🎮 🎬 🎵 ✈️ 🚗 🚆 🎉 🎁 🫶 💇 😴 💧 🐾 🧸 📦 🔧 ☕ 🍕 🥗 🌙 ☀️ ⭐ 💡 🧠 ❤️ 🔥'.split(' ');
  const PRAISE = ['Stark! 🎉', 'Erledigt ✨', 'Weiter so 💪', 'Abgehakt ✅', 'Super 🙌'];
  const { importSheet, importHelp, quickBar, startFocus, focusGet, focusView, weekCard, remindSection, checkReminders, privacySheet } = LifeFeatures;
  // Eingebettet in CentPilot (Mehr → Planen, ?embed=1): Farben und Schrift von CentPilot, Bereichs-Navigation oben,
  // kein eigenes „+“ – das „+“ unten in CentPilot schickt eine Nachricht (gleicher Ursprung). Allein geöffnet bleibt alles wie bisher.
  const QS = new URLSearchParams(location.search);
  const EMBED = QS.get('embed') === '1';
  const STILL = EMBED && QS.get('motion') === 'reduce';
  const BRIDGE = EMBED && QS.get('bridge') === '1'; // unsichtbar für die KI-Zentrale: kein eigener Abgleich, keine Erinnerungen
  let ext = []; // Google-Kalender-Termine von CentPilot (nur anzeigen, nicht gespeichert)
  let extBis = ''; // so weit voraus sind sie geladen
  let geld = null; // feste Zahlungen und geschätzter Kontostand je Tag von CentPilot (nur anzeigen, nicht gespeichert)
  const LOESCH_MS = ({ 10: 10000, 20: 20000 })[QS.get('loesch')] || 2000; // Hinweis nach dem Löschen, einstellbar in CentPilot
  if (EMBED) {
    const root = document.documentElement, th = QS.get('theme');
    const mq = matchMedia('(prefers-color-scheme: light)');
    const light = () => root.classList.toggle('lt', th === 'light' || (th !== 'dark' && mq.matches));
    root.classList.add('embed'); root.classList.toggle('still', STILL); root.classList.toggle('cp-contrast',QS.get('contrast')==='1'); light();
    { const ak = QS.get('akzent') || ''; if (/^[a-z]{3,12}$/.test(ak)) root.dataset.akzent = ak; } // Farbwahl aus CentPilot
    if (!th && mq.addEventListener) mq.addEventListener('change', light);
    const nav = document.querySelector('.tabs');
    if (nav) {
      nav.setAttribute('aria-label', 'Bereiche in Planen');
      const opt = nav.querySelector('a[data-tab=mehr]'); if (opt) opt.lastChild.textContent = 'Optionen';
      document.body.insertBefore(nav, document.getElementById('hero'));
    }
    // Brücke für die KI-Zentrale in CentPilot: nur vom eigenen Elternfenster (gleicher Ursprung).
    // cp-add: Eingabefenster öffnen · cp-do: bestätigten Vorschlag anlegen · cp-get: kurzer Überblick für die KI (nur Titel/Zeiten)
    const reply = (e, msg) => e.source.postMessage(msg, e.origin === 'null' ? '*' : e.origin);
    addEventListener('message', e => {
      if (e.origin !== location.origin || e.source !== parent || !e.data) return;
      const d = e.data;
      if (d.type === 'cp-add') return document.getElementById('fab').click();
      if (d.type === 'cp-gcal') { ext = (Array.isArray(d.events) ? d.events : []).filter(x => x && typeof x.date === 'string' && typeof x.title === 'string').slice(0, 1500); extBis = typeof d.bis === 'string' ? d.bis : ''; return kalNeu(); }
      if (d.type === 'cp-geld') { geld = d.geld && d.geld.tage && d.geld.stand ? d.geld : null; return kalNeu(); }
      if (d.type === 'cp-get') { state = fresh(); return reply(e, { type: 'cp-info', id: d.id, info: bridgeInfo() }); }
      if (d.type === 'cp-do') {
        try {
          const x = d.data || {}, k = d.kind;
          state = fresh(); // immer vom gespeicherten Stand ausgehen (Planen kann inzwischen etwas geändert haben)
          const item = k === 'task' ? LP.addTask(state, { title: x.title, due: x.due || null, time: x.time || null, prio: x.prio || 2 })
            : k === 'event' ? LP.addEvent(state, { title: x.title, date: x.date, start: x.start || null, end: x.end || null })
            : k === 'goal' ? LP.addGoal(state, { title: x.title, target: x.target || null })
            // Ändern, Löschen, Abhaken vorhandener Einträge (id aus cp-get), nur nach Bestätigung in CentPilot
            : k === 'task-done' ? (LP.completeTask(state, x.id) || true)
            : k === 'task-del' ? LP.deleteTask(state, x.id)
            : k === 'task-upd' ? LP.updateTask(state, x.id, x.patch || {})
            : k === 'event-del' ? LP.deleteEvent(state, x.id)
            : k === 'event-upd' ? LP.updateEvent(state, x.id, x.patch || {})
            : null;
          if (!item) throw new Error('Unbekannte Aktion');
          animate = true; save(); render();
          reply(e, { type: 'cp-done', id: d.id, ok: true });
        } catch (er) { reply(e, { type: 'cp-done', id: d.id, ok: false, error: er.message }); }
      }
    });
  }
  const reduced = () => STILL || matchMedia('(prefers-reduced-motion: reduce)').matches;

  let state;
  try { const raw = localStorage.getItem(KEY); state = raw ? LP.parse(raw) : LP.empty(); } catch { state = LP.empty(); }
  let canStore = true;
  function fresh() { try { const raw = localStorage.getItem(KEY); return raw ? LP.parse(raw) : LP.empty(); } catch { return state; } }
  function save() {
    try { localStorage.setItem(KEY, LP.serialize(state)); canStore = true; scheduleSync(); }
    catch { if (canStore) toast('Speicher voll oder gesperrt – Bilder kleiner wählen.'); canStore = false; }
  }
  let day = LP.localToday();
  let animate = true;

  // ---------- Hilfen ----------
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val); // CSSOM statt Attribut (CSP)
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const today = () => LP.localToday();
  const nice = d => { const [y, m, dd] = d.split('-'); return `${WD[LP.weekday(d)]}, ${+dd}.${+m}.${y === today().slice(0, 4) ? '' : y}`; };
  const short = d => d === today() ? 'heute' : d === LP.addDays(today(), 1) ? 'morgen' : d === LP.addDays(today(), -1) ? 'gestern' : `${+d.slice(8)}.${+d.slice(5, 7)}.`;
  const nowHM = () => { const t = new Date(); return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  function toast(msg, action = null, ms = 0) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const t = h('div', { class: 'toast', role: 'status' }, msg, action && h('button', { class: 'undo', onclick: () => { t.remove(); action.fn(); } }, action.label));
    document.body.append(t); setTimeout(() => t.remove(), ms || (action ? 6000 : 2200));
  }
  /* Rückgängig über einen Schnappschuss des ganzen Stands (klein, nur lokal). */
  function undoable(msg, fn, ms = 0) {
    const snap = LP.serialize(state);
    const r = act(fn);
    toast(msg, { label: '↩️ Rückgängig', fn: () => { state = LP.parse(snap); save(); render(); toast('Wiederhergestellt'); } }, ms);
    return r;
  }
  function act(fn) { try { const r = fn(); save(); render(); return r; } catch (e) { toast(e.message); } }
  const enter = (el, i) => { if (animate && !reduced()) { el.classList.add('enter'); el.style.animationDelay = Math.min(i, 10) * 40 + 'ms'; } return el; };

  function ask(text, yes = 'Ja') {
    return new Promise(done => {
      const close = v => { d.remove(); done(v); };
      const d = h('div', { class: 'scrim dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': text, onkeydown: e => e.key === 'Escape' && close(false) },
        h('div', { class: 'card' }, h('p', {}, text),
          h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => close(true) }, yes), h('button', { class: 'btn', onclick: () => close(false) }, 'Abbrechen'))));
      document.body.append(d); d.querySelector('button').focus();
    });
  }

  function confetti(from) {
    if (reduced() || !from) return;
    const r = from.getBoundingClientRect();
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * 2 * i / 14, dist = 40 + Math.random() * 40;
      const p = h('span', { class: 'confetti', 'aria-hidden': 'true', style: { left: r.left + r.width / 2 - 8 + 'px', top: r.top + r.height / 2 - 8 + 'px', '--dx': Math.cos(a) * dist + 'px', '--dy': Math.sin(a) * dist + 'px', '--rot': (Math.random() * 360 | 0) + 'deg' } }, ['🎉', '✨', '⭐', '💙'][i % 4]);
      document.body.append(p); setTimeout(() => p.remove(), 900);
    }
  }

  /* Bild im Gerät verkleinern (JPEG). Nichts wird hochgeladen. */
  async function shrink(file, max) {
    if (!file || !/^image\//.test(file.type)) throw new Error('Bitte ein Bild wählen');
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.8, 0.65, 0.5, 0.35]) { const url = c.toDataURL('image/jpeg', q); if (url.length < 550 * 1024) return url; }
    throw new Error('Bild zu groß');
  }

  function ring(pct, label) {
    const NS = 'http://www.w3.org/2000/svg', R = 28, C = 2 * Math.PI * R;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('aria-hidden', 'true');
    for (const cls of ['bgc', 'fg']) { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 32); c.setAttribute('cy', 32); c.setAttribute('r', R); c.setAttribute('class', cls); if (cls === 'fg') { c.style.strokeDasharray = C; c.style.strokeDashoffset = C; requestAnimationFrame(() => requestAnimationFrame(() => { c.style.strokeDashoffset = C * (1 - pct / 100); })); } svg.append(c); }
    return h('div', { class: 'ring', role: 'img', 'aria-label': label }, svg, h('b', {}, `${pct}%`));
  }

  // ---------- Bausteine ----------
  function taskItem(t, i = 0, { focusBtn = false } = {}) {
    const late = !t.done && t.due && t.due < today();
    const meta = [t.due && (late ? `⚠️ seit ${short(t.due)}` : short(t.due)), t.time && `${t.time} · ${t.dur} Min.`, t.repeat !== 'none' && '🔁 ' + REPEAT[t.repeat], t.src && '📥 importiert'].filter(Boolean).join(' · ');
    const check = h('button', { class: 'check', role: 'checkbox', 'aria-checked': String(t.done), 'aria-label': `${t.title} erledigt`, onclick: e => toggle(t, e.currentTarget) });
    return enter(h('div', { class: `item c-${t.color}${t.done ? ' done' : ''}${t.prio === 1 ? ' p1' : ''}`, 'data-id': t.id },
      check, h('span', { class: 'emo'+(EMBED&&t.emoji==='✅'?' cp-default-task':''), 'aria-hidden': 'true' }, EMBED&&t.emoji==='✅'?'✓':t.emoji),
      h('button', { class: 'body', 'aria-label': `${t.title} bearbeiten`, onclick: () => sheet('task', t) }, h('span', { class: 't' }, t.title), meta && h('span', { class: 'm' }, meta)),
      focusBtn && !t.done && h('button', { class: 'go', 'aria-label': `Fokus für ${t.title} starten`, title: 'Fokus starten', onclick: () => startFocus(t) }, '⏱️')), i);
  }
  function eventItem(e, i = 0) {
    const time = e.start ? (e.end ? `${e.start}–${e.end}` : e.start) : 'ganztägig';
    return enter(h('div', { class: `item c-${e.color}` }, h('span', { class: 'emo', 'aria-hidden': 'true' }, e.emoji),
      h('button', { class: 'body', 'aria-label': `${e.title} bearbeiten`, onclick: () => sheet('event', e) }, h('span', { class: 't' }, e.title), h('span', { class: 'm' }, time + (e.repeat !== 'none' ? ' · 🔁 ' + REPEAT[e.repeat] : '') + (e.src ? ' · 📥 importiert' : '')))), i);
  }
  function goalCard(g, i = 0) {
    const p = LP.goalProgress(state, g.id);
    const cover = h('div', { class: 'cover', 'aria-hidden': 'true', style: g.image ? { backgroundImage: `url("${g.image}")` } : {} }, g.image ? '' : g.emoji);
    return enter(h('button', { class: 'goal', 'aria-label': `Ziel ${g.title} bearbeiten`, onclick: () => sheet('goal', g) }, cover,
      h('div', { class: 'gb' }, h('div', { class: 't' }, `${g.image ? g.emoji + ' ' : ''}${g.title}`),
        h('div', { class: 'm muted' }, g.target ? `${p.done} von ${g.target} geschafft` : `${p.done} erledigt · ${p.open} offen`),
        p.pct != null && h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': p.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': g.title }, h('i', { style: { width: p.pct + '%' } })))), i);
  }
  const empty = (big, text, ...extra) => h('div', { class: 'empty' }, h('span', { class: 'big', 'aria-hidden': 'true' }, big), h('p', {}, text), extra);

  function toggle(t, btn) {
    if (t.done) { act(() => LP.undoTask(state, t.id)); return; }
    btn.setAttribute('aria-checked', 'true'); btn.classList.add('pop'); confetti(btn);
    setTimeout(() => {
      const next = act(() => LP.completeTask(state, t.id, today()));
      toast(next ? `${PRAISE[Math.random() * PRAISE.length | 0]} Nächstes Mal: ${short(next.due)}` : PRAISE[Math.random() * PRAISE.length | 0]);
    }, reduced() ? 0 : 380);
  }

  // ---------- Kalender (v0.15.0) ----------
  // Woche oder Monat. Wischen, ‹ › oder Pfeiltasten gleiten in die Zukunft (oder zurück). Darunter der Ausblick für den gezeigten Zeitraum.
  // Der gewählte Tag wandert mit, so passt der Plan darunter immer zum Kalender.
  const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const KAL_KEY = 'lifeos.kal';
  let monat = false; try { monat = localStorage.getItem(KAL_KEY) === 'monat'; } catch { /* Woche */ }
  const montag = d => LP.addDays(d, -((LP.weekday(d) + 6) % 7));
  const erster = d => d.slice(0, 8) + '01';
  const blatt = (d, k) => { if (!k) return d; if (!monat) return LP.addDays(d, 7 * k); const e = LP.addMonths(erster(d), k); return e === erster(today()) ? today() : e; };
  const spanne = d => { const a = monat ? erster(d) : montag(d); return [a, monat ? LP.addDays(LP.addMonths(a, 1), -1) : LP.addDays(a, 6)]; };
  const euro = x => geld && geld.verborgen ? '••• €' : Math.round(x).toLocaleString('de-DE') + ' €';
  const zahlungen = d => (geld && geld.tage[d]) || [];
  const mz = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  function kalTitel(d) {
    const [a, b] = spanne(d), jahr = b.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + b.slice(0, 4), m = x => MON[+x.slice(5, 7) - 1];
    if (monat) return `${m(a)} ${a.slice(0, 4)}`;
    return a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}.–${+b.slice(8)}. ${m(b)}${jahr}` : `${+a.slice(8)}. ${m(a).slice(0, 3)} – ${+b.slice(8)}. ${m(b).slice(0, 3)}${jahr}`;
  }
  function kalBlatt(k) {
    const d0 = blatt(day, k), [a] = spanne(d0), von = montag(a);
    const tage = []; for (let i = 0; i < (monat ? 6 : 1); i++) tage.push(...LP.week(state, LP.addDays(von, 7 * i)));
    return h('div', { class: 'week' + (monat ? ' monat' : ''), ...(k ? { inert: true, 'aria-hidden': 'true' } : { role: 'group', 'aria-label': 'Tag wählen' }) }, tage.map(w => {
      const n = w.count + ext.filter(e => e.date === w.day).length, z = zahlungen(w.day), fremd = monat && w.day.slice(0, 7) !== a.slice(0, 7);
      const ab = z.some(x => x[1] < 0), zu = z.some(x => x[1] > 0);
      return h('button', { type: 'button', class: (n ? 'has' : '') + (w.day === today() ? ' today' : '') + (fremd ? ' fremd' : ''), 'data-tag': w.day, 'aria-pressed': String(w.day === d0),
        'aria-label': nice(w.day) + (n ? `, ${mz(n, 'Eintrag', 'Einträge')}` : '') + (ab ? ', Zahlung fällig' : '') + (zu ? ', Geld kommt' : ''),
        onclick: () => { day = w.day; animate = true; render(); fokus(GEWAEHLT); } },
        !monat && h('small', {}, WD2[LP.weekday(w.day)]), h('b', {}, +w.day.slice(8)), h('span', { class: 'mk' }, h('i', {}), ab && h('em', { class: 'ab' }), zu && h('em', { class: 'zu' })));
    }));
  }
  /* Was kommt im gezeigten Zeitraum? Nur ab heute, Geld immer als Schätzung. */
  function ausblick() {
    const [a, b] = spanne(day), t0 = today(); if (b < t0) return null;
    const tage = []; for (let d = a < t0 ? t0 : a; d <= b; d = LP.addDays(d, 1)) tage.push(d);
    const nT = tage.reduce((x, d) => x + LP.eventsOn(state, d).length, 0) + ext.filter(e => e.date >= tage[0] && e.date <= b).length;
    const nA = state.tasks.filter(t => !t.done && t.due && t.due >= tage[0] && t.due <= b).length;
    const zeile = (cls, text, art) => h('p', { class: art || null }, h('span', { class: 'mk', 'aria-hidden': 'true' }, cls === 'i' ? h('i', {}) : cls && h('em', { class: cls })), h('span', {}, text));
    const out = [zeile('i', nT || nA ? [nT && mz(nT, 'Termin', 'Termine'), nA && mz(nA, 'Aufgabe', 'Aufgaben')].filter(Boolean).join(' · ') : 'Keine Termine und Aufgaben')];
    if (geld && tage[0] <= geld.bis) {
      const z = tage.flatMap(zahlungen), ab = -z.filter(x => x[1] < 0).reduce((x, y) => x + y[1], 0), zu = z.filter(x => x[1] > 0).reduce((x, y) => x + y[1], 0);
      if (ab) out.push(zeile('ab', `${euro(ab)} gehen fest ab`));
      if (zu) out.push(zeile('zu', `${euro(zu)} kommen rein`));
      if (!ab && !zu) out.push(zeile('ab', 'Keine festen Zahlungen'));
      const da = tage.filter(d => d in geld.stand);
      const fehlt = [!geld.fix && 'Fixkosten', !geld.ein && 'regelmäßigen Einnahmen'].filter(Boolean);
      if (fehlt.length) out.push(zeile('', `Für den Kontostand fehlen noch deine ${fehlt.join(' und ')} (unter „Mehr“ eintragen).`, 'muted')); // sonst stünde dort ein Minus, das nicht stimmt
      else if (da.length) {
        const letzter = da[da.length - 1], tief = da.reduce((x, d) => geld.stand[d] < geld.stand[x] ? d : x, da[0]), kurz = d => `${+d.slice(8)}.${+d.slice(5, 7)}.`;
        out.push(zeile('', h('span', {}, `Am ${kurz(letzter)} etwa `, h('b', {}, euro(geld.stand[letzter])), ' auf dem Konto')));
        if (geld.stand[tief] < geld.puffer) out.push(zeile('', geld.stand[tief] < 0 ? `Achtung: Am ${kurz(tief)} könnte das Konto im Minus sein.` : `Am ${kurz(tief)} wird es knapp, unter deinem Puffer.`, 'knapp'));
      }
    } else if (geld) out.push(zeile('', 'So weit reicht die Vorschau auf dein Geld noch nicht.', 'muted'));
    if (extBis && b > extBis) out.push(zeile('', `Google-Termine sind bis ${short(extBis)}${extBis.slice(0, 4)} geladen.`, 'muted'));
    return h('div', { class: 'ausblick', id: 'ausblick' }, h('b', { class: 'ab-t' }, 'Ausblick'), out);
  }
  function kalender() {
    const [a, b] = spanne(day), t0 = today(), wort = monat ? 'Monat' : 'Woche';
    const pfeil = (k, t) => h('button', { type: 'button', class: 'kal-pf', 'data-kal': k, 'aria-label': t, onclick: () => gleite(k, `[data-kal="${k}"]`) }, k < 0 ? '‹' : '›');
    const band = h('div', { class: 'kal-band' }, kalBlatt(-1), kalBlatt(0), kalBlatt(1));
    const fenster = h('div', { class: 'kal-fenster' }, band);
    kalWischen(fenster, band);
    return h('section', { class: 'kal', 'data-noswipe': true, 'aria-label': 'Kalender', onkeydown: e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || !e.target.dataset.tag) return;
      e.preventDefault(); if (gleitEnde) gleitEnde();
      const ziel = LP.addDays(e.target.dataset.tag, e.key === 'ArrowRight' ? 1 : -1), da = () => document.querySelector(`.week:not([inert]) [data-tag="${ziel}"]`);
      if (!da() || monat && ziel.slice(0, 7) !== day.slice(0, 7)) { day = ziel; animate = true; render(); } if (da()) da().focus();
    } },
      h('div', { class: 'kal-kopf' }, pfeil(-1, monat ? 'Voriger Monat' : 'Vorige Woche'), h('b', { class: 'kal-titel' }, kalTitel(day)), pfeil(1, monat ? 'Nächster Monat' : 'Nächste Woche'),
        h('span', { class: 'kal-re' }, h('button', { type: 'button', class: 'kal-kn' + (t0 < a || t0 > b ? '' : ' leer'), 'data-kal': 'heute', onclick: () => { day = t0; animate = true; render(); fokus(GEWAEHLT); } }, 'Heute'), // behält seinen Platz, damit die Pfeile nicht wandern
          h('button', { type: 'button', class: 'kal-kn', 'data-kal': 'art', 'aria-label': monat ? 'Nur die Woche zeigen' : 'Ganzen Monat zeigen', onclick: () => { monat = !monat; try { localStorage.setItem(KAL_KEY, monat ? 'monat' : 'woche'); } catch { /* gilt nur bis zum Schließen */ } render(); fokus('[data-kal=art]'); } }, monat ? 'Woche' : 'Monat'))),
      monat && h('div', { class: 'kal-wt', 'aria-hidden': 'true' }, [1, 2, 3, 4, 5, 6, 0].map(i => h('small', {}, WD2[i]))),
      fenster, ausblick());
  }
  const GEWAEHLT = '.week:not([inert]) [aria-pressed=true]';
  const fokus = sel => { const el = document.querySelector(sel); if (el) el.focus({ preventScroll: true }); };
  /* Neuen Zeitraum vorlesen lassen (Bildschirmleser). Das Element bleibt stehen, sonst wird nichts gelesen. */
  let sprecher = null;
  function ansagen(text) {
    if (!sprecher) document.body.append(sprecher = h('div', { class: 'nur-lesen', role: 'status' }));
    sprecher.textContent = text;
  }
  let gleitEnde = null, gleitUhr = 0, gleitAb = 0; // laufendes Gleiten: sofort abschließen, Uhr, Beginn
  let zug = null, gezogen = 0; // Finger oder Maus auf dem Kalender, Ende des letzten Wischens
  let spaeter = false; // neue Angaben von CentPilot kamen mitten in der Bewegung
  /* Ein Blatt weiter (k = 1) oder zurück (k = -1). Ohne Bewegung (Einstellung oder Gerät) springt es sofort. */
  function gleite(k, danach) {
    if (gleitEnde) gleitEnde();
    const band = document.querySelector('.kal-band');
    const fertig = () => { clearTimeout(gleitUhr); gleitEnde = null; day = blatt(day, k); animate = true; render(); ansagen(kalTitel(day)); if (danach) fokus(danach); };
    if (!band || reduced()) return fertig();
    gleitEnde = fertig; gleitAb = Date.now();
    band.style.transition = 'transform .3s cubic-bezier(.2,.8,.2,1)'; band.style.transform = `translateX(${k > 0 ? -200 : 0}%)`; gleitUhr = setTimeout(fertig, 310);
  }
  // Wer schon weitertippt, während es noch gleitet, meint den neuen Zeitraum.
  document.addEventListener('click', () => { if (gleitEnde && Date.now() - gleitAb > 60) gleitEnde(); }, true);
  function kalWischen(fenster, band) {
    fenster.addEventListener('pointerdown', e => {
      if (e.button > 0) return; const spaet = !!gleitEnde; if (spaet) clearTimeout(gleitUhr); // nächstes Wischen beginnt, bevor das letzte fertig ist
      zug = { x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, an: false, spaet, fenster, band };
    });
    fenster.addEventListener('pointermove', e => {
      if (!zug) return; if (!e.buttons) return kalLos({ type: 'pointercancel' }); // Maustaste außerhalb losgelassen
      const dx = e.clientX - zug.x;
      if (!zug.an) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - zug.y)) return; zug.an = true; try { fenster.setPointerCapture(e.pointerId); } catch { /* geht auch ohne */ } }
      zug.dx = dx; if (!zug.spaet && !reduced()) { band.style.transition = 'none'; band.style.transform = `translateX(calc(-100% + ${dx}px))`; }
    });
    fenster.addEventListener('click', e => { if (Date.now() - gezogen < 100) { e.preventDefault(); e.stopPropagation(); } }, true); // Wischen ist kein Antippen
  }
  function kalLos(e) {
    const w = zug; if (!w) return; zug = null; if (w.an) gezogen = Date.now();
    const weit = Math.abs(w.dx) > w.fenster.clientWidth * .22 || Math.abs(w.dx) / Math.max(1, Date.now() - w.t) > .45 && Math.abs(w.dx) > 24;
    if (w.an && weit && e.type === 'pointerup') return gleite(w.dx < 0 ? 1 : -1);
    if (w.spaet) { if (gleitEnde) gleitUhr = setTimeout(gleitEnde, 30); return; }
    if (w.an) { w.band.style.transition = 'transform .2s'; w.band.style.transform = ''; }
    if (spaeter) kalNeu();
  }
  document.addEventListener('pointerup', kalLos); document.addEventListener('pointercancel', kalLos);
  /* Google-Termine und Geld von CentPilot, stehen unter dem Plan. */
  function vonAussen() {
    const gx = ext.filter(e => e.date === day), zl = zahlungen(day), out = [];
    if (gx.length) out.push(h('h2', {}, '📆 Google Kalender', h('span', { class: 'n' }, gx.length)),
      h('div', { class: 'gcal' }, gx.map(e => h('div', { class: 'gcal-i' }, h('span', { class: 'time' }, e.allDay || !e.start ? 'ganztägig' : e.start + (e.end ? '–' + e.end : '')), h('b', {}, e.title)))));
    if (zl.length) out.push(h('h2', {}, '💶 Geld an diesem Tag'), h('div', { class: 'gcal geld' }, zl.map(x => h('div', { class: 'gcal-i' }, h('b', {}, x[0]), h('span', { class: x[1] > 0 ? 'zu' : '' }, (x[1] > 0 ? '+' : '−') + euro(Math.abs(x[1])))))),
      geld.fix && geld.ein && day in geld.stand && h('p', { class: 'muted' }, `Danach etwa ${euro(geld.stand[day])} auf dem Konto (geschätzt).`));
    return h('div', { id: 'von-aussen' }, out);
  }
  /* Neue Angaben von CentPilot: nur Kalender und diese Listen neu zeichnen. Was gerade getippt wird, bleibt stehen. */
  function kalNeu() {
    if (zug || gleitEnde) { spaeter = true; return; }
    spaeter = false; const kal = document.querySelector('.kal'), alt = document.getElementById('von-aussen'); if (!kal) return;
    const a = document.activeElement, sel = !kal.contains(a) ? '' : a.dataset.tag ? `.week:not([inert]) [data-tag="${a.dataset.tag}"]` : `[data-kal="${a.dataset.kal}"]`;
    kal.replaceWith(kalender()); if (alt) alt.replaceWith(vonAussen()); if (sel) fokus(sel);
  }

  // ---------- Kopf ----------
  function hero(tab) {
    const el = document.getElementById('hero');
    // Titelbild = Hintergrund der ganzen Heute-Seite (füllt die Seite, passt sich an). Kein Schleier über Bild oder Text:
    // lesbar bleibt alles über deckende Flächen hinter dem Text (Karten, Überschriften), nicht über Transparenz.
    const img = tab === 'heute' && state.headerImage;
    el.className = 'hero';
    el.style.backgroundImage = '';
    let bg = document.getElementById('bgimg');
    if (img && !bg) { bg = h('div', { id: 'bgimg', 'aria-hidden': 'true' }); document.body.prepend(bg); }
    if (bg) bg.style.backgroundImage = img ? `url("${img}")` : '';
    document.documentElement.classList.toggle('bgimg', !!img);
    if (tab !== 'heute') { el.replaceChildren(h('div', { class: 'top' }, h('h1', {}, { aufgaben: EMBED ? 'Aufgaben' : '✅ Aufgaben', mehr: EMBED ? 'Mehr' : '⚙️ Mehr' }[tab]))); return; }
    const v = LP.todayView(state, today(), new Date().getHours());
    const pr = LP.dayProgress(state, day);
    el.replaceChildren(
      h('div', { class: 'top' }, h('div', {}, h('h1', { id: 'greeting' }, v.greeting + ' 👋'), h('p', { class: 'muted' }, day === today() ? nice(day) : `Plan für ${nice(day)}`)),
        ring(pr.pct, `${pr.done} von ${pr.total} Aufgaben erledigt`)),
      kalender(),
    );
  }

  // ---------- Ansichten ----------
  const views = {
    heute() {
      const isToday = day === today();
      const v = LP.todayView(state, day, new Date().getHours());
      const tl = LP.timeline(state, day);
      const allDay = LP.eventsOn(state, day).filter(e => !e.start);
      const focus = isToday ? v.top : state.tasks.filter(t => !t.done && t.due === day && !t.time).slice(0, LP.TOP_N);
      const out = [];
      if (!state.tasks.length && !state.events.length)
        out.push(empty('🌱', 'Noch leer. Tippe auf ＋, um deine erste Aufgabe anzulegen – oder probier es mit Beispieldaten.', h('button', { class: 'btn primary', onclick: loadDemo }, '✨ Beispieldaten laden')));
      if (isToday && v.hints.length) out.push(h('div', { class: 'chips' }, v.hints.map(x => h('span', { class: 'chip' + (x.kind === 'tomorrow' ? ' info' : '') }, (x.kind === 'overdue' ? '⚠️ ' : '🔜 ') + x.text))));
      out.unshift(quickBar());
      out.push(h('h2', {}, '🎯 Fokus', h('span', { class: 'n' }, `max. ${LP.TOP_N}`)));
      out.push(focus.length ? focus.map((t, i) => taskItem(t, i, { focusBtn: true })) : h('p', { class: 'muted' }, isToday ? 'Nichts Dringendes. Genieß den Tag 🙂' : 'Keine Aufgaben ohne Uhrzeit.'));
      if (day >= today()) {
        const pv = LP.planDay(state, day, planOpts());
        if (pv.plan.length || pv.rest.length) out.push(h('button', { class: 'btn plan', onclick: () => planSheet() }, `🪄 Tag planen · ${pv.plan.length} Vorschlag${pv.plan.length === 1 ? '' : 'e'}`));
      }
      out.push(h('h2', {}, '🕒 Zeitplan'));
      if (allDay.length) out.push(h('div', { class: 'allday' }, allDay.map(e => h('button', { class: `c-${e.color}`, onclick: () => sheet('event', e) }, `${e.emoji} ${e.title}`))));
      if (!tl.length) out.push(h('p', { class: 'muted' }, 'Keine Termine mit Uhrzeit. Mit ＋ einen Termin oder eine Aufgabe mit Uhrzeit anlegen.'));
      else {
        const list = h('div', { class: 'tl' }); const now = nowHM(); let nowDone = !isToday;
        tl.forEach((x, i) => {
          if (!nowDone && x.start > now) { list.append(h('div', { class: 'now', role: 'separator', 'aria-label': 'Jetzt ' + now }, h('span', {}, now))); nowDone = true; }
          const src = x.kind === 'event' ? state.events.find(e => e.id === x.id) : state.tasks.find(t => t.id === x.id);
          list.append(h('div', { class: `slot c-${x.color}` }, h('span', { class: 'time' }, x.start), x.kind === 'event' ? eventItem(src, i) : taskItem(src, i)));
        });
        if (!nowDone) list.append(h('div', { class: 'now', role: 'separator', 'aria-label': 'Jetzt ' + now }, h('span', {}, now)));
        out.push(list);
      }
      out.push(vonAussen());
      return out;
    },
    aufgaben() {
      const open = state.tasks.filter(t => !t.done);
      const t0 = today(), t1 = LP.addDays(t0, 1), t7 = LP.addDays(t0, 7);
      const sortT = a => a.sort((x, y) => (x.due || '9').localeCompare(y.due || '9') || (x.time || '99').localeCompare(y.time || '99') || x.prio - y.prio);
      const groups = [
        ['⚠️ Überfällig', open.filter(t => t.due && t.due < t0)], [EMBED?'Heute':'☀️ Heute', open.filter(t => t.due === t0)], [EMBED?'Morgen':'🌙 Morgen', open.filter(t => t.due === t1)],
        ['📆 Diese Woche', open.filter(t => t.due > t1 && t.due <= t7)], ['🗓️ Später', open.filter(t => t.due > t7)], ['📥 Ohne Datum', open.filter(t => !t.due)],
      ];
      const done = state.tasks.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 10);
      const out = [];
      if (!open.length) out.push(empty('🎈', 'Keine offenen Aufgaben.'));
      let i = 0;
      for (const [title, list] of groups) if (list.length) out.push(h('h2', {}, title, h('span', { class: 'n' }, list.length)), sortT(list).map(t => taskItem(t, i++)));
      if (done.length) out.push(h('h2', {}, '✔️ Zuletzt erledigt'), done.map(t => taskItem(t)));
      return out;
    },
    mehr() {
      const picker = (label, onfile) => h('label', { class: 'btn file' }, label, h('input', { type: 'file', accept: 'image/*', 'aria-label': label, onchange: async e => { try { onfile(await shrink(e.target.files[0], 1400)); } catch (err) { toast(err.message); } e.target.value = ''; } }));
      return [
        h('h2', {}, '👤 Name für die Begrüßung'),
        h('form', { class: 'row', onsubmit: e => { e.preventDefault(); act(() => { state.name = String(new FormData(e.target).get('name') || '').trim().slice(0, 60); }); toast('Gespeichert 👍'); } },
          h('input', { type: 'text', name: 'name', value: state.name, maxlength: 60, 'aria-label': 'Name', style: { flex: '1 1 180px', width: 'auto' } }), h('button', { class: 'btn', type: 'submit' }, 'Speichern')),
        h('h2', {}, '🖼️ Titelbild für „Heute“'),
        h('p', { class: 'muted' }, 'Das Bild füllt die ganze Heute-Seite als Hintergrund und passt sich automatisch an. Texte bleiben gut lesbar.'),
        state.headerImage && h('div', { class: 'thumb', style: { backgroundImage: `url("${state.headerImage}")` } }),
        h('div', { class: 'row', style: { marginTop: '8px' } }, picker(state.headerImage ? 'Bild ändern' : 'Bild wählen', url => act(() => LP.setHeaderImage(state, url))),
          state.headerImage && h('button', { class: 'btn', onclick: () => act(() => LP.setHeaderImage(state, null)) }, 'Entfernen')),
        h('h2', {}, '📥 Kalender & Aufgaben importieren'),
        h('p', { class: 'muted' }, 'Kalenderdatei (.ics) aus Google, Apple oder Outlook oder eine Tabelle (.csv). Die Datei wird nur auf diesem Gerät gelesen. Du siehst vorher, was übernommen wird.'),
        h('div', { class: 'row' }, h('label', { class: 'btn file' }, '📅 Datei wählen', h('input', { type: 'file', accept: '.ics,.csv,text/calendar,text/csv', 'aria-label': 'Kalender importieren', onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
          try { if (f.size > 5 * 1024 * 1024) throw new Error('Datei zu groß (max. 5 MB)'); importSheet(f.name, LPImport.parseFile(f.name, await f.text(), { today: today() })); } catch (err) { toast(err.message); } } })),
          h('button', { class: 'btn', onclick: importHelp }, '❓ Wo finde ich die Datei?')),
        h('h2', {}, '🔔 Erinnerungen'),
        remindSection(),
        h('h2', {}, '🔄 Sync zwischen Geräten'),
        syncSection(),
        h('h2', {}, '🔒 Deine Daten'),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: privacySheet }, '🛡️ Datenschutz: was passiert mit meinen Daten?')),
        h('p', { class: 'muted' }, meta() ? 'Deine Daten liegen auf diesem Gerät und verschlüsselt auf dem Sync-Server. Kein Tracking. Bilder bleiben nur auf dem Gerät.' : 'Alles liegt nur auf diesem Gerät. Kein Server, kein Tracking. Bilder werden im Gerät verkleinert.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([LP.serialize(state)], { type: 'application/json' })), download: `lifeos-${today()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); } }, '⬇️ Exportieren'),
          h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(LP.serialize(state)).then(() => toast('Daten kopiert 📋'), () => toast('Kopieren nicht möglich')) }, '📋 Als Text kopieren'),
          h('label', { class: 'btn file' }, '⬆️ Importieren', h('input', { type: 'file', accept: 'application/json', 'aria-label': 'Importieren', onchange: async e => { const f = e.target.files[0]; if (!f) return;
            try { const s = LP.parse(await f.text()); if (await ask('Aktuelle Daten durch die Datei ersetzen?', 'Ersetzen')) { state = s; save(); render(); toast('Importiert'); } } catch (err) { toast(err.message); } e.target.value = ''; } }))),
        h('div', { class: 'row', style: { marginTop: '10px' } },
          h('button', { class: 'btn', onclick: loadDemo }, '✨ Beispieldaten laden'),
          h('button', { class: 'btn danger', onclick: () => ask('Wirklich alle Daten auf diesem Gerät löschen?', 'Alles löschen').then(ok => ok && act(() => { state = LP.empty(); })) }, '🗑️ Alles löschen')),
        h('p', { class: 'muted', style: { marginTop: '24px' } }, `Life OS ${LP.VERSION} · Prototyp`),
      ];
    },
  };

  // ---------- Blatt: Anlegen und Bearbeiten ----------
  function sheet(kind = 'task', item = null) {
    const edit = !!item;
    let k = kind, emoji = item ? item.emoji : null, pickedEmoji = edit, color = item?.color || 'cyan', image = item?.image || null, prio = item?.prio || 2, pickerOpen = false;
    const close = () => { scrim.remove(); document.getElementById('fab').focus(); };
    const scrim = h('div', { class: 'scrim', onclick: e => e.target === scrim && close(), onkeydown: e => e.key === 'Escape' && close() });
    const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': edit ? 'Bearbeiten' : 'Neu anlegen' });
    scrim.append(box);
    const val = n => box.querySelector(`[name=${n}]`)?.value || '';
    function draw() {
      const title = val('title') || item?.title || '';
      if (!pickedEmoji) emoji = LP.suggestEmoji(title, k);
      const f = [];
      f.push(h('div', { class: 'grab', 'aria-hidden': 'true' }));
      if (!edit) f.push(h('div', { class: 'seg', role: 'group', 'aria-label': 'Art' }, [['task', '✅ Aufgabe'], ['event', '📅 Termin']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { keep(); k = v; pickedEmoji = false; draw(); } }, l))));
      else f.push(h('h3', {}, { task: 'Aufgabe bearbeiten', event: 'Termin bearbeiten', goal: 'Ziel bearbeiten' }[k]));
      f.push(h('label', { class: 'f', for: 'f-title' }, 'Titel'),
        h('div', { class: 'titlebar' }, h('button', { type: 'button', class: `emo c-${color}`, 'aria-label': 'Emoji wählen', 'aria-expanded': String(pickerOpen), onclick: () => { keep(); pickerOpen = !pickerOpen; draw(); } }, emoji),
          h('input', { id: 'f-title', type: 'text', name: 'title', value: title, maxlength: 200, required: true, placeholder: { task: 'Was ist zu tun?', event: 'Was steht an?', goal: 'Was willst du erreichen?' }[k], autocomplete: 'off',
            oninput: e => { if (!pickedEmoji) { emoji = LP.suggestEmoji(e.target.value, k); box.querySelector('.titlebar .emo').textContent = emoji; } } })));
      if (pickerOpen) f.push(h('div', { class: 'emojis', role: 'group', 'aria-label': 'Emojis' }, EMOJIS.map(x => h('button', { type: 'button', 'aria-label': x, onclick: () => { emoji = x; pickedEmoji = true; pickerOpen = false; keep(); draw(); } }, x))));
      if (k !== 'goal') f.push(h('label', { class: 'f' }, 'Farbe'), h('div', { class: 'dots', role: 'group', 'aria-label': 'Farbe' }, LP.COLORS.map(c => h('button', { type: 'button', class: `c-${c}`, 'aria-label': c, 'aria-pressed': String(c === color), onclick: () => { color = c; keep(); draw(); } }))));
      if (k === 'task') {
        f.push(h('div', { class: 'grid2' },
          h('div', {}, h('label', { class: 'f', for: 'f-due' }, 'Datum'), h('input', { id: 'f-due', type: 'date', name: 'due', value: item ? item.due || '' : day })),
          h('div', {}, h('label', { class: 'f', for: 'f-time' }, 'Uhrzeit (optional)'), h('input', { id: 'f-time', type: 'time', name: 'time', value: item?.time || '' }))));
        f.push(h('label', { class: 'f', for: 'f-dur' }, 'Dauer'), h('select', { id: 'f-dur', name: 'dur' }, [[15, '15 Min.'], [30, '30 Min.'], [45, '45 Min.'], [60, '1 Std.'], [90, '1,5 Std.'], [120, '2 Std.'], [180, '3 Std.']].map(([v, l]) => h('option', { value: v, selected: v === (item?.dur || 30) }, l))));
        f.push(h('label', { class: 'f' }, 'Wichtigkeit'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Wichtigkeit' }, [1, 2, 3].map(p => h('button', { type: 'button', 'aria-pressed': String(p === prio), onclick: () => { prio = p; keep(); draw(); } }, PRIO[p]))));
        f.push(h('div', { class: 'grid2' },
          h('div', {}, h('label', { class: 'f', for: 'f-rep' }, 'Wiederholen'), h('select', { id: 'f-rep', name: 'repeat' }, Object.entries(REPEAT).map(([v, l]) => h('option', { value: v, selected: v === (item?.repeat || 'none') }, l)))),
          ));
      }
      if (k === 'event') {
        f.push(h('label', { class: 'f', for: 'f-date' }, 'Datum'), h('input', { id: 'f-date', type: 'date', name: 'date', value: item?.date || day, required: true }),
          h('div', { class: 'grid2' }, h('div', {}, h('label', { class: 'f', for: 'f-start' }, 'Beginn'), h('input', { id: 'f-start', type: 'time', name: 'start', value: item?.start || '' })),
            h('div', {}, h('label', { class: 'f', for: 'f-end' }, 'Ende'), h('input', { id: 'f-end', type: 'time', name: 'end', value: item?.end || '' }))),
          h('label', { class: 'f', for: 'f-rep' }, 'Wiederholen'), h('select', { id: 'f-rep', name: 'repeat' }, Object.entries(REPEAT).map(([v, l]) => h('option', { value: v, selected: v === (item?.repeat || 'none') }, l))));
      }
      if (k === 'goal') {
        f.push(h('label', { class: 'f', for: 'f-target' }, 'Wie viele Aufgaben bis zum Ziel? (optional)'), h('input', { id: 'f-target', type: 'number', name: 'target', min: 1, step: 1, value: item?.target || '' }),
          h('label', { class: 'f' }, 'Bild (optional)'), image && h('div', { class: 'thumb', style: { backgroundImage: `url("${image}")` } }),
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('label', { class: 'btn file' }, image ? '🖼️ Bild ändern' : '🖼️ Bild wählen',
            h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Bild für das Ziel', onchange: async e => { try { image = await shrink(e.target.files[0], 900); keep(); draw(); } catch (err) { toast(err.message); } } })),
            image && h('button', { type: 'button', class: 'btn', onclick: () => { image = null; keep(); draw(); } }, 'Entfernen')));
      }
      f.push(h('div', { class: 'actions' },
        h('button', { type: 'submit', class: 'btn primary' }, edit ? 'Speichern' : 'Hinzufügen'),
        edit && h('button', { type: 'button', class: 'btn danger', onclick: async () => { if (await ask({ task: 'Aufgabe löschen?', event: 'Termin löschen (alle Wiederholungen)?', goal: 'Ziel löschen? Aufgaben bleiben erhalten.' }[k], 'Löschen')) { close(); undoable('Gelöscht 🗑️', () => ({ task: LP.deleteTask, event: LP.deleteEvent, goal: LP.deleteGoal })[k](state, item.id), LOESCH_MS); } } }, 'Löschen'),
        h('button', { type: 'button', class: 'btn', onclick: close }, 'Abbrechen')));
      const form = h('form', { onsubmit: submit }, f);
      box.replaceChildren(form);
    }
    let kept = {};
    const keep = () => box.querySelectorAll('[name]').forEach(i => { kept[i.name] = i.value; });
    const origDraw = draw;
    draw = function () { origDraw(); for (const [n, v] of Object.entries(kept)) { const i = box.querySelector(`[name=${n}]`); if (i) i.value = v; } };
    function submit(e) {
      e.preventDefault();
      const d = { title: val('title'), emoji };
      const ok = act(() => {
        if (k === 'task') { Object.assign(d, { color, due: val('due') || null, time: val('time') || null, dur: +val('dur') || 30, prio, repeat: val('repeat') || 'none', goalId: item?.goalId || null }); return edit ? LP.updateTask(state, item.id, d) : LP.addTask(state, d); }
        if (k === 'event') { Object.assign(d, { color, date: val('date'), start: val('start') || null, end: val('end') || null, repeat: val('repeat') || 'none' }); return edit ? LP.updateEvent(state, item.id, d) : LP.addEvent(state, d); }
        Object.assign(d, { target: val('target') ? +val('target') : null, image }); return edit ? LP.updateGoal(state, item.id, d) : LP.addGoal(state, d);
      });
      if (ok) { close(); toast(edit ? 'Gespeichert 👍' : `${ok.emoji} Angelegt`); }
    }
    document.body.append(scrim); draw(); box.querySelector('#f-title').focus();
  }

  // ---------- Sync (Ende-zu-Ende verschlüsselt) ----------
  const meta = () => { try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { return null; } };
  const setMeta = m => { try { m ? localStorage.setItem(SKEY, JSON.stringify(m)) : localStorage.removeItem(SKEY); } catch { /* ohne Speicher kein Sync */ } };
  let syncing = false, syncTimer = null, syncMsg = '';
  function scheduleSync() { const m = meta(); if (!m || !m.pass) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow({ quiet: true }), 4000); }
  async function call(body) {
    let r;
    try { r = await fetch(SYNC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw new Error('Keine Verbindung zum Sync-Server (offline oder hier gesperrt).'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (!r.ok) throw new Error(j.error || 'Sync-Fehler ' + r.status);
    return j;
  }
  async function upload(m, rev) {
    const res = await call({ op: 'put', code: m.code, rev, data: await LP.seal(LP.forSync(state), m.pass) });
    setMeta({ ...m, rev: res.rev, fp: LP.fingerprint(state), at: Date.now() });
  }
  async function syncNow({ quiet = false, force = null } = {}) {
    const m = meta(); if (!m || !m.pass || syncing) return;
    let retry = false;
    syncing = true; syncMsg = '⏳ Synchronisiere …'; if (location.hash === '#mehr') render();
    try {
      const remote = await call({ op: 'get', code: m.code });
      let action = force || LP.syncAction({ knownRev: m.rev || 0, remoteRev: remote.rev, localChanged: LP.fingerprint(state) !== m.fp, localEmpty: LP.isEmpty(state) });
      if (action === 'conflict') {
        action = await ask('Auf dem Server und auf diesem Gerät wurde etwas geändert. Welchen Stand behalten?', 'Server-Stand laden') ? 'download' : 'upload';
      }
      if (action === 'upload') await upload(m, remote.rev ?? 0);
      if (action === 'download') {
        const s2 = LP.fromSync(await LP.unseal(remote.data, m.pass), state);
        state = s2; localStorage.setItem(KEY, LP.serialize(state));
        setMeta({ ...m, rev: remote.rev, fp: LP.fingerprint(state), at: Date.now() });
      }
      if (action === 'none') setMeta({ ...m, at: Date.now() });
      syncMsg = { upload: '✅ Hochgeladen', download: '✅ Vom Server geladen', none: '✅ Alles aktuell' }[action];
      if (!quiet || action === 'download') toast(syncMsg);
    } catch (e) {
      if (e.conflict && !force) retry = true; // anderes Gerät war schneller → neu abgleichen, ohne Fehlermeldung
      else { syncMsg = '⚠️ ' + e.message; if (!quiet) toast(e.message); }
    } finally { syncing = false; render(); }
    if (retry) return syncNow({ quiet });
  }
  async function setupSync(pass, remember) {
    try {
      syncMsg = '⏳ Schlüssel wird berechnet …'; render();
      const code = await LP.syncCode(pass);
      setMeta({ code, pass, remember, rev: 0, fp: null, at: null });
      await syncNow();
      if (!meta()?.at) { setMeta(null); render(); return; } // erster Sync fehlgeschlagen → nicht als eingerichtet merken
      if (!remember) { const m = meta(); if (m) setMeta({ ...m, pass: null }); }
    } catch (e) { syncMsg = '⚠️ ' + e.message; toast(e.message); render(); }
  }
  function syncSection() {
    if (window.LIFEOS_NO_SYNC) return h('p', { class: 'muted' }, 'ℹ️ Im Prototyp-Link ist Sync nicht möglich (Verbindungen nach außen sind hier gesperrt). In der installierten App unter deiner eigenen Adresse funktioniert er.');
    const m = meta();
    const when = m?.at ? new Date(m.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';
    if (!m) return [
      h('p', { class: 'muted' }, 'Nutze Life OS auf mehreren Geräten. Alles wird auf diesem Gerät mit deinem Sync-Passwort verschlüsselt, bevor es zum Server (Supabase, Frankfurt) geht. Der Server kann nichts lesen. Bilder bleiben auf dem Gerät. Gleiches Passwort auf dem anderen Gerät = gleiche Daten.'),
      h('form', { class: 'card', onsubmit: e => { e.preventDefault(); const f = new FormData(e.target); const p1 = String(f.get('p1')), p2 = String(f.get('p2'));
        if (p1 !== p2) return toast('Passwörter stimmen nicht überein'); setupSync(p1, f.get('remember') === 'on'); } },
        h('label', { class: 'f', for: 's-p1' }, `Sync-Passwort (mind. ${LP.MIN_PASS} Zeichen)`), h('input', { id: 's-p1', type: 'password', name: 'p1', minlength: LP.MIN_PASS, required: true, autocomplete: 'new-password' }),
        h('label', { class: 'f', for: 's-p2' }, 'Wiederholen'), h('input', { id: 's-p2', type: 'password', name: 'p2', minlength: LP.MIN_PASS, required: true, autocomplete: 'new-password' }),
        h('label', { class: 'row', style: { marginTop: '10px' } }, h('input', { type: 'checkbox', name: 'remember', checked: true, class: 'pick' }), 'Auf diesem Gerät merken (automatisch synchronisieren)'),
        h('p', { class: 'muted' }, '⚠️ Passwort vergessen = Server-Daten nicht wiederherstellbar. Die Daten auf deinem Gerät bleiben.'),
        h('button', { class: 'btn primary', type: 'submit' }, '🔐 Sync einrichten')),
      syncMsg && h('p', { class: 'muted' }, syncMsg)];
    return [
      h('div', { class: 'card' }, h('p', {}, `🔐 Sync aktiv · zuletzt: ${when}`), syncMsg && h('p', { class: 'muted' }, syncMsg),
        !m.pass && h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const p = String(new FormData(e.target).get('p')); LP.syncCode(p).then(c => { if (c !== m.code) return toast('Falsches Sync-Passwort'); setMeta({ ...m, pass: p }); syncNow().then(() => { const n = meta(); if (n && !n.remember) setMeta({ ...n, pass: null }); }); }).catch(err => toast(err.message)); } },
          h('input', { type: 'password', name: 'p', placeholder: 'Sync-Passwort', 'aria-label': 'Sync-Passwort', required: true, style: { flex: '1 1 180px', width: 'auto' } }), h('button', { class: 'btn', type: 'submit' }, 'Entsperren')),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          m.pass && h('button', { class: 'btn primary', disabled: syncing, onclick: () => syncNow() }, '🔄 Jetzt synchronisieren'),
          h('button', { class: 'btn', onclick: () => ask('Sync auf diesem Gerät beenden? Daten bleiben auf dem Gerät und auf dem Server.', 'Beenden').then(ok => { if (ok) { setMeta(null); syncMsg = ''; render(); } }) }, 'Abmelden'),
          m.pass && h('button', { class: 'btn danger', onclick: () => ask('Deine verschlüsselten Daten auf dem Server endgültig löschen? Die Daten auf diesem Gerät bleiben.', 'Server-Daten löschen').then(async ok => { if (!ok) return; try { await call({ op: 'delete', code: m.code }); setMeta(null); syncMsg = ''; toast('Server-Daten gelöscht'); } catch (e) { toast(e.message); } render(); }) }, '🗑️ Server-Daten löschen')))];
  }

  // ---------- Tag planen ----------
  const PKEY = 'lifeos.plan';
  function planPrefs() { try { return { from: '08:00', to: '21:00', ...JSON.parse(localStorage.getItem(PKEY) || '{}') }; } catch { return { from: '08:00', to: '21:00' }; } }
  const planOpts = () => ({ ...planPrefs(), buffer: 10, now: day === today() ? nowHM() : null, overdue: day === today() });
  function planSheet() {
    const close = () => scrim.remove();
    const scrim = h('div', { class: 'scrim', onclick: e => e.target === scrim && close(), onkeydown: e => e.key === 'Escape' && close() });
    const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tag planen' });
    scrim.append(box);
    let picked = null;
    function draw() {
      const prefs = planPrefs();
      const r = LP.planDay(state, day, planOpts());
      if (!picked) picked = new Set(r.plan.map(p => p.id));
      box.replaceChildren(...[h('div', { class: 'grab', 'aria-hidden': 'true' }),
        h('h3', {}, `🪄 Vorschlag für ${day === today() ? 'heute' : nice(day)}`),
        h('p', { class: 'muted' }, 'Ich verteile offene Aufgaben in freie Lücken zwischen deinen Terminen, mit 10 Minuten Puffer. Wichtiges und Überfälliges zuerst. Nichts wird geändert, bis du übernimmst.'),
        h('div', { class: 'grid2' },
          h('div', {}, h('label', { class: 'f', for: 'p-from' }, 'Planen ab'), h('input', { id: 'p-from', type: 'time', value: prefs.from, onchange: e => { savePrefs({ from: e.target.value }); picked = null; draw(); } })),
          h('div', {}, h('label', { class: 'f', for: 'p-to' }, 'bis'), h('input', { id: 'p-to', type: 'time', value: prefs.to, onchange: e => { savePrefs({ to: e.target.value }); picked = null; draw(); } }))),
        r.plan.length ? h('div', { class: 'tl', style: { marginTop: '14px' } }, r.plan.map(p => { const t = state.tasks.find(x => x.id === p.id);
          return h('div', { class: `slot c-${t.color}` }, h('span', { class: 'time' }, p.time), h('label', { class: `item c-${t.color}` },
            h('input', { type: 'checkbox', class: 'pick', checked: picked.has(p.id), 'aria-label': `${p.title} einplanen`, onchange: e => { e.target.checked ? picked.add(p.id) : picked.delete(p.id); } }),
            h('span', { class: 'emo', 'aria-hidden': 'true' }, p.emoji), h('span', { class: 'body' }, h('span', { class: 't' }, p.title), h('span', { class: 'm' }, `${p.time}–${p.end}`)))); }))
          : h('p', { class: 'muted' }, 'Keine freie Lücke gefunden.'),
        r.rest.length ? [h('h2', {}, '⏳ Passt nicht mehr hinein'), h('p', { class: 'muted' }, r.rest.map(x => `${x.emoji} ${x.title}`).join(' · '))] : null,
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', disabled: !r.plan.length, onclick: () => { const sel = r.plan.filter(p => picked.has(p.id)); if (!sel.length) return toast('Nichts ausgewählt'); close(); undoable(`🪄 ${sel.length} Aufgabe${sel.length === 1 ? '' : 'n'} eingeplant`, () => LP.applyPlan(state, day, sel)); } }, 'Übernehmen'),
          h('button', { class: 'btn', onclick: close }, 'Abbrechen'))].flat().filter(Boolean));
    }
    function savePrefs(p) { try { localStorage.setItem(PKEY, JSON.stringify({ ...planPrefs(), ...p })); } catch { /* ohne Speicher gilt der Standard */ } }
    document.body.append(scrim); draw(); box.querySelector('button.primary')?.focus();
  }

  function bridgeInfo() {
    const d0 = LP.localToday(), d1 = LP.addDays(d0, 1);
    // Mit id, damit die KI gezielt ändern/löschen/abhaken kann (Kürzel vergibt CentPilot). Aufgaben: offen; Termine: 14 Tage.
    const open = state.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 25).map(t => ({ id: t.id, title: t.title, due: t.due, time: t.time }));
    const ev = Array.from({ length: 14 }, (_, i) => LP.addDays(d0, i)).flatMap(day => LP.eventsOn(state, day).map(x => ({ id: x.id, title: x.title, date: day, start: x.start || null, end: x.end || null, repeat: x.repeat && x.repeat !== 'none' })));
    return { today: d0, tomorrow: d1, tasks: open, events: ev.slice(0, 25) };
  }

  function loadDemo() {
    const s = LP.empty(), d = today();
    LP.addTask(s, { title: 'Wochenplan für die Fahrer prüfen', due: d, prio: 1, color: 'orange' });
    LP.addTask(s, { title: 'Rezept fürs Wochenende aussuchen', due: d, color: 'lime', dur: 15 });
    LP.addTask(s, { title: 'Unterlagen sortieren', due: LP.addDays(d, -2), color: 'violet', dur: 45 });
    LP.addTask(s, { title: 'Müll rausbringen', due: LP.addDays(d, 1), repeat: 'weekly', prio: 3, color: 'sky' });
    LP.addTask(s, { title: 'Einkaufen', due: d, time: '16:30', color: 'lime' });
    const t = LP.addTask(s, { title: 'Laufen 5 km', due: LP.addDays(d, -1), color: 'pink' }); LP.completeTask(s, t.id, d);
    LP.addTask(s, { title: 'Schwimmen', due: d, time: '19:00', color: 'sky' });
    LP.addEvent(s, { title: 'Frühschicht', date: d, start: '07:00', end: '15:30', color: 'violet' });
    LP.addEvent(s, { title: 'Geburtstag Sam', date: d, color: 'pink', emoji: '🎂' });
    LP.addEvent(s, { title: 'Friseur', date: LP.addDays(d, 1), start: '17:00', color: 'orange' });
    LP.addEvent(s, { title: 'Spieleabend', date: LP.addDays(d, 3), start: '19:30', repeat: 'weekly', color: 'cyan' });
    s.name = state.name; s.headerImage = state.headerImage; state = s; day = d; animate = true; save(); render(); toast('Beispieldaten geladen ✨');
  }

  function render() {
    const tab = location.hash.slice(1) || 'heute';
    const view = views[tab] ? tab : 'heute';
    document.querySelectorAll('.tabs a').forEach(a => { if (a.dataset.tab === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const q = document.getElementById('quick'), text = q ? q.value : '', tippt = q && document.activeElement === q; // angefangene Schnell-Eingabe behalten
    spaeter = false; hero(view);
    document.getElementById('main').replaceChildren(...[views[view]()].flat(Infinity).filter(x => x && x.nodeType));
    const q2 = text && document.getElementById('quick'); if (q2) { q2.value = text; q2.dispatchEvent(new Event('input')); if (tippt) q2.focus({ preventScroll: true }); }
    document.getElementById('fab').hidden = view === 'mehr';
    animate = false;
  }
  document.getElementById('fab').addEventListener('click', () => sheet('task'));
  addEventListener('hashchange', () => { animate = true; if (location.hash.slice(1) === 'heute') day = today(); render(); scrollTo(0, 0); });
  LifeFeatures.init({ h, toast, act, undoable, save, render, confetti, nowHM, short, nice, REPEAT, state: () => state, day: () => day, setDay: d => { day = d; render(); } });
  render();
  if (focusGet()) focusView();
  if (!BRIDGE) {
    checkReminders(); setInterval(checkReminders, 30000);
    if (!window.LIFEOS_NO_SYNC) syncNow({ quiet: true });
    addEventListener('online', () => syncNow({ quiet: true }));
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
