// CentPilot Google-Dienste (Dev-Patch 99zn): eine gemeinsame Schnittstelle für Gmail, Google Kalender und Google Drive.
// Läuft nur im Browser des Nutzers: kein Server, kein Refresh-Token, keine Schlüssel im Code.
// - Jeder Dienst wird einzeln eingeschaltet (anfangs aus), mit eigener Einwilligung (Datum + Textversion).
// - Jeder Dienst bekommt eine eigene Google-Anmeldung mit genau EINEM, möglichst kleinen Bereich (Scope).
//   Ein Token gilt nur für die Adressen seines Dienstes (strikte Trennung).
// - Zugangs-Token liegen nur im Sitzungsspeicher (sessionStorage) und laufen nach höchstens 1 Stunde ab.
// - Die OAuth-Client-ID trägt der Nutzer selbst ein (sie ist kein Geheimnis). Ein Client-Secret wird nie gebraucht.
// - Inhalte (Mails, Termine, Dateien) werden nicht gespeichert und nie an eine KI gesendet.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPG = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

  // v = Textversion der Einwilligung. Ändert sich der Text, muss neu zugestimmt werden.
  const DIENSTE = Object.freeze({
    gmail: Object.freeze({
      v: 1, titel: 'Gmail', ic: '📬', profil: 'postfach',
      scope: 'https://www.googleapis.com/auth/gmail.metadata',
      api: ['https://gmail.googleapis.com/gmail/v1/users/me/'],
      zweck: 'Zeigt dir, wie viele Mails ungelesen sind, und die letzten 10 Absender mit Betreff.',
      umfang: 'Nur Kopfzeilen (Absender, Betreff, Datum, Labels). Den Text und Anhänge deiner Mails kann CentPilot mit dieser Freigabe nicht lesen. Nichts wird geändert, verschoben oder gelöscht.',
    }),
    kalender: Object.freeze({
      v: 1, titel: 'Google Kalender', ic: '📆', profil: 'kalender',
      scope: 'https://www.googleapis.com/auth/calendar.events.readonly',
      api: ['https://www.googleapis.com/calendar/v3/'],
      zweck: 'Zeigt deine Termine der nächsten 7 Tage aus deinem Hauptkalender.',
      umfang: 'Nur lesen: Titel, Beginn und Ende. CentPilot kann mit dieser Freigabe nichts eintragen, ändern oder löschen.',
    }),
    drive: Object.freeze({
      v: 1, titel: 'Google Drive', ic: '🗂️', profil: 'drive',
      scope: 'https://www.googleapis.com/auth/drive.file',
      api: ['https://www.googleapis.com/drive/v3/files', 'https://www.googleapis.com/upload/drive/v3/files'],
      zweck: 'Speichert auf dein Tippen ein Backup von CentPilot in deinem Google Drive und zeigt diese Backups an.',
      umfang: 'Nur Dateien, die CentPilot selbst angelegt hat. Deine übrigen Dateien und Ordner sieht CentPilot nicht. Das Backup enthält alle deine Einträge und liegt danach unverschlüsselt in deinem Drive.',
    }),
  });
  const IDS = Object.keys(DIENSTE);
  const CLIENT_RE = /^[0-9]{6,30}-[a-z0-9]{10,64}\.apps\.googleusercontent\.com$/;
  const MAX_TTL = 3600; // Sekunden, mehr gibt Google für Browser-Token nicht aus

  function clientIdOk(id) { return CLIENT_RE.test(String(id || '').trim()); }
  function apiErlaubt(dienst, url) {
    const d = DIENSTE[dienst]; if (!d) return false;
    const u = String(url || '');
    if (/\.\.|%2e|[\\@#]/i.test(u.split('?')[0])) return false; // keine Pfad-Tricks
    return d.api.some(p => u === p || u.startsWith(p.endsWith('/') ? p : p + '/') || u.startsWith(p + '?'));
  }
  // Fragment der Google-Antwort (#access_token=…&state=…) lesen, ohne etwas zu speichern.
  function fragmentLesen(hash) {
    const h = String(hash || '').replace(/^#/, '');
    if (!/(^|&)(access_token|error)=/.test(h) || !/(^|&)state=/.test(h)) return null;
    const p = new URLSearchParams(h);
    return { token: p.get('access_token') || '', state: p.get('state') || '', scope: p.get('scope') || '', expires: +p.get('expires_in') || 0, error: p.get('error') || '' };
  }
  // Gmail: Kopfzeilen einer Nachricht (format=metadata) in eine kurze Zeile wandeln.
  function gmailZeile(msg) {
    const hs = (msg && msg.payload && msg.payload.headers) || [];
    const h = n => { const x = hs.find(y => String(y.name).toLowerCase() === n); return x ? String(x.value) : ''; };
    const von = h('from').replace(/\s*<[^>]*>\s*$/, '').replace(/^"|"$/g, '').trim() || h('from');
    return { id: String((msg && msg.id) || ''), von: von.slice(0, 80), betreff: (h('subject') || '(ohne Betreff)').slice(0, 120), datum: h('date'), ungelesen: ((msg && msg.labelIds) || []).includes('UNREAD') };
  }
  // Kalender: Termine (events.list) vereinfachen.
  function kalenderTermine(json) {
    return ((json && json.items) || []).filter(e => e && e.status !== 'cancelled').map(e => ({
      titel: String(e.summary || '(ohne Titel)').slice(0, 120),
      beginn: (e.start && (e.start.dateTime || e.start.date)) || '', ende: (e.end && (e.end.dateTime || e.end.date)) || '',
      ganztag: !!(e.start && e.start.date && !e.start.dateTime),
    }));
  }
  // Drive: multipart-Inhalt für ein neues JSON-Backup (nur Datei-Name, Typ und App-Kennung als Metadaten).
  function driveMultipart(name, inhalt, grenze) {
    const meta = { name, mimeType: 'application/json', appProperties: { centpilot: 'backup' } };
    return { typ: 'multipart/related; boundary=' + grenze, body: `--${grenze}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${grenze}\r\nContent-Type: application/json\r\n\r\n${inhalt}\r\n--${grenze}--` };
  }

  function create(o) {
    o = o || {};
    const prefix = (o.prefix || 'centpilot') + '.google';
    const ls = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const ss = o.session || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    const now = o.now || (() => Date.now());
    const rnd = o.rnd || (() => { const a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); });
    const lesen = (st, k, def) => { try { const v = st && st.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } };
    const schreiben = (st, k, v) => { try { if (v == null) st.removeItem(k); else st.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const cfg = () => { const c = lesen(ls, prefix, null); return c && typeof c === 'object' ? { clientId: c.clientId || '', einw: c.einw && typeof c.einw === 'object' ? c.einw : {} } : { clientId: '', einw: {} }; };
    const cfgSave = c => schreiben(ls, prefix, c);
    const tokKey = id => prefix + '.tok.' + id, stateKey = prefix + '.state';

    function clientId() { return cfg().clientId; }
    function setClientId(id) {
      id = String(id || '').trim();
      if (id && !clientIdOk(id)) return { ok: false, grund: 'Das sieht nicht wie eine Google-Client-ID aus (…apps.googleusercontent.com).' };
      const c = cfg(); c.clientId = id; cfgSave(c); return { ok: true };
    }
    function eingeschaltet(id) { const e = cfg().einw[id]; return !!(DIENSTE[id] && e && e.ja && e.v === DIENSTE[id].v); }
    function einwilligung(id) { return cfg().einw[id] || null; }
    function token(id) {
      const t = lesen(ss, tokKey(id), null);
      if (!t || !t.token || !eingeschaltet(id) || now() >= t.bis) { if (t) schreiben(ss, tokKey(id), null); return null; }
      return t.token;
    }
    function status(id) {
      const t = lesen(ss, tokKey(id), null);
      return { an: eingeschaltet(id), verbunden: !!token(id), bis: t && t.bis && token(id) ? t.bis : 0, einwilligung: einwilligung(id) };
    }
    // Einschalten = Einwilligung festhalten. Erst danach kann angemeldet werden.
    function einschalten(id, ja) {
      if (!DIENSTE[id]) return { ok: false, grund: 'unbekannt' };
      if (ja !== true) return { ok: false, grund: 'Ohne Zustimmung bleibt der Dienst aus.' };
      const c = cfg(); c.einw[id] = { ja: true, zeit: new Date(now()).toISOString(), v: DIENSTE[id].v }; cfgSave(c); return { ok: true };
    }
    // Ausschalten = Einwilligung zurücknehmen und Token sofort vergessen. Gibt das Token zurück, damit es bei Google widerrufen werden kann.
    function ausschalten(id) {
      if (!DIENSTE[id]) return { ok: false, grund: 'unbekannt' };
      const t = lesen(ss, tokKey(id), null); schreiben(ss, tokKey(id), null);
      const c = cfg(); c.einw[id] = { ja: false, zeit: new Date(now()).toISOString(), v: DIENSTE[id].v }; cfgSave(c);
      const s = lesen(ss, stateKey, null); if (s && s.dienst === id) schreiben(ss, stateKey, null);
      return { ok: true, token: t && t.token ? t.token : '' };
    }
    function anmeldeUrl(id, redirectUri, hinweis) {
      const d = DIENSTE[id]; if (!d) throw new Error('Unbekannter Dienst.');
      if (!eingeschaltet(id)) throw new Error('Bitte zuerst zustimmen.');
      const cid = clientId(); if (!clientIdOk(cid)) throw new Error('Bitte zuerst deine Google-Client-ID eintragen.');
      if (!/^https:\/\/|^http:\/\/localhost[:/]/.test(String(redirectUri || ''))) throw new Error('Weiterleitungs-Adresse muss https sein.');
      const state = id + '.' + rnd();
      schreiben(ss, stateKey, { state, dienst: id, zeit: now() });
      const q = new URLSearchParams({ client_id: cid, redirect_uri: redirectUri, response_type: 'token', scope: d.scope, state, include_granted_scopes: 'false', prompt: 'consent' });
      if (hinweis) q.set('login_hint', String(hinweis));
      return AUTH_URL + '?' + q.toString();
    }
    // Antwort von Google übernehmen. Prüft state (gegen fremde Weiterleitungen) und dass genau der erwartete Bereich erteilt wurde.
    function antwort(hash) {
      const f = fragmentLesen(hash); if (!f) return null;
      const s = lesen(ss, stateKey, null); schreiben(ss, stateKey, null);
      if (!s || s.state !== f.state || now() - s.zeit > 15 * 60000) return { ok: false, dienst: s && s.dienst, grund: 'Die Anmeldung passt nicht zu dieser Sitzung. Bitte noch einmal verbinden.' };
      const id = s.dienst;
      if (f.error) return { ok: false, dienst: id, grund: f.error === 'access_denied' ? 'Bei Google abgelehnt. Es wurde nichts verbunden.' : 'Google meldet: ' + f.error };
      if (!eingeschaltet(id)) return { ok: false, dienst: id, grund: 'Der Dienst ist inzwischen ausgeschaltet.' };
      const erteilt = f.scope.split(/\s+/).filter(Boolean);
      if (erteilt.length !== 1 || erteilt[0] !== DIENSTE[id].scope) return { ok: false, dienst: id, grund: 'Google hat nicht genau die angefragte Freigabe erteilt. Es wurde nichts verbunden.', token: f.token };
      const ttl = Math.min(Math.max(f.expires || 0, 60), MAX_TTL);
      schreiben(ss, tokKey(id), { token: f.token, bis: now() + (ttl - 30) * 1000 });
      return { ok: true, dienst: id };
    }
    // Fetch-Optionen für einen API-Aufruf. Wirft, wenn die Adresse nicht zum Dienst gehört (Token-Trennung).
    function anfrage(id, url, init) {
      if (!apiErlaubt(id, url)) throw new Error('Diese Adresse gehört nicht zu ' + (DIENSTE[id] ? DIENSTE[id].titel : id) + '.');
      const t = token(id); if (!t) throw new Error('Nicht verbunden. Bitte neu verbinden (Freigaben gelten höchstens 1 Stunde).');
      init = init || {};
      return { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { ...(init.headers || {}), Authorization: 'Bearer ' + t } };
    }
    // Token vergessen (z. B. abgelaufen, 401), Einwilligung bleibt.
    function tokenWeg(id) { schreiben(ss, tokKey(id), null); }
    function widerrufAnfrage(tok) {
      return { url: REVOKE_URL, init: { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(tok) } };
    }
    // Alles zu Google auf diesem Gerät vergessen (Client-ID, Einwilligungen, Token).
    function allesVergessen() {
      const toks = IDS.map(id => (lesen(ss, tokKey(id), null) || {}).token).filter(Boolean);
      for (const id of IDS) schreiben(ss, tokKey(id), null);
      schreiben(ss, stateKey, null); schreiben(ls, prefix, null);
      return toks;
    }
    return { clientId, setClientId, eingeschaltet, einwilligung, status, einschalten, ausschalten, anmeldeUrl, antwort, token, anfrage, tokenWeg, widerrufAnfrage, allesVergessen };
  }

  return { DIENSTE, IDS, AUTH_URL, REVOKE_URL, clientIdOk, apiErlaubt, fragmentLesen, gmailZeile, kalenderTermine, driveMultipart, create };
});
