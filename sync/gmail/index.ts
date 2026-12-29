// CentPilot Gmail – Supabase Edge Function (Postfach auswerten und aufräumen)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (dieselben wie bei gcal), MP_AUTH/MP_TOKEN (gibt es schon).
// Die Anmeldung bei Google läuft komplett über die Funktion gcal (eine Weiterleitungsadresse für Kalender und Postfach).
// Der Google-Refresh-Token liegt verschlüsselt in cp2_gmail (Schlüssel aus SUPABASE_SERVICE_ROLE_KEY abgeleitet), nie in der App.
// Für Überblick und Aufräumen werden nur Kopfzeilen gelesen (Absender, Abmelde-Link-Hinweis, gelesen/ungelesen), nie Betreff oder Text.
// Nur die Aktion „termine“ (auf ausdrücklichen Wunsch, Opt-in in der App) liefert Absendername, Betreff und einen kurzen Auszug von höchstens 15 Mails der letzten 14 Tage.
// Routen (POST nur mit Sync-Passwort, Header x-mp-auth oder x-mp-token):
//   {op:"status"}               → {ok, configured, connected, abgelaufen, bis}
//   {op:"start"}                → {ok, url}  (kommt von der Funktion gcal)
//   {op:"overview"}             → {ok, counts:{…}, absender:[{name,domain,count,unread,newsletter}], vorschlaege:[{id,gruppe,titel,anzahl,grund}]}
//   {op:"termine"}              → {ok, mails:[{von,betreff,auszug,datum}]}  nur auf Wunsch, für Terminvorschläge der KI
//   {op:"cleanup", gruppe}      → {ok, moved, ids}   Gruppe = feste Auswahl (logic.mjs), „aus dem Posteingang nehmen + Label“, nie löschen
//   {op:"undo", ids}            → {ok, back}         zurück in den Posteingang
//   {op:"disconnect"}           → Postfach trennen (Token löschen; bei Google widerrufen, wenn der Kalender nicht mehr dranhängt)
import { AUTO_LIMIT, AUTO_QUERY, autoCleanupEligible, mailSuggestion, API, apiAus, batchBody, groupQuery, KATEGORIEN, LABEL_NAME, MAX_PER_RUN, okId, projektNr, SAMPLE, senderStats, suggestions, terminMails, TERMIN_QUERY, TOKEN_URL, unseal, zustand } from "./logic.mjs";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) || "";
const SB = () => env("SUPABASE_URL"), SR = () => env("SUPABASE_SERVICE_ROLE_KEY");

async function db(method: string, query = "", body?: unknown, tabelle = "cp2_gmail") {
  const r = await fetch(`${SB()}/rest/v1/${tabelle}${query}`, { method, headers: { apikey: SR(), authorization: `Bearer ${SR()}`, "content-type": "application/json", prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error("Datenbank nicht erreichbar (" + r.status + ")");
  return r.status === 204 ? null : r.json();
}
const zeile = async () => ((await db("GET", "?id=eq.main&select=token_enc,connected_at,ablauf")) || [])[0] || null;
const oeffnen = async (row: any): Promise<string | null> => { if (!row || !row.token_enc) return null; try { return await unseal(SR(), row.token_enc); } catch { return null; } };
async function accessToken(): Promise<string> {
  const row = await zeile(), rt = await oeffnen(row);
  if (!rt) { const e: any = new Error(row && !row.token_enc ? "Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden." : "Das Postfach ist nicht verbunden."); e.code = 409; throw e; }
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: rt, grant_type: "refresh_token" }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (d.error === "invalid_grant") { // Google hat die Freigabe beendet: Token weg, Zeile bleibt als „abgelaufen“ (auch beim Kalender, wenn es dieselbe Anmeldung war)
      const leer = { token_enc: "", ablauf: new Date().toISOString() }, q = `?id=eq.main&connected_at=eq.${encodeURIComponent(row.connected_at)}`;
      await db("PATCH", q, leer); await db("PATCH", q, leer, "cp2_gcal");
      const e: any = new Error("Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden."); e.code = 409; throw e;
    }
    throw new Error("Google-Anmeldung fehlgeschlagen (" + r.status + ")");
  }
  return d.access_token;
}
const g = async (at: string, path: string, init: RequestInit = {}) => {
  const r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${at}`, "content-type": "application/json", ...(init.headers || {}) } });
  if (!r.ok) {
    if (r.status === 403 && apiAus(await r.json().catch(() => ({})))) { const e: any = new Error("Fast fertig: In deinem Google-Projekt ist die Gmail-Schnittstelle noch ausgeschaltet."); e.hilfe = "gmail-api"; throw e; }
    throw new Error("Gmail antwortet nicht (" + r.status + ")");
  }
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

  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);

  const token = env("MP_TOKEN"), authCode = env("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let x = 0; for (let i = 0; i < b.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
  if (!((authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (token && safeEq(req.headers.get("x-mp-token"), token)))) return json({ ok: false, error: "Sync-Passwort stimmt nicht." }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }

  try {
    if (b.op === "status") return json({ ok: true, configured, autoCleanup: true, ...(configured ? await (async () => { const r = await zeile(); return zustand(r && { ...r, token_enc: await oeffnen(r) }); })() : { connected: false }) });
    if (!configured) return json({ ok: false, error: "Das Postfach ist noch nicht eingerichtet (Google-Zugang fehlt auf dem Server)." }, 503);
    if (b.op === "start") { // ältere App-Versionen fragen noch hier: an die gemeinsame Anmeldung weitergeben
      const h: Record<string, string> = { "content-type": "application/json" };
      for (const k of ["x-mp-auth", "x-mp-token"]) { const v = req.headers.get(k); if (v) h[k] = v; }
      const r = await fetch(`${SB()}/functions/v1/gcal`, { method: "POST", headers: h, body: JSON.stringify({ op: "start", umfang: ["postfach"] }) });
      return json(await r.json(), r.status);
    }
    if (b.op === "disconnect") {
      const rt = await oeffnen(await zeile());
      // Widerruf beendet bei Google die ganze Freigabe. Läuft der Kalender noch, wird hier nur das Postfach gelöscht.
      const kal = await db("GET", "?id=eq.main&select=token_enc", undefined, "cp2_gcal");
      if (rt && !(kal && kal[0] && kal[0].token_enc)) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: rt }) }).catch(() => {});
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
    if (b.op === "suggestions") {
      const now=Date.now(), until=b.until??now;
      if(!Number.isSafeInteger(b.since)||b.since<now-86400000||!Number.isSafeInteger(until)||until<b.since||until>now||
         (b.cursor!=null&&(typeof b.cursor!=="string"||!b.cursor.length||b.cursor.length>2048)))return json({ok:false,error:"Scanzeit oder Seite pr\u00fcfen."},400);
      const at=await accessToken();
      const q="in:inbox -category:promotions after:"+Math.floor(b.since/1000)+" before:"+(Math.floor(until/1000)+1)+" {subject:termin subject:Terminbest\u00e4tigung subject:buchung subject:Buchungsbest\u00e4tigung subject:appointment subject:booking subject:abo subject:abonnement subject:vertrag subject:subscription subject:membership from:treatwell}";
      const page=await g(at,"/messages?maxResults=12&q="+encodeURIComponent(q)+(b.cursor?"&pageToken="+encodeURIComponent(b.cursor):""));
      const items=await Promise.all((page.messages||[]).slice(0,12).filter((m:any)=>okId(m.id)).map(async(m:any)=>{
        const mail=await g(at,"/messages/"+m.id+"?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,internalDate,snippet,payload(headers)");
        if(Number(mail.internalDate)>until||!mailSuggestion(mail,b.since))return null;
        if(!mail.snippet){const part=await g(at,"/messages/"+m.id+"?format=full&fields=snippet");mail.snippet=part.snippet;}
        return mailSuggestion(mail,b.since);
      }));
      return json({ok:true,items:items.filter(Boolean),cursor:page.nextPageToken||null,limited:!!page.nextPageToken});
    }
    if (b.op === "termine") {
      const at = await accessToken();
      const l = await g(at, `/messages?maxResults=15&q=${encodeURIComponent(TERMIN_QUERY)}`);
      const raw = await Promise.all((l.messages || []).slice(0, 15).map((m: any) => g(at, `/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`).catch(() => null)));
      const h = (m: any, n: string) => (m.payload?.headers || []).find((x: any) => x.name?.toLowerCase() === n)?.value;
      return json({ ok: true, mails: terminMails(raw.filter(Boolean).map((m: any) => ({ from: h(m, "from"), subject: h(m, "subject"), snippet: m.snippet, datum: m.internalDate ? new Date(Number(m.internalDate)).toISOString().slice(0, 10) : "" }))) });
    }
    if (b.op === "autoCleanup") {
      // Fixed server-side query. No arbitrary search or mail IDs from the client.
      const at = await accessToken();
      const page = await g(at, "/messages?maxResults=" + AUTO_LIMIT + "&q=" + encodeURIComponent(AUTO_QUERY));
      const ids: string[] = [];
      const list = (page.messages || []).slice(0, AUTO_LIMIT).filter((m: any) => okId(m.id));
      for (let i = 0; i < list.length; i += 5) {
        const part = await Promise.all(list.slice(i,i+5).map((m:any) => g(at, "/messages/" + m.id + "?format=metadata&metadataHeaders=List-Unsubscribe&metadataHeaders=Subject&fields=id,internalDate,labelIds,payload(headers)")));
        for (const m of part) if (autoCleanupEligible(m)) ids.push(m.id);
      }
      if (!ids.length) return json({ ok: true, moved: 0, ids: [] });
      await g(at, "/messages/batchModify", { method:"POST", body:JSON.stringify(batchBody(ids,await labelId(at),false)) });
      return json({ ok:true,moved:ids.length,ids });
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
    if (e.hilfe) return json({ ok: false, error: e.message, hilfe: e.hilfe, projekt: projektNr(env("GOOGLE_CLIENT_ID")) }, 424);
    return json({ ok: false, error: e.message || "Fehler" }, e.code === 409 ? 409 : /ungültig|Format|fehlt|Unbekannte|Alter/.test(e.message) ? 400 : 502);
  }
});
function groupQueryFor(k: string) { return groupQuery({ art: "kategorie", kategorie: k, tage: 30 }).q; }
