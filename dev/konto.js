// CentPilot Konto-Kern (Anmeldung für Tarif/Lizenz). Ohne Oberfläche, ohne Abhängigkeiten.
// Läuft im Browser (klassisches <script>, globalThis.CPK) und in Node (require) für Tests.
//
// Zweck: Ein Konto dient NUR dazu, eine gekaufte Lizenz einer Person zuzuordnen (Plus/Lifetime auf mehreren Geräten).
// Es werden KEINE Finanzdaten übertragen. Umsätze, Budgets usw. bleiben auf dem Gerät bzw. im verschlüsselten Gerätesync.
// Server: Supabase Auth (GoTrue-REST) + Funktion „license“ im Produkt-Projekt. Keine eigene Benutzerverwaltung.
//
// Status: Entwurf. Standardmäßig AUS (kein Server eingetragen). Einschalten nur mit Toms Freigabe:
// dann CONFIG.url + CONFIG.key (öffentlicher „publishable“ Schlüssel) eintragen.
(function (root) {
  'use strict';

  const CONFIG = Object.freeze({ url: '', key: '' }); // leer = Konten aus
  const MIN_PW = 10;
  const SKEW = 60; // Sekunden: Token so viel früher erneuern

  const cfg = () => {
    const c = root.CPK_CONFIG || CONFIG; // CPK_CONFIG nur für Tests
    return c && c.url && c.key ? { url: String(c.url).replace(/\/+$/, ''), key: String(c.key) } : null;
  };
  const enabled = () => !!cfg();

  // ---------- Prüfungen (ohne Netz) ----------
  const mailOk = m => typeof m === 'string' && m.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m.trim());
  function pwProblem(pw) {
    if (typeof pw !== 'string' || pw.length < MIN_PW) return `Mindestens ${MIN_PW} Zeichen.`;
    if (pw.length > 72) return 'Höchstens 72 Zeichen.';
    if (/^(.)\1+$/.test(pw)) return 'Bitte nicht nur ein Zeichen wiederholen.';
    return '';
  }

  // Fehlermeldungen von Supabase in verständliches Deutsch übersetzen (keine technischen Details anzeigen)
  function meldung(status, body) {
    const t = String((body && (body.error_code || body.code || body.msg || body.message || body.error_description || body.error)) || '').toLowerCase();
    if (/invalid.*(login|credentials|grant)/.test(t)) return 'E-Mail oder Passwort stimmt nicht.';
    if (/not.*confirmed/.test(t)) return 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in der Mail).';
    if (/already.*(registered|exists)|user_already_exists/.test(t)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.';
    if (/weak|password/.test(t)) return 'Das Passwort ist zu schwach.';
    if (status === 429 || /rate|too many/.test(t)) return 'Zu viele Versuche. Bitte später noch einmal.';
    if (status === 409) return 'Bitte zuerst das Abo kündigen.';
    if (status === 401) return 'Bitte neu anmelden.';
    if (status >= 500) return 'Der Server ist gerade nicht erreichbar. Bitte später noch einmal.';
    return 'Das hat nicht geklappt. Bitte später noch einmal.';
  }

  // ---------- Sitzung (lokal gespeichert) ----------
  // store: { get(k), set(k, v), del(k) } – im Browser localStorage, in Tests ein Objekt
  const browserStore = () => ({
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } },
    del: k => { try { localStorage.removeItem(k); } catch (e) { } },
  });

  function create(opts) {
    const o = opts || {};
    const prefix = o.prefix || 'moneypilot.v1';
    const store = o.store || browserStore();
    const net = o.fetch || ((...a) => root.fetch(...a));
    const now = o.now || (() => Date.now());
    const SK = prefix + '.konto', LK = prefix + '.lizenz';

    const load = () => { try { return JSON.parse(store.get(SK) || 'null'); } catch (e) { return null; } };
    const save = s => { if (s) store.set(SK, JSON.stringify(s)); else store.del(SK); };
    const fromToken = b => ({
      email: (b.user && b.user.email) || '',
      user_id: (b.user && b.user.id) || '',
      access_token: b.access_token, refresh_token: b.refresh_token,
      expires_at: b.expires_at ? b.expires_at * 1000 : now() + (b.expires_in || 3600) * 1000,
    });

    async function call(path, body, token) {
      const c = cfg();
      if (!c) return { ok: false, status: 0, error: 'Konten sind noch nicht eingeschaltet.' };
      let r;
      try {
        r = await net(c.url + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json', apikey: c.key, ...(token ? { authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify(body || {}),
        });
      } catch (e) { return { ok: false, status: 0, error: 'Keine Verbindung. Bitte Internet prüfen.' }; }
      let b = null; try { b = await r.json(); } catch (e) { }
      return r.ok ? { ok: true, status: r.status, body: b || {} } : { ok: false, status: r.status, error: meldung(r.status, b), body: b };
    }

    const api = {
      enabled,
      current() { const s = load(); return s ? { email: s.email, user_id: s.user_id } : null; },

      async register(email, pw) {
        email = String(email || '').trim().toLowerCase();
        if (!mailOk(email)) return { ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' };
        const p = pwProblem(pw); if (p) return { ok: false, error: p };
        const r = await call('/auth/v1/signup', { email, password: pw });
        if (!r.ok) return r;
        if (r.body.access_token) { save(fromToken(r.body)); return { ok: true, angemeldet: true }; }
        return { ok: true, angemeldet: false, info: 'Fast geschafft: Bitte bestätige deine E-Mail-Adresse über den Link in der Mail und melde dich dann an.' };
      },

      async login(email, pw) {
        email = String(email || '').trim().toLowerCase();
        if (!mailOk(email) || !pw) return { ok: false, error: 'Bitte E-Mail und Passwort eingeben.' };
        const r = await call('/auth/v1/token?grant_type=password', { email, password: pw });
        if (!r.ok) return r;
        save(fromToken(r.body));
        return { ok: true, angemeldet: true };
      },

      async passwortVergessen(email) {
        email = String(email || '').trim().toLowerCase();
        if (!mailOk(email)) return { ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' };
        const r = await call('/auth/v1/recover', { email });
        // Immer gleiche Antwort, damit niemand prüfen kann, ob ein Konto existiert
        return r.ok || r.status === 404 || r.status === 400 ? { ok: true, info: 'Wenn es ein Konto gibt, kommt gleich eine Mail zum Zurücksetzen.' } : r;
      },

      // Gültigen Zugangs-Token holen (bei Bedarf erneuern)
      async token() {
        const s = load(); if (!s) return null;
        if (s.expires_at - SKEW * 1000 > now()) return s.access_token;
        const r = await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token });
        if (!r.ok) { if (r.status === 400 || r.status === 401) save(null); return null; }
        const n = fromToken(r.body); if (!n.email) n.email = s.email; if (!n.user_id) n.user_id = s.user_id;
        save(n); return n.access_token;
      },

      // Lizenz vom Server holen und den signierten Token lokal ablegen (wird offline mit CPL.verifyToken geprüft)
      async lizenz() {
        const t = await api.token();
        if (!t) return { ok: false, error: 'Bitte anmelden.' };
        const r = await call('/functions/v1/license/me', {}, t);
        if (!r.ok) return r;
        if (r.body.token) store.set(LK, r.body.token);
        return { ok: true, status: r.body.status, product: r.body.product, until: r.body.until };
      },

      // Konto endgültig löschen (DSGVO). Der Server löscht Konto, Käufe-Zuordnung und Lizenz-Cache.
      // Finanzdaten liegen nie auf diesem Server und bleiben auf dem Gerät. Bestätigung "LÖSCHEN" ist Pflicht.
      async loeschen(bestaetigung) {
        if (String(bestaetigung || '').trim().toUpperCase() !== 'LÖSCHEN') return { ok: false, error: 'Zur Bestätigung bitte LÖSCHEN eintippen.' };
        const t = await api.token();
        if (!t) return { ok: false, error: 'Bitte anmelden.' };
        const r = await call('/functions/v1/license/delete', { bestaetigung: 'LÖSCHEN' }, t);
        if (!r.ok) return r.status === 409 ? { ok: false, error: (r.body && r.body.error) || 'Bitte zuerst das Abo kündigen.' } : r;
        save(null); store.del(LK);
        return { ok: true, info: 'Dein Konto wurde gelöscht. Deine Daten auf diesem Gerät sind unverändert.' };
      },

      // Abmelden: Sitzung und Lizenz-Token auf DIESEM Gerät löschen. Finanzdaten bleiben unberührt.
      async logout() {
        const s = load();
        if (s && s.access_token) await call('/auth/v1/logout', {}, s.access_token).catch(() => null);
        save(null); store.del(LK);
        return { ok: true };
      },
    };
    return api;
  }

  const CPK = { CONFIG, MIN_PW, enabled, mailOk, pwProblem, meldung, create };
  root.CPK = CPK;
  if (typeof module !== 'undefined' && module.exports) module.exports = CPK;
})(typeof globalThis !== 'undefined' ? globalThis : this);
