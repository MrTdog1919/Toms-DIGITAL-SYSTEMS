// CentPilot Google Kalender – Supabase Edge Function (lesen + schreiben im Hauptkalender)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (aus der Google Cloud, trägt Tom selbst ein), MP_AUTH/MP_TOKEN (gibt es schon).
// Der Google-Refresh-Token liegt verschlüsselt in cp2_gcal (Schlüssel aus SUPABASE_SERVICE_ROLE_KEY abgeleitet), nie in der App.
// Routen:
//   GET  ?code=…&state=…     Rücksprung von Google (Anmeldung). state ist signiert und 10 Minuten gültig.
//   POST {op:"status"}        → {ok, configured, connected}
//   POST {op:"start"}         → {ok, url}  (Google-Anmeldeseite)
//   POST {op:"events", from, to} → {ok, events:[{id,title,date,start,end,allDay}]}
//   POST {op:"create", title, date, start?, end?} → {ok, event}
//   POST {op:"update", id, title, date, start?, end?} → {ok, event}   (nur nach „Übernehmen“ in der App)
//   POST {op:"delete", id}    → {ok}  (nur nach „Löschen“ in der App)
//   POST {op:"disconnect"}    → Verbindung lösen (Token bei Google widerrufen + löschen)
// POST nur mit Sync-Passwort (Header x-mp-auth oder x-mp-token), wie mp-sync.
import { API, authUrl, checkState, eventId, makeState, newEventBody, range, seal, slimEvent, TOKEN_URL, unseal } from "./logic.mjs";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const page = (title: string, text: string, status = 200) => new Response(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#151A22"><h1 style="font-size:22px">${title}</h1><p>${text}</p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
const env = (k: string) => Deno.env.get(k) || "";
const SB = () => env("SUPABASE_URL"), SR = () => env("SUPABASE_SERVICE_ROLE_KEY");
const redirectUri = () => `${SB()}/functions/v1/gcal`;

async function db(method: string, query = "", body?: unknown) {
  const r = await fetch(`${SB()}/rest/v1/cp2_gcal${query}`, { method, headers: { apikey: SR(), authorization: `Bearer ${SR()}`, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=representation" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error("Datenbank nicht erreichbar (" + r.status + ")");
  return r.status === 204 ? null : r.json();
}
async function getRefresh(): Promise<string | null> {
  const rows = await db("GET", "?id=eq.main&select=token_enc");
  if (!rows || !rows.length) return null;
  try { return await unseal(SR(), rows[0].token_enc); } catch { return null; }
}
async function accessToken(): Promise<string> {
  const rt = await getRefresh();
  if (!rt) { const e: any = new Error("Google Kalender ist nicht verbunden."); e.code = 409; throw e; }
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: rt, grant_type: "refresh_token" }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (d.error === "invalid_grant") { await db("DELETE", "?id=eq.main"); const e: any = new Error("Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden."); e.code = 409; throw e; }
    throw new Error("Google-Anmeldung fehlgeschlagen (" + r.status + ")");
  }
  return d.access_token;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const configured = !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));

  // Rücksprung von Google
  if (req.method === "GET") {
    const u = new URL(req.url), code = u.searchParams.get("code"), state = u.searchParams.get("state") || "";
    if (u.searchParams.get("error")) return page("Nicht verbunden", "Die Anmeldung bei Google wurde abgebrochen. Du kannst dieses Fenster schließen.");
    if (!code || !configured) return page("Nicht möglich", "Dieser Link funktioniert nur direkt aus CentPilot heraus.", 400);
    if (!(await checkState(SR(), state))) return page("Abgelaufen", "Der Anmelde-Link ist abgelaufen oder ungültig. Bitte in CentPilot noch einmal auf „Verbinden“ tippen.", 400);
    const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri(), grant_type: "authorization_code" }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.refresh_token) return page("Nicht verbunden", "Google hat keine dauerhafte Freigabe geschickt. Bitte noch einmal verbinden.", 400);
    await db("POST", "", { id: "main", token_enc: await seal(SR(), d.refresh_token), scope: d.scope || null, connected_at: new Date().toISOString() });
    return page("Google Kalender verbunden ✓", "Du kannst dieses Fenster schließen und zu CentPilot zurückgehen.");
  }
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);

  const token = env("MP_TOKEN"), authCode = env("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let x = 0; for (let i = 0; i < b.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
  if (!((authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (token && safeEq(req.headers.get("x-mp-token"), token)))) return json({ ok: false, error: "Sync-Passwort stimmt nicht." }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }

  try {
    if (b.op === "status") return json({ ok: true, configured, connected: configured && !!(await getRefresh()) });
    if (!configured) return json({ ok: false, error: "Google Kalender ist noch nicht eingerichtet (Client-ID fehlt auf dem Server)." }, 503);
    if (b.op === "start") return json({ ok: true, url: authUrl(env("GOOGLE_CLIENT_ID"), redirectUri(), await makeState(SR())) });
    if (b.op === "disconnect") {
      const rt = await getRefresh();
      if (rt) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: rt }) }).catch(() => {});
      await db("DELETE", "?id=eq.main");
      return json({ ok: true });
    }
    if (b.op === "events") {
      const { timeMin, timeMax } = range(b.from, b.to);
      const at = await accessToken();
      const q = new URLSearchParams({ timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      const r = await fetch(`${API}?${q}`, { headers: { authorization: `Bearer ${at}` } });
      if (!r.ok) return json({ ok: false, error: "Google Kalender antwortet nicht (" + r.status + ")" }, 502);
      const d = await r.json();
      const events = (d.items || []).map(slimEvent).filter((e: any) => e && e.date >= b.from && e.date <= b.to);
      return json({ ok: true, events });
    }
    if (b.op === "create") {
      const body = newEventBody(b);
      const at = await accessToken();
      const r = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) return json({ ok: false, error: "Termin konnte nicht angelegt werden (" + r.status + ")" }, 502);
      return json({ ok: true, event: slimEvent(await r.json()) });
    }
    if (b.op === "update") { // Termin ändern (Titel, Datum, Uhrzeit). Die App schickt den vollständigen neuen Stand.
      const id = eventId(b.id), body: any = newEventBody(b);
      for (const k of ["start", "end"]) body[k] = body[k].dateTime ? { date: null, ...body[k] } : { dateTime: null, timeZone: null, ...body[k] }; // ganztägig ↔ mit Uhrzeit sauber wechseln
      const at = await accessToken();
      const r = await fetch(`${API}/${encodeURIComponent(id)}`, { method: "PATCH", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 404 || r.status === 410) return json({ ok: false, error: "Diesen Termin gibt es im Google Kalender nicht mehr." }, 410);
      if (!r.ok) return json({ ok: false, error: "Termin konnte nicht geändert werden (" + r.status + ")" }, 502);
      return json({ ok: true, event: slimEvent(await r.json()) });
    }
    if (b.op === "delete") { // nur nach „Löschen“ in der App
      const id = eventId(b.id);
      const at = await accessToken();
      const r = await fetch(`${API}/${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${at}` } });
      if (r.status === 404 || r.status === 410) return json({ ok: true, gone: true });
      if (!r.ok) return json({ ok: false, error: "Termin konnte nicht gelöscht werden (" + r.status + ")" }, 502);
      return json({ ok: true });
    }
    return json({ ok: false, error: "Unbekannte Aktion" }, 400);
  } catch (e: any) {
    return json({ ok: false, error: e.message || "Fehler" }, e.code === 409 ? 409 : /Format|fehlt|Zeitraum|Höchstens|Termin-ID/.test(e.message) ? 400 : 502);
  }
});
