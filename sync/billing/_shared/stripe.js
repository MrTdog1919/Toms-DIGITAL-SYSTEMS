// CentPilot: Stripe-Webhook prüfen und auf einheitliche Lizenz-Ereignisse übersetzen (nur Server).
// Läuft in Node (require), Deno/Supabase (import → globalThis.CPS). Keine Abhängigkeiten, kein Netz.
// Status: vorbereitet, gegen nachgebildete Stripe-Ereignisse getestet, NICHT gegen echtes Stripe (Konto fehlt).
(function (root) {
  'use strict';
  const subtle = () => (root.crypto && root.crypto.subtle) || require('node:crypto').webcrypto.subtle;
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

  // Stripe-Signatur (Header „Stripe-Signature: t=…,v1=…“) prüfen. HMAC-SHA256 über „t.payload“, Toleranz 5 Minuten.
  async function verifySignature(payload, header, secret, now = Date.now(), toleranceSec = 300) {
    if (!payload || !header || !secret) return false;
    const parts = String(header).split(',').map(x => x.split('=')).filter(x => x.length === 2);
    const t = +((parts.find(x => x[0] === 't') || [])[1]);
    const sigs = parts.filter(x => x[0] === 'v1').map(x => x[1]);
    if (!t || !sigs.length || Math.abs(now / 1000 - t) > toleranceSec) return false;
    const key = await subtle().importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = hex(await subtle().sign('HMAC', key, new TextEncoder().encode(t + '.' + payload)));
    return sigs.some(s => same(s, mac));
  }

  // Für Tests: gültigen Header erzeugen (wie Stripe es tut).
  async function signForTest(payload, secret, now = Date.now()) {
    const t = Math.floor(now / 1000);
    const key = await subtle().importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return 't=' + t + ',v1=' + hex(await subtle().sign('HMAC', key, new TextEncoder().encode(t + '.' + payload)));
  }

  const sec = x => (x ? x * 1000 : null);
  // Laufzeitende: ältere API-Versionen am Abo, neuere (ab 2025-03) an den Positionen.
  const periodEnd = sub => sec(sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end));
  const meta = o => (o && o.metadata) || {};

  // Stripe-Ereignis → Liste einheitlicher Ereignisse für CPL.applyEvent. Unbekannte Typen → [] (wird quittiert, nicht verarbeitet).
  // Konto und Produkt kommen aus metadata (user_id, product), die der Checkout beim Anlegen setzt.
  function toEvents(evt) {
    const o = (evt && evt.data && evt.data.object) || {};
    const at = sec(evt.created) || Date.now();
    const base = { id: evt.id, provider: 'stripe', at };
    switch (evt.type) {
      case 'checkout.session.completed': {
        if (o.mode !== 'payment' || o.payment_status !== 'paid') return []; // Abos laufen über customer.subscription.*
        return [{ ...base, type: 'purchase', ref: o.payment_intent, user: o.client_reference_id || meta(o).user_id, product: meta(o).product || 'cp_lifetime' }];
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const user = meta(o).user_id, prod = meta(o).product;
        const ev = { ...base, ref: o.id, user, product: prod, expires_at: periodEnd(o) };
        if (o.status === 'active' || o.status === 'trialing') {
          const out = [{ ...ev, type: evt.type.endsWith('created') ? 'purchase' : 'renew' }];
          const prev = (evt.data.previous_attributes || {});
          if (o.cancel_at_period_end) out.push({ ...ev, id: evt.id + ':cancel', type: 'cancel' });
          else if (prev.cancel_at_period_end === true) out.push({ ...ev, id: evt.id + ':uncancel', type: 'uncancel' });
          return out;
        }
        if (o.status === 'past_due' || o.status === 'unpaid') return [{ ...ev, type: 'payment_failed' }];
        if (o.status === 'canceled' || o.status === 'incomplete_expired') return [{ ...ev, type: 'expire' }];
        return []; // incomplete: noch nicht bezahlt
      }
      case 'customer.subscription.deleted':
        return [{ ...base, type: 'expire', ref: o.id, user: meta(o).user_id }];
      case 'charge.refunded': {
        if (!o.refunded) return []; // Teil-Erstattung: Lizenz bleibt
        // Abo-Erstattung: Abo-ID steht in metadata (setzt der Checkout), sonst Einmalkauf über payment_intent.
        const ref = meta(o).subscription_id || o.payment_intent;
        return ref ? [{ ...base, type: 'refund', ref }] : [];
      }
      default: return [];
    }
  }

  const CPS = { verifySignature, signForTest, toEvents };
  root.CPS = CPS;
  if (typeof module !== 'undefined' && module.exports) module.exports = CPS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
