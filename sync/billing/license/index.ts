// CentPilot Produkt-Server: Funktion „license“ (Supabase Edge Function, Deno).
// Routen:  me (Lizenz abrufen + signierter Token), delete (Konto löschen), checkout (Stripe Checkout starten, nur wenn MONETIZATION_ENABLED=true)
// Status: Entwurf. Nicht bereitgestellt, nicht gegen echtes Supabase/Stripe getestet (Konten fehlen).
// NUR im neuen Projekt „centpilot-prod“ bereitstellen, nicht in „moneypilot-sync“.
// Secrets (nie ins Repo):
//   LICENSE_PRIVATE_JWK   – privater ES256-Schlüssel (JWK als JSON) zum Signieren der Lizenz-Token
//   STRIPE_SECRET_KEY     – zuerst NUR Testmodus (sk_test_…)
//   APP_URL               – Rückkehr-Adresse nach dem Checkout
//   MONETIZATION_ENABLED  – "true" schaltet checkout frei, sonst aus
import { createClient } from "jsr:@supabase/supabase-js@2";
import "../_shared/license.js";
// deno-lint-ignore no-explicit-any
const CPL = (globalThis as any).CPL;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "access-control-allow-origin": Deno.env.get("APP_ORIGIN") || "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", ...CORS } });

async function userOf(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
  if (!jwt) return null;
  const { data, error } = await db.auth.getUser(jwt);
  return error ? null : data.user;
}

// Lizenz aus den Käufen ausrechnen, Cache-Tabelle aktualisieren (neues Konto → FREE), Token signieren.
export async function licenseFor(userId: string) {
  const { data: rows, error } = await db.from("purchases").select("provider, provider_ref, product_id, status, expires_at, grace_until, updated_at").eq("user_id", userId);
  if (error) throw error;
  const purchases = (rows || []).map(r => ({ provider: r.provider, ref: r.provider_ref, product: r.product_id, status: r.status, expires_at: r.expires_at, grace_until: r.grace_until, updated_at: r.updated_at }));
  const e = CPL.effective(purchases);
  await db.from("user_entitlements").upsert({ user_id: userId, status: e.status, product_id: e.product, until: e.until ? new Date(e.until).toISOString() : null, updated_at: new Date().toISOString() });
  const jwk = JSON.parse(Deno.env.get("LICENSE_PRIVATE_JWK") || "null");
  const token = jwk ? await CPL.signToken({ sub: userId, status: e.status, product: e.product, until: e.until }, jwk) : null;
  return { status: e.status, product: e.product, until: e.until, plus: e.plus, token };
}

async function stripe(path: string, form: Record<string, string>) {
  const key = Deno.env.get("STRIPE_SECRET_KEY") || "";
  if (!key.startsWith("sk_test_") && Deno.env.get("STRIPE_LIVE_OK") !== "1") throw new Error("Nur Stripe-Testmodus erlaubt");
  const r = await fetch("https://api.stripe.com/v1/" + path, { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });
  const b = await r.json();
  if (!r.ok) throw new Error(b.error?.message || "Stripe-Fehler");
  return b;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const route = new URL(req.url).pathname.split("/").pop();
  try {
    const user = await userOf(req);
    if (!user) return json({ ok: false, error: "Bitte anmelden" }, 401);
    if (route === "me" || route === "restore") return json({ ok: true, ...(await licenseFor(user.id)) });
    if (route === "checkout") {
      if (Deno.env.get("MONETIZATION_ENABLED") !== "true") return json({ ok: false, error: "Kaufen ist noch nicht freigeschaltet" }, 403);
      const { product } = await req.json();
      const { data: p } = await db.from("product_catalog").select("id, kind, stripe_price_id, active").eq("id", product).single();
      if (!p || !p.active || p.kind === "free" || !p.stripe_price_id) return json({ ok: false, error: "Produkt nicht verfügbar" }, 400);
      const cur = await licenseFor(user.id);
      if (cur.status === "LIFETIME") return json({ ok: false, error: "Du hast bereits Lifetime" }, 409);
      const app = Deno.env.get("APP_URL")!;
      const meta = { "metadata[user_id]": user.id, "metadata[product]": p.id };
      const form: Record<string, string> = {
        mode: p.kind === "subscription" ? "subscription" : "payment",
        "line_items[0][price]": p.stripe_price_id, "line_items[0][quantity]": "1",
        client_reference_id: user.id, success_url: app + "#mehr/tarif?kauf=ok", cancel_url: app + "#mehr/tarif",
        ...(user.email ? { customer_email: user.email } : {}), ...meta,
        ...(p.kind === "subscription"
          ? { "subscription_data[metadata][user_id]": user.id, "subscription_data[metadata][product]": p.id }
          : { "payment_intent_data[metadata][user_id]": user.id, "payment_intent_data[metadata][product]": p.id }),
      };
      const s = await stripe("checkout/sessions", form);
      return json({ ok: true, url: s.url });
    }
    if (route === "delete") {
      // Konto löschen (DSGVO). Läuft ein Abo, wird nicht gelöscht, damit nicht weiter abgebucht wird.
      const { bestaetigung } = await req.json().catch(() => ({}));
      if (bestaetigung !== "LÖSCHEN") return json({ ok: false, error: "Bestätigung fehlt" }, 400);
      const cur = await licenseFor(user.id);
      if (cur.status === "PLUS_MONTHLY" || cur.status === "PLUS_YEARLY" || cur.status === "PAYMENT_PENDING") {
        return json({ ok: false, error: "Bitte zuerst das Abo kündigen. Danach kannst du das Konto löschen." }, 409);
      }
      // Zahlungsprotokoll behalten (Aufbewahrungspflicht), aber von der Person lösen. Käufe + Lizenz-Cache fallen per cascade weg.
      await db.from("payment_events").update({ user_id: null }).eq("user_id", user.id);
      const { error } = await db.auth.admin.deleteUser(user.id);
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ ok: false, error: "Unbekannt" }, 404);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: "Serverfehler" }, 500);
  }
});
