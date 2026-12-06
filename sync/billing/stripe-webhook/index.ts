// CentPilot Produkt-Server: Funktion „stripe-webhook“ (Supabase Edge Function, Deno, verify_jwt=false).
// Prüft die Stripe-Signatur, übersetzt Ereignisse (billing/stripe.js), wendet sie idempotent an (billing/license.js)
// und rechnet die Lizenz des Kontos neu. Antwortet 500 bei Fehlern, damit Stripe es erneut schickt.
// Status: Entwurf. Logik mit nachgebildeten Ereignissen getestet (tests/billing-test.js), nicht gegen echtes Stripe.
// Secrets: STRIPE_WEBHOOK_SECRET (whsec_…, Testmodus), LICENSE_PRIVATE_JWK.
import { createClient } from "jsr:@supabase/supabase-js@2";
import "../_shared/license.js";
import "../_shared/stripe.js";
// deno-lint-ignore no-explicit-any
const G = globalThis as any;
const CPL = G.CPL, CPS = G.CPS;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const iso = (x: number | null) => (x ? new Date(x).toISOString() : null);
const ms = (x: string | null) => (x ? Date.parse(x) : null);

async function handle(ev: Record<string, unknown> & { id: string; provider: string; ref: string; type: string; user?: string }) {
  // 1) Idempotenz: Ereignis eintragen. Schon verarbeitet → nichts tun.
  const { data: seen } = await db.from("payment_events").select("id, processed_at").eq("provider", ev.provider).eq("provider_event_id", ev.id).maybeSingle();
  if (seen?.processed_at) return "doppelt";
  if (!seen) {
    const { error } = await db.from("payment_events").insert({ provider: ev.provider, provider_event_id: ev.id, type: ev.type, user_id: ev.user || null, provider_ref: ev.ref });
    if (error && !String(error.message).includes("duplicate")) throw error;
  }
  // 2) Bisherigen Kauf laden und Ereignis mit dem gleichen Kern wie in den Tests anwenden.
  const { data: row } = await db.from("purchases").select("*").eq("provider", ev.provider).eq("provider_ref", ev.ref).maybeSingle();
  const purchases = new Map();
  if (row) purchases.set(ev.provider + ":" + ev.ref, { provider: row.provider, ref: row.provider_ref, user: row.user_id, product: row.product_id, status: row.status, started_at: ms(row.started_at), expires_at: ms(row.expires_at), grace_until: ms(row.grace_until), updated_at: ms(row.updated_at) });
  const r = CPL.applyEvent({ events: new Set(), purchases }, ev);
  if (!r.ok) {
    if (r.retry) throw new Error(r.error); // Stripe schickt später nochmal (Reihenfolge)
    await db.from("payment_events").update({ processed_at: new Date().toISOString(), result: "abgelehnt: " + r.error }).eq("provider", ev.provider).eq("provider_event_id", ev.id);
    return "abgelehnt";
  }
  if (r.purchase && !r.stale) {
    const p = r.purchase;
    const { error } = await db.from("purchases").upsert({ user_id: p.user, provider: p.provider, provider_ref: p.ref, product_id: p.product, status: p.status, started_at: iso(p.started_at), expires_at: iso(p.expires_at), grace_until: iso(p.grace_until), updated_at: iso(p.updated_at) }, { onConflict: "provider,provider_ref" });
    if (error) throw error;
    // 3) Lizenz des Kontos neu rechnen (gleiche Logik wie license/me)
    const { data: all } = await db.from("purchases").select("provider, provider_ref, product_id, status, expires_at, grace_until, updated_at").eq("user_id", p.user);
    const e = CPL.effective((all || []).map(x => ({ provider: x.provider, ref: x.provider_ref, product: x.product_id, status: x.status, expires_at: x.expires_at, grace_until: x.grace_until, updated_at: x.updated_at })));
    await db.from("user_entitlements").upsert({ user_id: p.user, status: e.status, product_id: e.product, until: iso(e.until), updated_at: new Date().toISOString() });
  }
  await db.from("payment_events").update({ processed_at: new Date().toISOString(), result: r.stale ? "veraltet" : "ok" }).eq("provider", ev.provider).eq("provider_event_id", ev.id);
  return "ok";
}

Deno.serve(async req => {
  if (req.method !== "POST") return new Response("nur POST", { status: 405 });
  const body = await req.text();
  const good = await CPS.verifySignature(body, req.headers.get("stripe-signature"), Deno.env.get("STRIPE_WEBHOOK_SECRET"));
  if (!good) return new Response("Signatur ungültig", { status: 400 }); // gefälschte Zahlungsbestätigung
  try {
    const evt = JSON.parse(body);
    const out = [];
    for (const ev of CPS.toEvents(evt)) out.push(await handle(ev));
    return new Response(JSON.stringify({ ok: true, ergebnis: out }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response("Fehler, bitte erneut senden", { status: 500 });
  }
});
