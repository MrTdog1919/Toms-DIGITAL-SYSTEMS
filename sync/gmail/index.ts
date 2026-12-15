// CentPilot Gmail – Supabase Edge Function (Postfach auswerten und aufräumen)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (dieselben wie bei gcal), MP_AUTH/MP_TOKEN (gibt es schon).
// Zusätzlich im Google-Client eintragen: Weiterleitungs-URI https://<projekt>.supabase.co/functions/v1/gmail
// Der Google-Refresh-Token liegt verschlüsselt in cp2_gmail (Schlüssel aus SUPABASE_SERVICE_ROLE_KEY abgeleitet), nie in der App.
// Für Überblick und Aufräumen werden nur Kopfzeilen gelesen (Absender, Abmelde-Link-Hinweis, gelesen/ungelesen), nie Betreff oder Text.
// Nur die Aktion „termine“ (auf ausdrücklichen Wunsch, Opt-in in der App) liefert Absendername, Betreff und einen kurzen Auszug von höchstens 15 Mails der letzten 14 Tage.
// Routen (POST nur mit Sync-Passwort, Header x-mp-auth oder x-mp-token):
//   GET  ?code=…&state=…        Rücksprung von Google
//   {op:"status"}               → {ok, configured, connected}
//   {op:"start"}                → {ok, url}
//   {op:"overview"}             → {ok, counts:{…}, absender:[{name,domain,count,unread,newsletter}], vorschlaege:[{id,gruppe,titel,anzahl,grund}]}
//   {op:"termine"}              → {ok, mails:[{von,betreff,auszug,datum}]}  nur auf Wunsch, für Terminvorschläge der KI
//   {op:"cleanup", gruppe}      → {ok, moved, ids}   Gruppe = feste Auswahl (logic.mjs), „aus dem Posteingang nehmen + Label“, nie löschen
//   {op:"undo", ids}            → {ok, back}         zurück in den Posteingang
//   {op:"disconnect"}           → Verbindung lösen (Token bei Google widerrufen + löschen)
import { API, authUrl, batchBody, checkState, groupQuery, KATEGORIEN, LABEL_NAME, makeState, MAX_PER_RUN, okId, SAMPLE, senderStats, seal, suggestions, terminMails, TERMIN_QUERY, TOKEN_URL, unseal } from "./logic.mjs";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const page = (title: string, text: string, status = 200) => new Response(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#151A22"><h1 style="font-size:22px">${title}</h1><p>${text}</p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
const env = (k: string) => Deno.env.get(k) || "";
const SB = () => env("SUPABASE_URL"), SR = () => env("SUPABASE_SERVICE_ROLE_KEY");
const redirectUri = () => `${SB()}/functions/v1/gmail`;

async function db(method: string, query = "", body?: unknown) {
  const r = await fetch(`${SB()}/rest/v1/cp2_gmail${query}`, { method, headers: { apikey: SR(), authorization: `Bearer ${SR()}`, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=representation" }, body: body ? JSON.stringify(body) : undefined });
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
  if (!rt) { const e: any = new Error("Das Postfach ist nicht verbunden."); e.code = 409; throw e; }
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: rt, grant_type: "refresh_token" }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (d.error === "invalid_grant") { await db("DELETE", "?id=eq.main"); const e: any = new Error("Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden."); e.code = 409; throw e; }
    throw new Error("Google-Anmeldung fehlgeschlagen (" + r.status + ")");
  }
  return d.access_token;
}
const g = async (at: string, path: string, init: RequestInit = {}) => {
  const r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${at}`, "content-type": "application/json", ...(init.headers || {}) } });
  if (!r.ok) throw new Error("Gmail antwortet nicht (" + r.status + ")");
  return r.status === 204 ? null : r.json();
};
const schaetze = async (at: string, q: string) => Number((await g(at, `/messages?maxResults=1&q=${encodeURIComponent(q)}`)).resultSizeEstimate) || 0;
async function labelId(at: string): Promise<string> {
  const l = await g(at, "/labels");
  const hit = (l.labels || []).find((x: any) => x.name === LABEL_NAME);
  if (hit) return hit.id;
  return (await g(at, "/labels", { method: "POST", body: JSON.stringify({ name: LABEL_NAME, labelListVisibility: "labelShow", messageListVisibility: "show" }) })).id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const configured = !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));

  if (req.method === "GET") { // Rücksprung von Google
    const u = new URL(req.url), code = u.searchParams.get("code"), state = u.searchParams.get("state") || "";
    if (u.searchParams.get("error")) return page("Nicht verbunden", "Die Anmeldung bei Google wurde abgebrochen. Du kannst dieses Fenster schließen.");
    if (!code || !configured) return page("Nicht möglich", "Dieser Link funktioniert nur direkt aus CentPilot heraus.", 400);
    if (!(await checkState(SR(), state))) return page("Abgelaufen", "Der Anmelde-Link ist abgelaufen oder ungültig. Bitte in CentPilot noch einmal auf „Verbinden“ tippen.", 400);
    const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri(), grant_type: "authorization_code" }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.refresh_token) return page("Nicht verbunden", "Google hat keine dauerhafte Freigabe geschickt. Bitte noch einmal verbinden.", 400);
    if (!String(d.scope || "").includes("gmail.modify")) return page("Nicht verbunden", "Die Postfach-Freigabe wurde nicht erteilt. Bitte noch einmal verbinden und alle Häkchen setzen.", 400);
    await db("POST", "", { id: "main", token_enc: await seal(SR(), d.refresh_token), scope: d.scope || null, connected_at: new Date().toISOString() });
    return page("Postfach verbunden ✓", "Du kannst dieses Fenster schließen und zu CentPilot zurückgehen.");
  }
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);

  const token = env("MP_TOKEN"), authCode = env("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let x = 0; for (let i = 0; i < b.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
  if (!((authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (token && safeEq(req.headers.get("x-mp-token"), token)))) return json({ ok: false, error: "Sync-Passwort stimmt nicht." }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }

  try {
    if (b.op === "status") return json({ ok: true, configured, connected: configured && !!(await getRefresh()) });
    if (!configured) return json({ ok: false, error: "Das Postfach ist noch nicht eingerichtet (Google-Zugang fehlt auf dem Server)." }, 503);
    if (b.op === "start") return json({ ok: true, url: authUrl(env("GOOGLE_CLIENT_ID"), redirectUri(), await makeState(SR())) });
    if (b.op === "disconnect") {
      const rt = await getRefresh();
      if (rt) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: rt }) }).catch(() => {});
      await db("DELETE", "?id=eq.main");
      return json({ ok: true });
    }
    if (b.op === "overview") {
      const at = await accessToken();
      const [inbox, list] = await Promise.all([g(at, "/labels/INBOX"), g(at, `/messages?maxResults=${SAMPLE}&q=${encodeURIComponent("in:inbox")}`)]);
      const alt: Record<string, number> = {};
      await Promise.all(Object.keys(KATEGORIEN).map(async k => { alt[k] = await schaetze(at, groupQueryFor(k)); }));
      const heads: any[] = [], ids: string[] = (list.messages || []).map((m: any) => m.id);
      for (let i = 0; i < ids.length; i += 15) {
        const part = await Promise.all(ids.slice(i, i + 15).map(id => g(at, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=List-Unsubscribe`).catch(() => null)));
        for (const m of part) if (m) { const h = (n: string) => (m.payload?.headers || []).find((x: any) => x.name?.toLowerCase() === n)?.value; heads.push({ from: h("from"), unsub: !!h("list-unsubscribe"), unread: (m.labelIds || []).includes("UNREAD") }); }
      }
      const stats = senderStats(heads);
      return json({ ok: true, counts: { posteingang: inbox.messagesTotal || 0, ungelesen: inbox.messagesUnread || 0, alt }, stichprobe: heads.length, absender: stats.slice(0, 8), vorschlaege: suggestions(alt, stats) });
    }
    if (b.op === "termine") {
      const at = await accessToken();
      const l = await g(at, `/messages?maxResults=15&q=${encodeURIComponent(TERMIN_QUERY)}`);
      const raw = await Promise.all((l.messages || []).slice(0, 15).map((m: any) => g(at, `/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`).catch(() => null)));
      const h = (m: any, n: string) => (m.payload?.headers || []).find((x: any) => x.name?.toLowerCase() === n)?.value;
      return json({ ok: true, mails: terminMails(raw.filter(Boolean).map((m: any) => ({ from: h(m, "from"), subject: h(m, "subject"), snippet: m.snippet, datum: m.internalDate ? new Date(Number(m.internalDate)).toISOString().slice(0, 10) : "" }))) });
    }
    if (b.op === "cleanup") {
      const { q } = groupQuery(b.gruppe);
      const at = await accessToken();
      const ids: string[] = []; let page: string | undefined;
      while (ids.length < MAX_PER_RUN) {
        const l = await g(at, `/messages?maxResults=${Math.min(500, MAX_PER_RUN - ids.length)}&q=${encodeURIComponent(q)}${page ? "&pageToken=" + page : ""}`);
        for (const m of l.messages || []) ids.push(m.id);
        page = l.nextPageToken; if (!page) break;
      }
      if (!ids.length) return json({ ok: true, moved: 0, ids: [] });
      await g(at, "/messages/batchModify", { method: "POST", body: JSON.stringify(batchBody(ids, await labelId(at), false)) });
      return json({ ok: true, moved: ids.length, ids, mehr: !!page });
    }
    if (b.op === "undo") {
      const ids = Array.isArray(b.ids) ? b.ids : [];
      if (!ids.every(okId)) throw new Error("Mail-Liste ungültig");
      const at = await accessToken();
      await g(at, "/messages/batchModify", { method: "POST", body: JSON.stringify(batchBody(ids, await labelId(at), true)) });
      return json({ ok: true, back: ids.length });
    }
    return json({ ok: false, error: "Unbekannte Aktion" }, 400);
  } catch (e: any) {
    return json({ ok: false, error: e.message || "Fehler" }, e.code === 409 ? 409 : /ungültig|Format|fehlt|Unbekannte|Alter/.test(e.message) ? 400 : 502);
  }
});
function groupQueryFor(k: string) { return groupQuery({ art: "kategorie", kategorie: k, tage: 30 }).q; }
