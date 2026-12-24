// CentPilot Google-Konto – Supabase Edge Function (Anmeldung für Kalender UND Postfach, dazu Lesen + Schreiben im Kalender)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (aus der Google Cloud, trägt Tom selbst ein), MP_AUTH/MP_TOKEN (gibt es schon).
// Im Google-Client muss genau EINE Weiterleitungsadresse stehen: https://<projekt>.supabase.co/functions/v1/gcal (auch fürs Postfach).
// Der Google-Refresh-Token liegt verschlüsselt in cp2_gcal bzw. cp2_gmail (Schlüssel aus SUPABASE_SERVICE_ROLE_KEY abgeleitet), nie in der App.
// Routen:
//   GET  ?code=…&state=…     Rücksprung von Google (Anmeldung). state ist signiert und 10 Minuten gültig. Danach weiter zu google.html der App.
//   GET  ?check=1            Selbstprüfung ohne Anmeldung: nimmt Google unseren Anmelde-Link an? → {ok, google:"bereit"|Fehlerkürzel}
//   POST {op:"status"}        → {ok, configured, connected, abgelaufen, bis, konto:{kalender,postfach}, projekt}
//   POST {op:"start", umfang:["kalender","postfach"]} → {ok, url}  (Google-Anmeldeseite)
//   POST {op:"events", from, to} → {ok, events:[{id,title,date,start,end,allDay,kalender?}]}  (kalender = Name, nur bei weiteren Kalendern)
//   POST {op:"create", title, date, start?, end?} → {ok, event}
//   POST {op:"update", id, title, date, start?, end?} → {ok, event}   (nur nach „Übernehmen“ in der App)
//   POST {op:"delete", id}    → {ok}  (nur nach „Löschen“ in der App)
//   POST {op:"disconnect", alles?} → Kalender trennen, mit alles:true das ganze Google-Konto (Freigabe bei Google widerrufen + löschen)
// POST nur mit Sync-Passwort (Header x-mp-auth oder x-mp-token), wie mp-sync.
import { ablauf, API, apiAus, authUrl, eventId, freigaben, kalenderListe, LISTE_URL, makeState, newEventBody, projektNr, pruefErgebnis, range, readState, rueckUrl, SCOPE_LISTE, seal, slimEvent, TOKEN_URL, umfang, unseal, zusammen, zustand } from "./logic.mjs";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) || "";
const SB = () => env("SUPABASE_URL"), SR = () => env("SUPABASE_SERVICE_ROLE_KEY");
const redirectUri = (f = "gcal") => `${SB()}/functions/v1/${f}`;
const SEITE = "https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/google.html";
const zurueck = (st: string, x: Record<string, string> = {}) => new Response(null, { status: 302, headers: { Location: rueckUrl(SEITE, st, x), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const TAB: Record<string, string> = { kalender: "cp2_gcal", postfach: "cp2_gmail" };
const form = (x: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(x) });

async function db(teil: string, method: string, query = "", body?: unknown) {
  const r = await fetch(`${SB()}/rest/v1/${TAB[teil]}${query}`, { method, headers: { apikey: SR(), authorization: `Bearer ${SR()}`, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=representation" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error("Datenbank nicht erreichbar (" + r.status + ")");
  return r.status === 204 ? null : r.json();
}
const zeile = async (teil: string) => ((await db(teil, "GET", "?id=eq.main&select=token_enc,scope,connected_at,ablauf")) || [])[0] || null;
const oeffnen = async (row: any, teil: string): Promise<string | null> => { if (!row || !row.token_enc) return null; try { return await unseal(SR(), row.token_enc, teil); } catch { return null; } };
const nichtVerbunden = (text: string) => { const e: any = new Error(text); e.code = 409; return e; };
async function accessToken(): Promise<{ at: string; scope: string }> {
  const row = await zeile("kalender"), rt = await oeffnen(row, "kalender");
  if (!rt) throw nichtVerbunden(row && !row.token_enc ? "Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden." : "Google Kalender ist nicht verbunden.");
  const r = await fetch(TOKEN_URL, form({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: rt, grant_type: "refresh_token" }));
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (d.error === "invalid_grant") { // Google hat die Freigabe beendet: Token weg, Zeile bleibt als „abgelaufen“ (auch beim Postfach, wenn es dieselbe Anmeldung war)
      const leer = { token_enc: "", ablauf: new Date().toISOString() }, q = `?id=eq.main&connected_at=eq.${encodeURIComponent(row.connected_at)}`;
      await db("kalender", "PATCH", q, leer); await db("postfach", "PATCH", q, leer);
      throw nichtVerbunden("Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden.");
    }
    throw new Error("Google-Anmeldung fehlgeschlagen (" + r.status + ")");
  }
  return { at: d.access_token, scope: String(d.scope || row.scope || "") };
}
const widerrufen = (t: string) => fetch("https://oauth2.googleapis.com/revoke", form({ token: t })).catch(() => {});

/** Rücksprung von Google: Code gegen Token tauschen und je erlaubtem Teil verschlüsselt ablegen. */
async function rueckkehr(u: URL): Promise<Response> {
  const code = u.searchParams.get("code"), projekt = projektNr(env("GOOGLE_CLIENT_ID"));
  if (u.searchParams.get("error")) return zurueck("abgebrochen");
  if (!code) return zurueck("unmoeglich");
  const st = await readState(SR(), u.searchParams.get("state") || "");
  if (!st) return zurueck("abgelaufen");
  const r = await fetch(TOKEN_URL, form({ code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri(), grant_type: "authorization_code" }));
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.refresh_token) { console.error("google-tausch", r.status, String(d.error || "ohne refresh_token")); return zurueck("fehler"); }
  const frei: Record<string, boolean> = freigaben(d.scope), jetzt = new Date().toISOString();
  const x: Record<string, string> = {};
  for (const teil of ["kalender", "postfach"]) {
    const gewollt = st.teile.includes(teil);
    if (frei[teil] && (gewollt || await zeile(teil))) { await db(teil, "POST", "", { id: "main", token_enc: await seal(SR(), d.refresh_token, teil), scope: d.scope || null, connected_at: jetzt, ablauf: ablauf(d.refresh_token_expires_in) }); x[teil] = "ja"; }
    else if (gewollt) x[teil] = "fehlt"; // nicht gewollt und nicht verbunden: bleibt aus, auch wenn Google es noch erlaubt
  }
  if (!Object.values(x).includes("ja")) { if (!frei.kalender && !frei.postfach) await widerrufen(d.refresh_token); return zurueck("ohne"); }
  if (x.postfach === "ja") { // Ist die Gmail-Schnittstelle im Google-Projekt eingeschaltet? Sonst gleich den passenden Link zeigen.
    const g = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX?fields=id", { headers: { authorization: `Bearer ${d.access_token}` } }).catch(() => null);
    if (g && !g.ok && apiAus(await g.json().catch(() => ({})))) { x.postfach = "api"; x.projekt = projekt; }
  }
  return zurueck("ok", x);
}
let pruefung: { zeit: number; wert: Record<string, string> } | null = null;
async function selbstpruefung() {
  if (!pruefung || Date.now() - pruefung.zeit > 600000) {
    const wert: Record<string, string> = {};
    for (const f of ["gcal", "gmail"]) { // gmail = frühere eigene Adresse des Postfachs, nur zum Vergleich
      const r = await fetch(authUrl(env("GOOGLE_CLIENT_ID"), redirectUri(f), "pruefung", ["kalender", "postfach"]), { redirect: "manual" }).catch(() => null);
      wert[f] = pruefErgebnis(r && r.headers.get("location") || ""); await r?.body?.cancel();
    }
    pruefung = { zeit: Date.now(), wert };
  }
  return pruefung.wert;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const configured = !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));

  if (req.method === "GET") {
    const u = new URL(req.url);
    if (!configured) return zurueck("unmoeglich");
    if (u.searchParams.get("check")) { const w = await selbstpruefung(); return json({ ok: w.gcal === "bereit", google: w.gcal, alteAdresse: w.gmail }); }
    try { return await rueckkehr(u); } catch (e: any) { console.error("google-rueckkehr", e.message); return zurueck("fehler"); }
  }
  if (req.method !== "POST") return json({ ok: false, error: "Nur POST" }, 405);

  const token = env("MP_TOKEN"), authCode = env("MP_AUTH");
  const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let x = 0; for (let i = 0; i < b.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
  if (!((authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (token && safeEq(req.headers.get("x-mp-token"), token)))) return json({ ok: false, error: "Sync-Passwort stimmt nicht." }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ ok: false, error: "Ungültige Anfrage" }, 400); }

  try {
    if (b.op === "status") {
      if (!configured) return json({ ok: true, configured, connected: false });
      const [k, p] = await Promise.all(["kalender", "postfach"].map(async t => { const r = await zeile(t); return zustand(r && { ...r, token_enc: await oeffnen(r, t) }); })); // nicht lesbar = neu anmelden
      return json({ ok: true, configured, connected: k.verbunden, abgelaufen: k.abgelaufen, bis: k.bis, konto: { kalender: k, postfach: p }, projekt: projektNr(env("GOOGLE_CLIENT_ID")) });
    }
    if (!configured) return json({ ok: false, error: "Google ist noch nicht eingerichtet (Client-ID fehlt auf dem Server)." }, 503);
    if (b.op === "start") { const teile = umfang(b.umfang); return json({ ok: true, url: authUrl(env("GOOGLE_CLIENT_ID"), redirectUri(), await makeState(SR(), Date.now(), teile), teile) }); }
    if (b.op === "disconnect") {
      const [k, p] = await Promise.all([zeile("kalender"), zeile("postfach")]);
      const tk = await oeffnen(k, "kalender"), tp = await oeffnen(p, "postfach");
      // Widerruf beendet bei Google die ganze Freigabe. Nur den Kalender trennen heißt deshalb: hier löschen, das Postfach läuft weiter.
      if (b.alles === true) { for (const t of new Set([tk, tp])) if (t) await widerrufen(t); await db("postfach", "DELETE", "?id=eq.main"); }
      else if (tk && !tp) await widerrufen(tk);
      await db("kalender", "DELETE", "?id=eq.main");
      return json({ ok: true });
    }
    if (b.op === "events") {
      const { timeMin, timeMax } = range(b.from, b.to);
      const { at, scope } = await accessToken(), h = { headers: { authorization: `Bearer ${at}` } };
      let kal = kalenderListe([]);
      if (scope.split(/\s+/).includes(SCOPE_LISTE)) { const l = await fetch(LISTE_URL, h).catch(() => null); if (l && l.ok) kal = kalenderListe((await l.json()).items); }
      const q = new URLSearchParams({ timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      const listen = await Promise.all(kal.map(async (k: any) => {
        const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(k.id)}/events?${q}`, h);
        if (r.ok) return { name: k.name, items: (await r.json()).items };
        if (k.id === "primary") throw new Error("Google Kalender antwortet nicht (" + r.status + ")");
        return { name: k.name, items: [] }; // ein einzelner Zusatz-Kalender darf fehlen
      }));
      return json({ ok: true, events: zusammen(listen).filter((e: any) => e.date >= b.from && e.date <= b.to).slice(0, 500) });
    }
    if (b.op === "create") {
      const body = newEventBody(b);
      const { at } = await accessToken();
      const r = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) return json({ ok: false, error: "Termin konnte nicht angelegt werden (" + r.status + ")" }, 502);
      return json({ ok: true, event: slimEvent(await r.json()) });
    }
    if (b.op === "update") { // Termin ändern (Titel, Datum, Uhrzeit). Die App schickt den vollständigen neuen Stand.
      const id = eventId(b.id), body: any = newEventBody(b);
      for (const k of ["start", "end"]) body[k] = body[k].dateTime ? { date: null, ...body[k] } : { dateTime: null, timeZone: null, ...body[k] }; // ganztägig ↔ mit Uhrzeit sauber wechseln
      const { at } = await accessToken();
      const r = await fetch(`${API}/${encodeURIComponent(id)}`, { method: "PATCH", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 404 || r.status === 410) return json({ ok: false, error: "Diesen Termin gibt es im Google Kalender nicht mehr." }, 410);
      if (!r.ok) return json({ ok: false, error: "Termin konnte nicht geändert werden (" + r.status + ")" }, 502);
      return json({ ok: true, event: slimEvent(await r.json()) });
    }
    if (b.op === "delete") { // nur nach „Löschen“ in der App
      const id = eventId(b.id);
      const { at } = await accessToken();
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
