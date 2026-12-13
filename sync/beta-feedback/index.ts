// CentPilot Beta-Feedback – Supabase Edge Function (öffentlich, nur zum Einwerfen)
// Die Beta-App schickt hier Feedback hin (Text, Art, Seite, Version, Gerätetyp, freiwillig Vorname). Keine Konto- oder Finanzdaten.
// Speichert in cp2_feedback. Lesen kann nur der Server (service_role), also Tom über das Supabase-Dashboard oder Claude.
// Schutz: Länge begrenzt, je Absender (IP-Hash) 10 pro Stunde, insgesamt 120 pro Stunde. Keine Auth nötig (verify_jwt aus).
// Route: POST {art, text, name?, seite?, version?, geraet?} → {ok:true}
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { erlaubt, pruefe } from "./logic.mjs";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const sha = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cp-fb:" + t)))).map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST." }, 405);
  let f;
  try { f = pruefe(await req.json()); } catch (e) { return json({ ok: false, error: (e as Error).message }, 400); }
  const ip = await sha((req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unbekannt");
  const seit = new Date(Date.now() - 3600_000).toISOString();
  const [a, b] = await Promise.all([
    db.from("cp2_feedback").select("id", { count: "exact", head: true }).gte("created_at", seit).eq("ip_hash", ip),
    db.from("cp2_feedback").select("id", { count: "exact", head: true }).gte("created_at", seit),
  ]);
  if (a.error || b.error) return json({ ok: false, error: "Gerade nicht erreichbar." }, 500);
  if (!erlaubt(a.count || 0, b.count || 0)) return json({ ok: false, error: "Zu viele Nachrichten, bitte später nochmal." }, 429);
  const { error } = await db.from("cp2_feedback").insert({ ...f, ip_hash: ip });
  if (error) return json({ ok: false, error: "Speichern hat nicht geklappt." }, 500);
  return json({ ok: true });
});
