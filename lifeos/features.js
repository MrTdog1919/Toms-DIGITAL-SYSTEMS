/* LIFE OS – Zusatzfunktionen der Oberfläche: Import-Vorschau, Schnell-Eingabe, Fokus-Timer,
   Wochenrückblick, Erinnerungen, Datenschutz-Hinweis. Eigene Datei, damit app.js überschaubar bleibt.
   app.js ruft LifeFeatures.init() mit seinen Hilfsfunktionen auf, bevor zum ersten Mal gezeichnet wird. */
const LifeFeatures = (() => {
  let U = null;
  const S = () => U.state();
  // Hilfsfunktionen aus app.js; erst nach init() gültig
  const h = (...a) => U.h(...a), toast = (...a) => U.toast(...a), act = fn => U.act(fn), undoable = (m, fn) => U.undoable(m, fn);
  const save = () => U.save(), render = () => U.render(), confetti = el => U.confetti(el);
  const today = () => LP.localToday(), nowHM = () => U.nowHM(), short = d => U.short(d), nice = d => U.nice(d);
  const WD2 = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const REPEAT = () => U.REPEAT;

  // ---------- Import-Vorschau (I1) ----------
  function importSheet(name, parsed) {
    const source = /\.csv$/i.test(name) ? 'csv' : 'ics';
    const pre = LP.mergeImport(S(), parsed.items, { source, dry: true, today: today() });
    const close = () => scrim.remove();
    const scrim = h('div', { class: 'scrim', onclick: e => e.target === scrim && close(), onkeydown: e => e.key === 'Escape' && close() });
    const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Import-Vorschau' });
    const sample = parsed.items.slice().sort((a, b) => (a.date || a.due || '9').localeCompare(b.date || b.due || '9')).slice(0, 8);
    const line = (n, txt) => n ? h('li', {}, `${n} ${txt}`) : null;
    box.append(h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('h3', {}, `📥 ${name.slice(0, 60)}`),
      h('ul', { class: 'facts' }, [line(pre.events, pre.events === 1 ? 'neuer Termin' : 'neue Termine'), line(pre.tasks, pre.tasks === 1 ? 'neue Aufgabe' : 'neue Aufgaben'),
        line(pre.updated, 'geändert'), line(pre.dupes, 'schon vorhanden (werden übersprungen)'), line(parsed.past, 'liegen in der Vergangenheit (übersprungen)'),
        line(parsed.skipped + pre.errors, 'nicht lesbar oder abgesagt (übersprungen)')].filter(Boolean)),
      sample.length ? h('div', { class: 'list' }, sample.map(it => h('div', { class: 'item' }, h('span', { class: 'emo', 'aria-hidden': 'true' }, LP.suggestEmoji(it.title, it.kind)),
        h('span', { class: 'body' }, h('span', { class: 't' }, it.title), h('span', { class: 'm' }, it.kind === 'task' ? (it.due ? `Aufgabe · ${short(it.due)}` : 'Aufgabe') : `${nice(it.date)}${it.start ? ' · ' + it.start : ''}${it.repeat !== 'none' ? ' · 🔁 ' + REPEAT()[it.repeat] : ''}`))))) : h('p', { class: 'muted' }, 'Keine Einträge gefunden.'),
      parsed.items.length > sample.length ? h('p', { class: 'muted' }, `… und ${parsed.items.length - sample.length} weitere`) : null,
      h('p', { class: 'muted' }, 'Wiederholungen, die Life OS nicht direkt abbilden kann, werden für die nächsten 8 Wochen als einzelne Termine übernommen.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', disabled: !(pre.added + pre.updated), onclick: () => { close(); undoable(`📥 ${pre.added + pre.updated} Einträge übernommen`, () => LP.mergeImport(S(), parsed.items, { source, today: today() })); } }, 'Übernehmen'),
        h('button', { class: 'btn', onclick: close }, 'Abbrechen')));
    scrim.append(box); document.body.append(scrim); box.querySelector('button.primary:not([disabled])')?.focus() || box.querySelector('button').focus();
  }
  function importHelp() {
    const close = () => scrim.remove();
    const scrim = h('div', { class: 'scrim', onclick: e => e.target === scrim && close(), onkeydown: e => e.key === 'Escape' && close() });
    const tip = (t, d) => h('li', {}, h('b', {}, t), ' ', d);
    scrim.append(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Hilfe zum Import' }, h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('h3', {}, '❓ So bekommst du die Datei'),
      h('ul', { class: 'facts' },
        tip('Google Kalender:', 'am Computer calendar.google.com → Einstellungen → Importieren & Exportieren → Exportieren. Die ZIP-Datei entpacken, darin liegt je Kalender eine .ics-Datei.'),
        tip('Apple Kalender (Mac):', 'Kalender links auswählen → Ablage → Exportieren → Exportieren.'),
        tip('Outlook:', 'Kalender → Freigeben/Veröffentlichen oder „Kalender speichern“ als .ics.'),
        tip('Tabellen:', '.csv mit einer Spalte „Titel“ und optional „Datum“ (TT.MM.JJJJ) und „Uhrzeit“. Ohne Startdatum-Spalte werden es Aufgaben.')),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: close }, 'Verstanden'))));
    document.body.append(scrim); scrim.querySelector('button').focus();
  }

  // ---------- Schnell-Eingabe ----------
  // Ein Satz statt eines Formulars: „morgen 15 Uhr Zahnarzt“. Vorschau zeigt vor dem Speichern, was verstanden wurde.
  function quickBar() {
    const hint = h('p', { class: 'qhint', id: 'quick-hint', 'aria-live': 'polite' }, 'z. B. „morgen 15 Uhr Zahnarzt“ oder „Müll rausbringen jeden Montag“');
    const read = v => LPQuick.parse(v, { today: today(), now: nowHM() });
    const input = h('input', { id: 'quick', type: 'text', maxlength: 160, autocomplete: 'off', enterkeyhint: 'done', placeholder: '✍️ Was steht an?', 'aria-label': 'Schnell-Eingabe', 'aria-describedby': 'quick-hint',
      oninput: e => { const r = read(e.target.value); hint.textContent = e.target.value.trim() ? (r.title ? '→ ' + LPQuick.describe(r, { today: today() }) : 'Noch ein Titel fehlt') : 'z. B. „morgen 15 Uhr Zahnarzt“ oder „Müll rausbringen jeden Montag“'; } });
    return h('form', { class: 'quick', onsubmit: e => {
      e.preventDefault(); const r = read(input.value); if (!r.title) return toast('Was soll ich anlegen? Ein Titel fehlt.');
      const roh = input.value; input.value = ''; // angelegt: das Feld ist beim Neuzeichnen leer
      const made = undoable(`${r.kind === 'event' ? '📅' : '✅'} ${r.title} angelegt`, () => r.kind === 'event'
        ? LP.addEvent(S(), { title: r.title, date: r.date || today(), start: r.time, end: r.end || (r.time && r.dur ? addMin(r.time, r.dur) : null), repeat: r.repeat })
        : LP.addTask(S(), { title: r.title, due: r.date, time: r.date ? r.time : null, dur: r.dur || 30, prio: r.prio, repeat: r.date ? r.repeat : 'none' }));
      if (!made) input.value = roh;
      if (made && r.date && r.date !== U.day() && location.hash.slice(1) !== 'aufgaben') U.setDay(r.date);
      document.getElementById('quick')?.focus();
    } }, input, hint);
  }
  const addMin = (t, m) => { const x = Math.min(+t.slice(0, 2) * 60 + +t.slice(3) + m, 23 * 60 + 59); return `${String(x / 60 | 0).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };

  // ---------- Fokus-Timer ----------
  // Sichtbare Restzeit statt abstrakter Uhr (Zeitblindheit). Läuft über Neuladen hinweg weiter, alles lokal.
  const FKEY = 'lifeos.focus';
  const focusGet = () => { try { return JSON.parse(localStorage.getItem(FKEY) || 'null'); } catch { return null; } };
  const focusSet = f => { try { f ? localStorage.setItem(FKEY, JSON.stringify(f)) : localStorage.removeItem(FKEY); } catch { /* ohne Speicher nur bis zum Neuladen */ } };
  let focusTick = null;
  function startFocus(t) { focusSet({ id: t.id, title: t.title, emoji: t.emoji, dur: t.dur || 25, start: Date.now(), paused: null, pausedMs: 0, rang: false }); focusView(); }
  function focusLeft(f, now = Date.now()) { const used = (f.paused || now) - f.start - f.pausedMs; return Math.max(0, f.dur * 60000 - used); }
  function chime() {
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* nicht überall verfügbar */ }
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, ac.currentTime + i * 0.25); g.gain.exponentialRampToValueAtTime(0.2, ac.currentTime + i * 0.25 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.25 + 0.6); o.connect(g).connect(ac.destination); o.start(ac.currentTime + i * 0.25); o.stop(ac.currentTime + i * 0.25 + 0.7); });
    } catch { /* ohne Ton */ }
  }
  function focusView() {
    document.querySelector('.focus')?.remove(); clearInterval(focusTick);
    const f = focusGet(); if (!f) return;
    const NS = 'http://www.w3.org/2000/svg', R = 90, C = 2 * Math.PI * R;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('aria-hidden', 'true');
    const arc = document.createElementNS(NS, 'circle');
    for (const [c, cls] of [[document.createElementNS(NS, 'circle'), 'bgc'], [arc, 'fg']]) { c.setAttribute('cx', 100); c.setAttribute('cy', 100); c.setAttribute('r', R); c.setAttribute('class', cls); svg.append(c); }
    arc.style.strokeDasharray = C;
    const clock = h('b', { class: 'clock', role: 'timer', 'aria-live': 'off' }), state_ = h('p', { class: 'muted', 'aria-live': 'polite' });
    const pauseBtn = h('button', { class: 'btn', onclick: () => { const g = focusGet(); if (!g) return; if (g.paused) { g.pausedMs += Date.now() - g.paused; g.paused = null; } else g.paused = Date.now(); focusSet(g); draw(); } });
    const close = () => {
      clearInterval(focusTick); const g = focusGet(); focusSet(null); wrap.remove();
      if (g) { const used = Math.round((g.dur * 60000 - focusLeft(g)) / 60000); if (used >= 1) { LP.addFocus(S(), today(), used); save(); } }
    };
    const wrap = h('div', { class: 'scrim focus', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Fokus: ${f.title}` },
      h('div', { class: 'card' }, h('p', { class: 'fe', 'aria-hidden': 'true' }, f.emoji), h('h3', {}, f.title),
        h('div', { class: 'dial' }, svg, clock), state_,
        h('div', { class: 'row' }, pauseBtn,
          h('button', { class: 'btn primary', onclick: () => { close(); const t = S().tasks.find(x => x.id === f.id); if (t && !t.done) { const next = act(() => LP.completeTask(S(), t.id, today())); confetti(document.getElementById('fab')); toast(next ? `🎉 Geschafft! Nächstes Mal: ${short(next.due)}` : '🎉 Geschafft!'); } } }, '✅ Erledigt'),
          h('button', { class: 'btn', onclick: close }, 'Beenden'))));
    function draw() {
      const g = focusGet(); if (!g) return close();
      const left = focusLeft(g), mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
      clock.textContent = `${mm}:${String(ss).padStart(2, '0')}`;
      arc.style.strokeDashoffset = C * (1 - left / (g.dur * 60000));
      pauseBtn.textContent = g.paused ? '▶️ Weiter' : '⏸️ Pause';
      state_.textContent = left === 0 ? '⏰ Zeit ist um. Fertig oder noch 5 Minuten?' : g.paused ? 'Pausiert' : `${g.dur} Minuten Fokus · nur diese eine Sache`;
      if (left === 0 && !g.rang) { g.rang = true; focusSet(g); chime(); toast('⏰ Fokuszeit vorbei'); }
    }
    document.body.append(wrap); draw(); focusTick = setInterval(draw, 1000); wrap.querySelector('.btn.primary').focus();
  }

  // ---------- Wochenrückblick ----------
  function weekCard() {
    const w = LP.weekReview(S(), today()), max = Math.max(1, ...w.days.map(d => d.done));
    const facts = [`✅ ${w.total} erledigt`, w.focus ? `⏱️ ${w.focus} Min. Fokus` : null, w.streak > 1 ? `🔥 ${w.streak} Tage in Folge` : null].filter(Boolean).join(' · ');
    return h('section', { class: 'card week-review', 'aria-label': 'Diese Woche' },
      h('h2', {}, '📊 Diese Woche'),
      h('div', { class: 'bars', role: 'img', 'aria-label': w.days.map(d => `${WD2[LP.weekday(d.day)]} ${d.done}`).join(', ') },
        w.days.map(d => h('div', { class: 'bar-col' + (d.day === today() ? ' today' : '') + (d.day > today() ? ' future' : '') },
          h('span', { class: 'cnt' }, d.done ? String(d.done) : ''), h('i', { style: { height: (d.done / max * 70) + '%' } }), h('small', {}, WD2[LP.weekday(d.day)])))),
      h('p', { class: 'muted' }, w.total ? facts : 'Noch nichts abgehakt diese Woche. Ein kleiner Haken reicht für den Anfang.'));
  }

  // ---------- Erinnerungen ----------
  // Ohne Server: prüft alle 30 Sekunden, solange die App offen ist. Push bei geschlossener App braucht später einen Dienst.
  const RKEY = 'lifeos.remind';
  const remindGet = () => { try { return { lead: 0, day: '', seen: [], ...JSON.parse(localStorage.getItem(RKEY) || '{}') }; } catch { return { lead: 0, day: '', seen: [] }; } };
  const remindSet = r => { try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch { /* ohne Speicher keine Erinnerungen */ } };
  function remindSection() {
    const r = remindGet(), perm = 'Notification' in window ? Notification.permission : 'unsupported';
    return [
      h('p', { class: 'muted' }, 'Erinnert dich vor Terminen und Aufgaben mit Uhrzeit, solange Life OS geöffnet ist (auch im Hintergrund-Tab).'),
      h('div', { class: 'row' }, h('label', { class: 'f', for: 'r-lead' }, 'Vorher erinnern'),
        h('select', { id: 'r-lead', 'aria-label': 'Erinnerung vorher', onchange: async e => {
          const lead = +e.target.value; remindSet({ ...remindGet(), lead });
          if (lead && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* Browser fragt nicht */ } }
          toast(lead ? `🔔 ${lead} Minuten vorher` : 'Erinnerungen aus'); render(); checkReminders();
        } }, [[0, 'aus'], [5, '5 Minuten'], [10, '10 Minuten'], [15, '15 Minuten'], [30, '30 Minuten']].map(([v, t]) => h('option', { value: v, selected: r.lead === v }, t)))),
      r.lead && perm === 'denied' ? h('p', { class: 'muted' }, 'ℹ️ Benachrichtigungen sind im Browser blockiert. Du bekommst die Erinnerung dann als Hinweis in der App mit Ton.') : null,
    ];
  }
  function checkReminders() {
    const r = remindGet(); if (!r.lead) return;
    const d = today(); if (r.day !== d) { r.day = d; r.seen = []; }
    const due = LP.dueReminders(S(), d, nowHM(), { lead: r.lead, seen: r.seen });
    if (!due.length) return remindSet(r);
    for (const x of due) {
      r.seen.push(x.key);
      const when = x.inMin > 0 ? `in ${x.inMin} Min.` : x.inMin === 0 ? 'jetzt' : `seit ${-x.inMin} Min.`;
      const text = `${x.emoji} ${x.title} · ${x.start} (${when})`;
      toast('🔔 ' + text); chime();
      if ('Notification' in window && Notification.permission === 'granted') {
        const opts = { body: `${x.start} · ${when}`, tag: x.key, icon: 'icons/logo.svg' };
        navigator.serviceWorker?.getRegistration?.().then(reg => reg ? reg.showNotification(`${x.emoji} ${x.title}`, opts) : new Notification(`${x.emoji} ${x.title}`, opts)).catch(() => { try { new Notification(`${x.emoji} ${x.title}`, opts); } catch { /* nur Hinweis in der App */ } });
      }
    }
    r.seen = r.seen.slice(-200); remindSet(r);
  }

  // ---------- Datenschutz ----------
  function privacySheet() {
    const close = () => scrim.remove();
    const scrim = h('div', { class: 'scrim', onclick: e => e.target === scrim && close(), onkeydown: e => e.key === 'Escape' && close() });
    const sec = (t, ...ps) => [h('h2', {}, t), ...ps.map(p => h('p', {}, p))];
    scrim.append(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Datenschutz' }, h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('h3', {}, '🛡️ Datenschutz in Life OS'),
      sec('Auf deinem Gerät', 'Aufgaben, Termine, Ziele, Bilder und Einstellungen liegen im Speicher dieses Browsers. Importierte Kalenderdateien werden nur hier gelesen. Es gibt keine Werbung, kein Tracking, keine Cookies und keine Analyse-Dienste.'),
      sec('Beim Aufruf der App', 'Die App wird über Cloudflare ausgeliefert. Dabei verarbeitet Cloudflare technisch notwendig deine IP-Adresse und Browser-Angaben, um die Seite zu senden. Life OS selbst speichert davon nichts.'),
      sec('Nur wenn du Sync einschaltest', 'Deine Daten werden auf dem Gerät mit deinem Sync-Passwort verschlüsselt (AES-256) und erst dann an unseren Server bei Supabase in Frankfurt geschickt. Der Server sieht nur unlesbaren Text. Bilder bleiben auf dem Gerät. Gegen Missbrauch zählen wir Anfragen pro Minute; die IP-Adresse wird dafür nur als Prüfsumme mit täglich wechselndem Schlüssel gespeichert und nach einer Stunde gelöscht.'),
      sec('Deine Rechte', 'Unter „Mehr“ kannst du alles exportieren, alles auf diesem Gerät löschen und deine Server-Daten mit einem Tipp löschen. Ein vergessenes Sync-Passwort kann niemand wiederherstellen, auch wir nicht.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: close }, 'Verstanden'))));
    document.body.append(scrim); scrim.querySelector('.btn.primary').focus();
  }

  return { init: u => { U = u; }, importSheet, importHelp, quickBar, startFocus, focusGet, focusView, weekCard, remindSection, checkReminders, privacySheet };
})();
