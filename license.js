// CentPilot Lizenz-Kern (Free / Plus / Lifetime). Ohne Oberfläche, ohne Netz, ohne Abhängigkeiten.
// Läuft im Browser (klassisches <script>), in Node (require) und in Deno/Supabase (import → globalThis.CPL).
// Enthält: Feature-Flags, Produktkatalog, Funktions-Zuordnung, Lizenz-Rechnung (Server), Prüfung des signierten Lizenz-Tokens (App).
// WICHTIG: Solange PREMIUM_ENABLED=false ist, gibt can() IMMER true zurück. Dann ändert sich für Nutzer nichts.
// Status: vorbereitet, nicht live. Keine echten Zahlungen. Siehe docs/MONETARISIERUNG.md.
(function (root) {
  'use strict';

  // ---------- Feature-Flags (Standard: alles aus) ----------
  const DEFAULT_FLAGS = Object.freeze({
    MONETIZATION_ENABLED: false, // Upgrade-Seite mit Kauf-Knöpfen, Tarif-Hinweise
    PREMIUM_ENABLED: false,      // Plus-Funktionen wirklich sperren (false = alles frei wie heute)
    BETA_MODE: true,             // Beta-Phase: niemand wird zu Käufen gedrängt
  });
  let flags = { ...DEFAULT_FLAGS };
  // Flags nur zusammen mit einer neuen App-Version ändern (kein Fernschalter, der Funktionen sperrt).
  function setFlags(f) { flags = { ...DEFAULT_FLAGS, ...(f || {}) }; if (flags.BETA_MODE) flags.PREMIUM_ENABLED = false; return { ...flags }; }
  const getFlags = () => ({ ...flags });

  // ---------- Produktkatalog ----------
  // Preise in Cent, brutto inkl. USt. (rechtlich ungeprüft: Preisangaben, USt., Kleinunternehmer).
  const CATALOG = Object.freeze([
    { id: 'cp_free', name: 'CentPilot Free', kind: 'free', period: null, price_cents: 0 },
    { id: 'cp_plus_monthly', name: 'CentPilot Plus', kind: 'subscription', period: 'month', price_cents: 299 },
    { id: 'cp_plus_yearly', name: 'CentPilot Plus', kind: 'subscription', period: 'year', price_cents: 2499 },
    { id: 'cp_lifetime', name: 'CentPilot Lifetime', kind: 'lifetime', period: null, price_cents: 4999 },
  ]);
  const product = id => CATALOG.find(p => p.id === id) || null;

  // ---------- Funktionen und Grenzen ----------
  // Vorschlag (Entscheidung Tom vor Release offen): Free behält alles, nur mit Mengen-Grenzen. Plus = ohne Grenzen + Extras.
  const FEATURES = Object.freeze({
    budgets_unlimited: { name: 'Unbegrenzte Budget-Töpfe', free_limit: 3 },
    goals_unlimited: { name: 'Unbegrenzte Sparziele', free_limit: 1 },
    forecast_extended: { name: 'Ausblick 30 statt 7 Tage' },
    debts: { name: 'Schulden- und Ratenverwaltung' },
    csv_export: { name: 'CSV-Export' },
    stats_extended: { name: 'Erweiterte Statistiken und Händler-Bericht' },
    detection: { name: 'Erkennung Abos & Fixkosten' },
    customize: { name: 'Startseite anpassen' },
  });

  // ---------- Lizenzstatus ----------
  const STATUS = Object.freeze(['FREE', 'PLUS_MONTHLY', 'PLUS_YEARLY', 'LIFETIME', 'EXPIRED', 'CANCELLED', 'PAYMENT_PENDING', 'REFUNDED']);
  const PLUS_ACCESS = new Set(['PLUS_MONTHLY', 'PLUS_YEARLY', 'LIFETIME', 'CANCELLED', 'PAYMENT_PENDING']);
  const GRACE_DAYS = 7;          // Zahlung fehlgeschlagen: so lange bleibt Plus noch an
  const TOKEN_DAYS = 30;         // So lange gilt ein Lizenz-Token offline
  const DAY = 86400000;
  const ts = x => (x == null ? null : typeof x === 'number' ? x : Date.parse(x));

  // Server: Lizenz eines Kontos aus seinen Käufen ausrechnen.
  // purchases: [{ provider, ref, product, status: ACTIVE|CANCELLED|PAYMENT_PENDING|EXPIRED|REFUNDED, expires_at, grace_until, updated_at }]
  function effective(purchases, now = Date.now()) {
    const list = (purchases || []).filter(p => product(p.product));
    const live = p => {
      if (p.status === 'REFUNDED' || p.status === 'EXPIRED') return false;
      if (product(p.product).kind === 'lifetime') return p.status === 'ACTIVE';
      const exp = ts(p.expires_at);
      if (p.status === 'PAYMENT_PENDING') return ts(p.grace_until || exp) > now;
      return exp != null && exp > now;
    };
    const life = list.find(p => product(p.product).kind === 'lifetime' && live(p));
    if (life) return { status: 'LIFETIME', product: life.product, until: null, plus: true };
    const subs = list.filter(p => product(p.product).kind === 'subscription' && live(p)).sort((a, b) => ts(b.expires_at) - ts(a.expires_at));
    if (subs.length) {
      const s = subs.find(p => p.status === 'ACTIVE') || subs[0];
      const status = s.status === 'ACTIVE' ? (product(s.product).period === 'year' ? 'PLUS_YEARLY' : 'PLUS_MONTHLY') : s.status;
      return { status, product: s.product, until: s.status === 'PAYMENT_PENDING' ? ts(s.grace_until || s.expires_at) : ts(s.expires_at), plus: true };
    }
    const last = list.slice().sort((a, b) => (ts(b.updated_at) || 0) - (ts(a.updated_at) || 0))[0];
    if (last) return { status: last.status === 'REFUNDED' ? 'REFUNDED' : 'EXPIRED', product: last.product, until: null, plus: false };
    return { status: 'FREE', product: 'cp_free', until: null, plus: false };
  }

  // Server: ein vereinheitlichtes Zahlungs-Ereignis anwenden (Stripe, Apple, Google werden vorher darauf übersetzt).
  // ev: { id, provider, type, ref, user, product, at, expires_at }
  // type: purchase | renew | cancel | uncancel | payment_failed | recover | expire | refund
  // db: { events: Set|{has,add}, purchases: Map key=provider:ref }  → idempotent, ein Kauf gehört genau einem Konto.
  function applyEvent(db, ev, now = Date.now()) {
    if (!ev || !ev.id || !ev.provider || !ev.ref || !ev.type) return { ok: false, error: 'Ereignis unvollständig' };
    if (db.events.has(ev.provider + ':' + ev.id)) return { ok: true, duplicate: true };
    const key = ev.provider + ':' + ev.ref;
    const cur = db.purchases.get(key);
    if (cur && ev.user && cur.user !== ev.user) return { ok: false, error: 'Kauf gehört bereits einem anderen Konto' };
    const at = ts(ev.at) || now;
    let p = cur ? { ...cur } : null;
    if (!p) {
      // Reihenfolge nicht garantiert (Webhooks): Verlängerung vor dem Kauf-Ereignis zählt als Kauf, wenn Konto + Produkt dabei sind.
      if (!['purchase', 'renew', 'recover'].includes(ev.type)) return { ok: false, error: 'Unbekannter Kauf: ' + ev.type, retry: true };
      if (!ev.user || !product(ev.product) || product(ev.product).kind === 'free') return { ok: false, error: 'Konto oder Produkt fehlt' };
      p = { provider: ev.provider, ref: ev.ref, user: ev.user, product: ev.product, status: 'ACTIVE', started_at: at, expires_at: null, grace_until: null };
    }
    if (cur && ts(cur.updated_at) > at && ev.type !== 'refund') { db.events.add(ev.provider + ':' + ev.id); return { ok: true, stale: true, purchase: cur }; } // älteres Ereignis kommt zu spät
    const kind = product(p.product).kind;
    switch (ev.type) {
      case 'purchase': case 'renew': case 'recover':
        if (p.status === 'REFUNDED') break; // erstattet bleibt erstattet
        p.status = 'ACTIVE'; p.grace_until = null;
        if (ev.product && product(ev.product) && product(ev.product).kind !== 'free') p.product = ev.product; // Wechsel monatlich ↔ jährlich
        if (kind !== 'lifetime') p.expires_at = ts(ev.expires_at) || p.expires_at;
        break;
      case 'cancel': if (p.status === 'ACTIVE' && kind !== 'lifetime') p.status = 'CANCELLED'; break;
      case 'uncancel': if (p.status === 'CANCELLED') p.status = 'ACTIVE'; break;
      case 'payment_failed': if (kind !== 'lifetime' && p.status !== 'REFUNDED') { p.status = 'PAYMENT_PENDING'; p.grace_until = Math.max(ts(p.expires_at) || 0, at) + GRACE_DAYS * DAY; } break;
      case 'expire': if (p.status !== 'REFUNDED') p.status = 'EXPIRED'; break;
      case 'refund': p.status = 'REFUNDED'; break;
      default: return { ok: false, error: 'Unbekannter Ereignistyp: ' + ev.type };
    }
    p.updated_at = at;
    db.purchases.set(key, p);
    db.events.add(ev.provider + ':' + ev.id);
    return { ok: true, purchase: p };
  }
  const purchasesOf = (db, user) => [...db.purchases.values()].filter(p => p.user === user);

  // ---------- App: was ist freigeschaltet? ----------
  // lic = geprüfter Token-Inhalt oder null. Ohne PREMIUM_ENABLED ist alles frei.
  function can(feature, lic, count) {
    if (!flags.PREMIUM_ENABLED || flags.BETA_MODE) return true;
    if (lic && PLUS_ACCESS.has(lic.status)) return true;
    const f = FEATURES[feature];
    if (!f) return true; // unbekannte Funktion nie sperren
    if (f.free_limit != null && count != null) return count < f.free_limit;
    return false;
  }
  function label(lic) {
    if (!flags.PREMIUM_ENABLED || flags.BETA_MODE) return { title: 'Beta', text: 'Alle Funktionen frei, ohne Kosten.' };
    const s = lic ? lic.status : 'FREE';
    return ({
      FREE: { title: 'Free', text: 'Kostenlos, dauerhaft.' },
      PLUS_MONTHLY: { title: 'Plus (monatlich)', text: 'Verlängert sich monatlich, jederzeit kündbar.' },
      PLUS_YEARLY: { title: 'Plus (jährlich)', text: 'Verlängert sich jährlich, jederzeit kündbar.' },
      LIFETIME: { title: 'Lifetime', text: 'Einmal gekauft, dauerhaft freigeschaltet.' },
      CANCELLED: { title: 'Plus (gekündigt)', text: 'Läuft bis zum Ende des bezahlten Zeitraums.' },
      PAYMENT_PENDING: { title: 'Plus (Zahlung offen)', text: 'Bitte Zahlungsart prüfen. Plus bleibt noch einige Tage an.' },
      EXPIRED: { title: 'Free', text: 'Plus ist abgelaufen. Deine Daten bleiben vollständig erhalten.' },
      REFUNDED: { title: 'Free', text: 'Kauf erstattet. Deine Daten bleiben vollständig erhalten.' },
    })[s] || { title: 'Free', text: '' };
  }

  // ---------- Lizenz-Token (ES256, kompaktes JWT) ----------
  // Der Server signiert { sub, status, product, until, iat, exp }. Die App prüft nur mit dem öffentlichen Schlüssel.
  const subtle = () => (root.crypto && root.crypto.subtle) || (typeof require === 'function' ? require('node:crypto').webcrypto.subtle : null);
  const b64u = {
    enc: bytes => { let s = ''; new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec: str => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); },
  };
  const utf8 = s => new TextEncoder().encode(s);
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
  async function signToken(payloadIn, privateJwk, now = Date.now()) {
    const key = await subtle().importKey('jwk', privateJwk, ALG, false, ['sign']);
    const payload = { ...payloadIn, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + TOKEN_DAYS * 86400 };
    const head = b64u.enc(utf8(JSON.stringify({ alg: 'ES256', typ: 'JWT' }))) + '.' + b64u.enc(utf8(JSON.stringify(payload)));
    const sig = await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(head));
    return head + '.' + b64u.enc(sig);
  }
  // Gibt den Inhalt zurück oder null (falsche Signatur, abgelaufen, kaputt). Nie Fehler werfen.
  async function verifyToken(token, publicJwk, now = Date.now()) {
    try {
      if (!token || !publicJwk) return null;
      const [h, p, s] = String(token).split('.');
      if (!h || !p || !s) return null;
      const head = JSON.parse(new TextDecoder().decode(b64u.dec(h)));
      if (head.alg !== 'ES256') return null;
      const key = await subtle().importKey('jwk', publicJwk, ALG, false, ['verify']);
      const good = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64u.dec(s), utf8(h + '.' + p));
      if (!good) return null;
      const body = JSON.parse(new TextDecoder().decode(b64u.dec(p)));
      if (!body.exp || body.exp * 1000 < now) return null;
      if (!STATUS.includes(body.status)) return null;
      if (body.until && body.until < now && body.status !== 'LIFETIME') return { ...body, status: 'EXPIRED' };
      return body;
    } catch (e) { return null; }
  }

  const fmt = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
  const CPL = { DEFAULT_FLAGS, setFlags, getFlags, CATALOG, product, FEATURES, STATUS, PLUS_ACCESS, GRACE_DAYS, TOKEN_DAYS, effective, applyEvent, purchasesOf, can, label, signToken, verifyToken, fmt, b64u };
  root.CPL = CPL;
  if (typeof module !== 'undefined' && module.exports) module.exports = CPL;
})(typeof globalThis !== 'undefined' ? globalThis : this);
