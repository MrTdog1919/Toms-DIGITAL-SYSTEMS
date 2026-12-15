// CentPilot Produkt-Server: Funktion „feedback“ (Supabase Edge Function, Deno). Anonyme, freiwillige Rückmeldungen.
// Status: Entwurf. Nicht bereitgestellt. NUR im Projekt „centpilot-prod“ bereitstellen (nicht in „moneypilot-sync“).
// Bereitstellen ohne JWT-Pflicht (Rückmeldung geht auch ohne Konto): supabase functions deploy feedback --no-verify-jwt
// Es wird KEINE IP, KEIN Konto, KEIN User-Agent gespeichert. Pro Tag höchstens DAY_LIMIT Einträge insgesamt (Schutz vor Flut).
import { createClient } from "jsr:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "access-control-allow-origin": Deno.env.get("APP_ORIGIN") || "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", ...CORS } });
const ARTEN = ["idee", "fehler", "frage", "lob", "preis"];
const STAND = ["dev", "live", "beta"];
const DAY_LIMIT = Number(Deno.env.get("FEEDBACK_DAY_LIMIT") || "200");

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false }, 405);
  try {
    const b = await req.json();
    const art = String(b.art || ""), text = String(b.text || "").trim().slice(0, 1000);
    if (!ARTEN.includes(art) || text.length < 5) return json({ ok: false, error: "Ungültig" }, 400);
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await db.from("feedback").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count || 0) >= DAY_LIMIT) return json({ ok: false, error: "Tageslimit" }, 429);
    const { error } = await db.from("feedback").insert({ art, text, version: String(b.version || "").slice(0, 40), stand: STAND.includes(b.stand) ? b.stand : "dev" });
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: "Serverfehler" }, 500);
  }
});
