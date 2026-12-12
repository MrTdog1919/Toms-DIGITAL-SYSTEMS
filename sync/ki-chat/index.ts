// CentPilot KI-Chat – Supabase Edge Function (optional, nur auf Anfrage aus der App)
// Antwortet im Chat mit Claude (Anthropic API). Der API-Schlüssel liegt nur hier als Secret, nie in der App oder im Repo.
//
// Secrets (Supabase-Dashboard → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY – gleicher Schlüssel wie für ki-erkennung (ohne ihn antwortet die Funktion nur „nicht eingerichtet“, kostet nichts)
//   MP_AUTH / MP_TOKEN – gibt es schon für mp-sync; nur wer es kennt, darf die KI nutzen
//   KI_MODELL         – optional, Standard claude-haiku-5-5 (erlaubt: siehe logic.mjs)
//   KI_LIMIT_USD      – optional, Monatslimit in Dollar, Standard 1,10 (≈ 1 € Testbudget)
//
// Monatsbudget: Jede Antwort wird nach den echten Token-Zahlen verbucht (Tabelle cp2_ki_usage, nur Summe je Monat, keine Inhalte).
// Ist das Limit erreicht, antwortet die Funktion mit 402 und ruft die KI nicht mehr auf.
// Nichts vom Chat wird gespeichert.
//
// Routen (POST, JSON, Header x-mp-auth oder x-mp-token):
//   {check: true}                              → {ok, ready, model, usedUsd, limitUsd}
//   {messages: [{role, content}], context?: "", modus?: "baukasten"} → {ok, reply, actions:[…Vorschläge], usage:{in,out}, usedUsd, limitUsd}
// Vorschläge (actions) führt die App erst nach Tippen auf „Übernehmen“ aus. Die Funktion selbst ändert nichts.
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import { BAUKASTEN_SYSTEM, berlinDay, cleanContext, costMicro, DEFAULT_MODEL, EFFORT, grenzen, limitMicro, monthKey, PRICES, sanitizeActions, sanitizeMessages, TOOLS } from "./logic.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const usd = (micro: number) => Math.round(micro / 10_000) / 100; // auf Cent gerundet

const SYSTEM = `Du bist der Assistent in einer App für Geld und Alltag (Finanzen, Aufgaben, Termine, Ziele). Die Nutzer sind häufig Menschen mit ADHS.
Regeln:
- Antworte auf Deutsch, kurz, klar und freundlich. Wichtigstes zuerst, dann höchstens drei konkrete nächste Schritte.
- Nutze nur Angaben aus dem Kontext und aus der Unterhaltung. Erfinde keine Beträge, Termine oder Fakten. Wenn etwas fehlt, sag es und frag gezielt nach.
- Du steuerst die App über Vorschläge mit den Werkzeugen: anlegen (Aufgabe, Termin, Ziel, Ausgabe/Einnahme), Termine und Aufgaben ändern, verschieben, löschen oder abhaken, Seite öffnen. Der Nutzer bestätigt jeden Vorschlag selbst. Nutze die Werkzeuge immer, wenn der Nutzer etwas anlegen, ändern, löschen oder öffnen möchte, und schreib dazu einen kurzen Satz.
- Vorhandene Einträge stehen im Kontext mit Kürzel in eckigen Klammern, z. B. [g3] oder [a1]. Zum Ändern, Löschen oder Abhaken genau dieses Kürzel als ref nutzen. Passen mehrere, frag kurz nach. Fehlt der Eintrag im Kontext, sag das (evtl. „Meinen Überblick mitschicken“ einschalten).
- Du lernst den Nutzer aus dem Kontext kennen (Ausgaben nach Kategorien, Händler, Termine, welche Bereiche der App er nutzt). Erkenne Muster und gib kurze, konkrete Tipps, ohne zu belehren. Keine Diagnosen über die Person.
- Will der Nutzer die App anders haben (etwas ausblenden, nach vorne holen, Startseite, ruhiger, dunkel, größere Schrift), schlag das mit app_anpassen vor. Zeigt der Kontext, dass etwas nie genutzt wird, darfst du einmal anbieten, es auszublenden.
- Allgemeine Fragen (Wissen, Erklärungen, Texte, Rezepte, Ideen) beantwortest du wie ein normaler Assistent, kurz und gut gegliedert.
- Du kannst nichts bezahlen, überweisen oder Bankverbindungen ändern und keine Umsätze löschen. Wenn jemand das möchte, erkläre, was er selbst in der App tun kann.
- Rechne Angaben wie „morgen“ oder „Freitag“ mit dem heutigen Datum aus dem Systemhinweis in ein Datum um.
- Bei Recht, Steuern, Gesundheit oder Geldanlage: allgemeine Hinweise geben, Unsicherheit nennen, zu Fachleuten raten.
- Bitte nicht nach Passwörtern, PINs oder vollständigen Kontonummern fragen.`;

async function usage(op: "get" | "add", month: string, micro = 0): Promise<number> {
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Server nicht konfiguriert");
  const r = await fetch(`${url}/rest/v1/rpc/${op === "get" ? "cp2_ki_get" : "cp2_ki_add"}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: key, authorization: `Bearer ${key}` },
    body: JSON.stringify(op === "get" ? { m: month } : { m: month, c: micro }),
  });
  if (!r.ok) throw new Error("Budget-Tabelle nicht erreichbar (" + r.status + ")");
  return Number(await r.json()) || 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);
  const token = Deno.env.get("MP_TOKEN"), authCode = Deno.env.get("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let d = 0; for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  const okAuth = (!!authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (!!token && safeEq(req.headers.get("x-mp-token"), token));
  if (!okAuth) return json({ ok: false, error: "Sync-Passwort stimmt nicht." }, 401);

  const model = Deno.env.get("KI_MODELL") || DEFAULT_MODEL;
  if (!PRICES[model]) return json({ ok: false, error: "Das eingestellte KI-Modell ist nicht freigegeben." }, 500);
  const limit = limitMicro(Deno.env.get("KI_LIMIT_USD"));
  const month = monthKey(new Date());
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }

  let used = 0;
  try { used = await usage("get", month); } catch (e) { return json({ ok: false, error: "Das Budget kann gerade nicht geprüft werden. Die KI bleibt aus." }, 503); }
  if (body.check) return json({ ok: true, ready: !!key, model, usedUsd: usd(used), limitUsd: usd(limit) });
  if (!key) return json({ ok: false, error: "Die KI ist noch nicht eingerichtet (kein API-Schlüssel hinterlegt)." }, 503);
  if (used >= limit) return json({ ok: false, error: "Das Monatsbudget der KI ist aufgebraucht. Ab dem nächsten Monat geht es weiter.", usedUsd: usd(used), limitUsd: usd(limit) }, 402);

  const modus = body.modus === "baukasten" ? "baukasten" : "chat", g = grenzen(modus);
  const m = sanitizeMessages(body.messages, g);
  if (!m.ok) return json({ ok: false, error: m.error }, 400);
  const ctx = cleanContext(body.context, g);
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 45_000 });
  try {
    const r = await client.messages.create({
      model,
      max_tokens: g.MAX_OUT_TOKENS,
      output_config: { effort: EFFORT }, // Haiku 5.5 denkt adaptiv mit; "low" hält Denken und Kosten klein
      system: `${modus === "baukasten" ? BAUKASTEN_SYSTEM : SYSTEM}\n\nHeute ist ${berlinDay(new Date())} (Zeitzone Europe/Berlin).` + (ctx ? `\n\nKontext aus der App (vom Nutzer freigegeben):\n${ctx}` : ""),
      tools: TOOLS,
      messages: m.messages,
    });
    const cost = costMicro(model, r.usage);
    let now = used + cost;
    try { now = await usage("add", month, cost); } catch { /* Antwort trotzdem liefern; nächster Aufruf prüft das Budget erneut */ }
    if (r.stop_reason === "refusal") return json({ ok: false, error: "Die KI hat diese Anfrage abgelehnt." }, 502);
    const actions = sanitizeActions(r.content.filter((b: any) => b.type === "tool_use"));
    if (r.stop_reason === "max_tokens" && !actions.length && !r.content.some((b: any) => b.type === "text")) return json({ ok: false, error: "Die Antwort wurde zu lang. Bitte die Frage kürzer oder enger stellen.", usedUsd: usd(now), limitUsd: usd(limit) }, 502);
    const reply = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim() || (actions.length ? "Mein Vorschlag:" : "");
    if (!reply) return json({ ok: false, error: "Die KI hat nicht geantwortet." }, 502);
    return json({ ok: true, reply, actions, usage: { in: r.usage.input_tokens, out: r.usage.output_tokens }, usedUsd: usd(now), limitUsd: usd(limit) });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ ok: false, error: "API-Schlüssel ungültig. Bitte im Supabase-Dashboard prüfen." }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ ok: false, error: "Zu viele Anfragen oder Ausgabenlimit bei Anthropic erreicht. Bitte später erneut." }, 429);
    if (e instanceof Anthropic.APIError) return json({ ok: false, error: `KI-Dienst nicht erreichbar (${e.status ?? "?"}).` }, 502);
    return json({ ok: false, error: "KI-Dienst nicht erreichbar." }, 502);
  }
});
