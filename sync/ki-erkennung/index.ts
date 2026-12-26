// CentPilot KI-Erkennung – Supabase Edge Function (optional, nur auf Knopfdruck in der App)
// Ordnet unklare wiederkehrende Abbuchungen ein: Abo, Fixkosten oder keins – mit Claude (Anthropic API).
//
// Secrets (im Supabase-Dashboard unter Edge Functions → Secrets, nie im Code):
//   ANTHROPIC_API_KEY – API-Schlüssel aus console.anthropic.com (ohne ihn antwortet die Funktion nur „nicht eingerichtet“, kostet nichts)
//   MP_TOKEN          – dein Sync-Passwort (gibt es schon für mp-sync); nur wer es kennt, darf die KI nutzen
//   KI_MODELL         – optional, Standard: claude-haiku-5-5
//
// Datensparsam: Die App schickt nur Empfänger, gekürzten Verwendungszweck (lange Zahlen maskiert), Beträge und Daten.
// Hier wird nochmal maskiert und begrenzt (max. 60 Gruppen, je 12 Buchungen). Nichts wird gespeichert.
//
// Routen (POST, JSON, Header x-mp-token):
//   {check: true}                      → {ok, ready}  (ist ein Schlüssel hinterlegt?)
//   {groups: [...], categories: [...]} → {ok, results: [{id, recurring, type, name, cat, interval, confidence, reason}], usage}
//   {art: "kategorie", groups, categories} → {ok, results: [{id, cat, confidence}], usage}
//     Nur die Kategorie, für „Vorschläge holen“ (App ab v0.45.0). confidence sagt hier, wie gut die Kategorie passt.
//     Vorher lief das über die Vertragsfrage oben, dort meint confidence vor allem den Vertrag und sagt über die Kategorie wenig aus.
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.14.0/helpers/zod";
import { z } from "npm:zod@4.1.12";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_GROUPS = 60, MAX_TX = 12;
const mask = (s: unknown) => String(s ?? "").replace(/[A-Z]{2}\d{2}[ \d]{10,}/gi, "#").replace(/\d[\d ./-]{3,}\d/g, "#").slice(0, 80);
const isoDate = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? String(s) : "";

const Result = z.object({
  results: z.array(z.object({
    id: z.string(),
    recurring: z.boolean(),
    type: z.enum(["Abo", "Fixkosten", "Keins"]),
    name: z.string(),
    cat: z.string(),
    interval: z.number().int(),
    confidence: z.number().int(),
    reason: z.string(),
  })),
});

const KatResult = z.object({ results: z.array(z.object({ id: z.string(), cat: z.string(), confidence: z.number().int() })) });

const SYSTEM_KAT = `Du ordnest in einer deutschen Haushaltsbuch-App Empfänger von Zahlungen einer Kategorie zu. Du bekommst je Empfänger den Namen, wie ihn die Bank schreibt, und einen gerundeten Betrag.
- Namen von Banken sind oft abgekürzt, abgeschnitten oder haben Ort, Filialnummer oder Zahlungsdienst dabei. Entscheide nach dem Laden oder Anbieter dahinter.
- cat: genau eine Kategorie aus der mitgeschickten Liste, im gleichen Wortlaut.
- confidence: 0 bis 100, wie gut diese Kategorie zum Empfänger passt. Es zählt nur die Kategorie, nicht ob die Zahlung regelmäßig ist. Kennst du den Anbieter oder nennt der Name die Branche, ist das 80 oder mehr. Rätst du nur, ist es unter 60.
- Der Betrag ist nur ein schwacher Hinweis. Er macht aus einer Vermutung keine sichere Antwort.
- Sieht der Name nach einer Privatperson aus oder sagt er nichts aus: cat "" und confidence 0.
Gib für jeden Empfänger genau ein Ergebnis mit derselben id zurück.`;

const SYSTEM = `Du hilfst in einer Haushaltsbuch-App für Menschen mit ADHS. Du bekommst Gruppen von Abbuchungen eines Kontos (gleicher Empfänger).
Entscheide je Gruppe:
- recurring: true nur, wenn es eine regelmäßige, vertraglich wiederkehrende Zahlung ist (Abo, Vertrag, Beitrag, Miete, Rate). Normale Einkäufe, Tanken, Restaurant, Online-Shopping sind false, auch wenn sie öfter vorkommen.
- type: "Abo" (kündbare Dienste: Streaming, Software, Apps, Mitgliedschaften, Zeitschriften), "Fixkosten" (Miete, Energie, Telefon/Internet, Versicherung, Beiträge, Kredite) oder "Keins".
- name: kurzer, verständlicher deutscher Name (z. B. "Spotify", "Haftpflicht", "Strom"), höchstens 30 Zeichen.
- cat: genau eine Kategorie aus der mitgeschickten Liste.
- interval: Monate zwischen den Zahlungen: 1, 3, 6 oder 12 (bei "Keins": 0).
- confidence: 0 bis 100, wie sicher du bist.
- reason: ein kurzer deutscher Satz, warum.
Gib für jede Gruppe genau ein Ergebnis mit derselben id zurück. Erfinde nichts; wenn unklar, setze recurring false und confidence niedrig.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);
  // Stufe 2b: neuer Anmelde-Code (x-mp-auth = MP_AUTH) oder, solange MP_TOKEN gesetzt ist, das alte Verfahren (x-mp-token)
  const token = Deno.env.get("MP_TOKEN");
  const authCode = Deno.env.get("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let d = 0; for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  const okAuth = (!!authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (!!token && safeEq(req.headers.get("x-mp-token"), token));
  if (!okAuth) return json({ ok: false, error: "Sync-Passwort stimmt nicht.", auth: authCode ? "v2" : "v1" }, 401);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }
  if (body.check) return json({ ok: true, ready: !!key });
  if (!key) return json({ ok: false, error: "Die KI ist noch nicht eingerichtet (kein API-Schlüssel hinterlegt)." }, 503);

  const cats = (Array.isArray(body.categories) ? body.categories : []).map((c: unknown) => String(c).slice(0, 40)).slice(0, 60);
  const groups = (Array.isArray(body.groups) ? body.groups : []).slice(0, MAX_GROUPS).map((g: any) => {
    const n = Math.min(MAX_TX, Array.isArray(g.amounts) ? g.amounts.length : 0);
    return {
      id: String(g.id ?? "").slice(0, 60),
      payee: mask(g.payee),
      purpose: mask(g.purpose),
      bookings: Array.from({ length: n }, (_, i) => `${isoDate(g.dates?.[g.dates.length - n + i])} ${Number(g.amounts[g.amounts.length - n + i]).toFixed(2)} EUR`),
    };
  }).filter((g: any) => g.id && g.bookings.length);
  if (!groups.length) return json({ ok: true, results: [] });

  const nurKategorie = body.art === "kategorie";
  const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 60_000 });
  try {
    const r = await client.messages.parse({
      model: Deno.env.get("KI_MODELL") || "claude-haiku-5-5",
      max_tokens: 8000,
      system: nurKategorie ? SYSTEM_KAT : SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(nurKategorie ? KatResult : Result) },
      messages: [{ role: "user", content: nurKategorie
        ? `Kategorien: ${JSON.stringify(cats)}\nEmpfänger:\n${JSON.stringify(groups.map((g: any) => ({ id: g.id, name: g.payee, betrag: g.bookings[0].trim() })))}`
        : `Kategorien: ${JSON.stringify(cats)}\nGruppen:\n${JSON.stringify(groups)}` }],
    });
    if (r.stop_reason === "refusal") return json({ ok: false, error: "Die KI hat diese Anfrage abgelehnt." }, 502);
    if (r.stop_reason === "max_tokens") return json({ ok: false, error: "Zu viele Gruppen auf einmal. Bitte später erneut versuchen." }, 502);
    const out = r.parsed_output;
    if (!out) return json({ ok: false, error: "Antwort der KI war unvollständig." }, 502);
    const ids = new Set(groups.map((g: any) => g.id));
    return json({ ok: true, results: (out.results as { id: string }[]).filter(x => ids.has(x.id)), usage: { in: r.usage.input_tokens, out: r.usage.output_tokens } });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ ok: false, error: "API-Schlüssel ungültig. Bitte im Supabase-Dashboard prüfen." }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ ok: false, error: "Zu viele Anfragen oder Ausgabenlimit erreicht. Bitte später erneut." }, 429);
    if (e instanceof Anthropic.APIError) return json({ ok: false, error: `KI-Dienst nicht erreichbar (${e.status ?? "?"}).` }, 502);
    return json({ ok: false, error: "KI-Dienst nicht erreichbar." }, 502);
  }
});
