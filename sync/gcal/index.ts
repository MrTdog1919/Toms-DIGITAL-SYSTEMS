// CentPilot Google-Konto – Supabase Edge Function (eine Anmeldung für Kalender, Postfach, Google Tasks und Google Drive; dazu Kalender, Tasks und Drive selbst)
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (aus der Google Cloud, trägt Tom selbst ein), MP_AUTH/MP_TOKEN (gibt es schon).
// Im Google-Client muss genau EINE Weiterleitungsadresse stehen: https://<projekt>.supabase.co/functions/v1/gcal (auch fürs Postfach).
// Der Google-Refresh-Token liegt verschlüsselt in cp2_gcal bzw. cp2_gmail (Schlüssel aus SUPABASE_SERVICE_ROLE_KEY abgeleitet), nie in der App.
// Routen:
//   GET  ?code=…&state=…     Rücksprung von Google (Anmeldung). state ist signiert und 10 Minuten gültig. Danach weiter zu google.html der App.
//   GET  ?check=1            Selbstprüfung ohne Anmeldung: nimmt Google unseren Anmelde-Link an? → {ok, google:"bereit"|Fehlerkürzel}
//   POST {op:"status"}        → {ok, configured, connected, abgelaufen, bis, konto:{kalender,postfach,aufgaben,drive}, projekt}
//   POST {op:"start", umfang:["kalender","postfach","aufgaben","drive"]} → {ok, url}  (Google-Anmeldeseite)
//   POST {op:"events", from, to} → {ok, events:[{id,title,date,start,end,allDay,kalender?}]}  (kalender = Name, nur bei weiteren Kalendern)
//   POST {op:"create", title, date, start?, end?} → {ok, event}
//   POST {op:"update", id, title, date, start?, end?} → {ok, event}   (nur nach „Übernehmen“ in der App)
//   POST {op:"delete", id}    → {ok}  (nur nach „Löschen“ in der App)
//   POST {op:"disconnect", alles?} → Kalender trennen, mit alles:true das ganze Google-Konto (Freigabe bei Google widerrufen + löschen)
//   POST {op:"aufgaben_abgleich", liste, offen:[{t,g}], erledigt:[t], weg:[t]} → {ok, neu:[t], erledigt:[t], gesendet, abgehakt}  (Google Tasks, löscht nie)
//   POST {op:"aufgaben_senden", liste, items:[{title, notes?, due?}]} → {ok, neu, schon}  (z. B. Kündigungsfristen)
//   POST {op:"drive_sichern", name, daten} → {ok, datei}   daten = mit dem Sync-Passwort verschlüsselt (sonst abgelehnt)
//   POST {op:"drive_liste"} → {ok, dateien:[{id,name,zeit,groesse}]}   nur Sicherungen, die CentPilot selbst angelegt hat
//   POST {op:"drive_holen", id} → {ok, daten}
//   POST {op:"drive_tabelle", name, tsv} → {ok, link}   als Google Tabelle im Ordner „CentPilot“
// Tasks und Drive nutzen das Konto-Token in cp2_gcal. Ist die Schnittstelle im Google-Projekt aus: 412 mit {api, projekt}.
// POST nur mit Sync-Passwort (Header x-mp-auth oder x-mp-token), wie mp-sync.
import { abgleichEingabe, abgleichPlan, ablauf, API, apiAus, aufgabeSchluessel, authUrl, darf, dateiName, DRIVE, DRIVE_UP, driveFrage, driveId, eventId, freigaben, kalenderListe, KONTO_TEILE, LISTE_URL, listenName, makeState, mehrteilig, newEventBody, projektNr, pruefErgebnis, range, readState, rueckUrl, SCOPE_LISTE, seal, sendeEintraege, sicherungPruefen, slimEvent, tabellePruefen, TASKS, TOKEN_URL, umfang, unseal, zusammen, zustand } from "./logic.mjs";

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
const NAME: Record<string, string> = { kalender: "Google Kalender", aufgaben: "Google Tasks", drive: "Google Drive" };
/** Zugang für einen Teil. Fehlt die Freigabe für genau diesen Teil: 409 „nicht verbunden“. */
async function accessToken(teil = "kalender"): Promise<{ at: string; scope: string }> {
  const row = await zeile("kalender"), rt = await oeffnen(row, "kalender");
  if (!rt) throw nichtVerbunden(row && !row.token_enc ? "Die Google-Anmeldung ist abgelaufen. Bitte neu verbinden." : NAME[teil] + " ist nicht verbunden.");
  if (!darf(row.scope, teil)) throw nichtVerbunden(NAME[teil] + " ist nicht verbunden.");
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
const API_NAME: Record<string, string> = { tasks: "Google Tasks", drive: "Google Drive" };
/** Anfrage an Google Tasks oder Drive. Schnittstelle im Projekt aus → 412 mit Link-Angabe statt „Fehler 403“. */
async function google(at: string, api: string, url: string, init: any = {}, roh = false): Promise<any> {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${at}`, ...(init.body && !(init.headers || {})["content-type"] ? { "content-type": "application/json" } : {}), ...(init.headers || {}) } });
  if (r.ok) return r.status === 204 ? null : roh ? r.text() : r.json();
  const d = await r.json().catch(() => ({}));
  if (apiAus(d)) { const e: any = new Error(API_NAME[api] + " ist im Google-Projekt noch ausgeschaltet."); e.code = 412; e.api = api; throw e; }
  if (r.status === 403 && /insufficient|scope/i.test(JSON.stringify(d))) throw nichtVerbunden(API_NAME[api] + " ist nicht verbunden.");
  const e: any = new Error(API_NAME[api] + " antwortet nicht (" + r.status + ")"); e.code = r.status === 404 ? 404 : 502; throw e;
}
const json1 = (v: unknown) => JSON.stringify(v);
/** Google-Tasks-Liste nach Namen finden oder anlegen. */
async function tasksListe(at: string, name: string): Promise<string> {
  const d = await google(at, "tasks", `${TASKS}/users/@me/lists?maxResults=100`);
  const x = (d.items || []).find((l: any) => String(l.title || "").trim().toLowerCase() === name.toLowerCase());
  if (x) return x.id;
  return (await google(at, "tasks", `${TASKS}/users/@me/lists`, { method: "POST", body: json1({ title: name }) })).id;
}
/** Alle Aufgaben einer Liste, auch abgehakte, höchstens 300. */
async function tasksAlle(at: string, liste: string): Promise<any[]> {
  const out: any[] = []; let seite = "";
  for (let i = 0; i < 3; i++) {
    const q = new URLSearchParams({ maxResults: "100", showCompleted: "true", showHidden: "true" }); if (seite) q.set("pageToken", seite);
    const d = await google(at, "tasks", `${TASKS}/lists/${encodeURIComponent(liste)}/tasks?${q}`);
    out.push(...(d.items || [])); seite = d.nextPageToken || ""; if (!seite) break;
  }
  return out;
}
/** Ordner „CentPilot“ in Drive (von CentPilot angelegt und markiert). */
async function driveOrdner(at: string): Promise<string> {
  const q = new URLSearchParams({ q: driveFrage("ordner") + " and mimeType='application/vnd.google-apps.folder'", pageSize: "1", fields: "files(id)", spaces: "drive" });
  const d = await google(at, "drive", `${DRIVE}?${q}`);
  if (d.files && d.files[0]) return d.files[0].id;
  return (await google(at, "drive", `${DRIVE}?fields=id`, { method: "POST", body: json1({ name: "CentPilot", mimeType: "application/vnd.google-apps.folder", appProperties: { cp: "ordner" } }) })).id;
}
async function driveHoch(at: string, meta: any, inhalt: string, typ: string) {
  const m = mehrteilig(meta, inhalt, typ);
  return google(at, "drive", `${DRIVE_UP}?uploadType=multipart&fields=id,name,createdTime,size,webViewLink`, { method: "POST", headers: { "content-type": m.typ }, body: m.body });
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
  // Konto-Token (Kalender, Tasks, Drive): speichern, wenn einer dieser Teile erlaubt ist und gewollt oder schon verbunden war.
  const kontoVorher = await zeile("kalender");
  if (KONTO_TEILE.some(t => frei[t]) && (KONTO_TEILE.some(t => st.teile.includes(t)) || kontoVorher)) {
    await db("kalender", "POST", "", { id: "main", token_enc: await seal(SR(), d.refresh_token, "kalender"), scope: d.scope || null, connected_at: jetzt, ablauf: ablauf(d.refresh_token_expires_in) });
    if (frei.kalender && (st.teile.includes("kalender") || (kontoVorher && darf(kontoVorher.scope, "kalender")))) x.kalender = "ja";
    for (const t of ["aufgaben", "drive"]) if (frei[t] && st.teile.includes(t)) x[t] = "ja";
  }
  if (frei.postfach && (st.teile.includes("postfach") || await zeile("postfach"))) { await db("postfach", "POST", "", { id: "main", token_enc: await seal(SR(), d.refresh_token, "postfach"), scope: d.scope || null, connected_at: jetzt, ablauf: ablauf(d.refresh_token_expires_in) }); x.postfach = "ja"; }
  for (const t of ["kalender", "postfach", "aufgaben", "drive"]) if (st.teile.includes(t) && !x[t]) x[t] = "fehlt"; // nicht gewollt und nicht verbunden: bleibt aus, auch wenn Google es noch erlaubt
  if (!Object.values(x).includes("ja")) return zurueck("ohne"); // bewusst kein Widerruf: der könnte eine bestehende Verbindung mit beenden
  if (x.postfach === "ja") { // Ist die Gmail-Schnittstelle im Google-Projekt eingeschaltet? Sonst gleich den passenden Link zeigen.
    const g = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX?fields=id", { headers: { authorization: `Bearer ${d.access_token}` } }).catch(() => null);
    if (g && !g.ok && apiAus(await g.json().catch(() => ({})))) { x.postfach = "api"; x.projekt = projekt; }
  }
  const PROBE: Record<string, string> = { aufgaben: `${TASKS}/users/@me/lists?maxResults=1`, drive: `${DRIVE}?pageSize=1&fields=files(id)` };
  for (const t of ["aufgaben", "drive"]) if (x[t] === "ja") { // Schnittstelle im Google-Projekt eingeschaltet?
    const g = await fetch(PROBE[t], { headers: { authorization: `Bearer ${d.access_token}` } }).catch(() => null);
    if (g && !g.ok && apiAus(await g.json().catch(() => ({})))) { x[t] = "api"; x.projekt = projekt; }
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
      const [rk, rp] = await Promise.all([zeile("kalender"), zeile("postfach")]);
      const z = zustand(rk && { ...rk, token_enc: await oeffnen(rk, "kalender") }), p = zustand(rp && { ...rp, token_enc: await oeffnen(rp, "postfach") }); // nicht lesbar = neu anmelden
      const teil = (t: string) => rk && darf(rk.scope, t) ? z : zustand(null); // Konto-Token, aber nur mit Freigabe für genau diesen Teil
      const k = teil("kalender");
      return json({ ok: true, configured, connected: k.verbunden, abgelaufen: k.abgelaufen, bis: k.bis, konto: { kalender: k, postfach: p, aufgaben: teil("aufgaben"), drive: teil("drive") }, projekt: projektNr(env("GOOGLE_CLIENT_ID")) });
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
    if (b.op === "aufgaben_abgleich") { // Einkaufsliste ↔ Google Tasks. Löscht nie: weg oder erledigt = dort abhaken.
      const ein = abgleichEingabe(b), { at } = await accessToken("aufgaben"), id = await tasksListe(at, ein.liste);
      const plan = abgleichPlan(ein, await tasksAlle(at, id)), url = `${TASKS}/lists/${encodeURIComponent(id)}/tasks`;
      for (const t of plan.anlegen.slice(0, 50)) await google(at, "tasks", url, { method: "POST", body: json1({ title: t }) });
      for (const t of plan.abhaken.slice(0, 50)) await google(at, "tasks", `${url}/${encodeURIComponent(t)}`, { method: "PATCH", body: json1({ status: "completed" }) });
      for (const t of plan.oeffnen.slice(0, 50)) await google(at, "tasks", `${url}/${encodeURIComponent(t)}`, { method: "PATCH", body: json1({ status: "needsAction", completed: null }) });
      return json({ ok: true, liste: ein.liste, neu: plan.neuLokal.slice(0, 100), erledigt: plan.erledigtLokal, gesendet: Math.min(plan.anlegen.length, 50) + Math.min(plan.oeffnen.length, 50), abgehakt: Math.min(plan.abhaken.length, 50) });
    }
    if (b.op === "aufgaben_senden") { // z. B. Kündigungsfristen mit Fälligkeit. Schon vorhanden (Titel + Datum) = überspringen.
      const name = listenName(b.liste), items = sendeEintraege(b.items);
      if (!items.length) return json({ ok: false, error: "Keine Einträge" }, 400);
      const { at } = await accessToken("aufgaben"), id = await tasksListe(at, name), da = new Set((await tasksAlle(at, id)).filter((x: any) => !x.deleted).map(aufgabeSchluessel));
      let neu = 0;
      for (const x of items) { if (da.has(aufgabeSchluessel(x))) continue; await google(at, "tasks", `${TASKS}/lists/${encodeURIComponent(id)}/tasks`, { method: "POST", body: json1(x) }); da.add(aufgabeSchluessel(x)); neu++; }
      return json({ ok: true, liste: name, neu, schon: items.length - neu });
    }
    if (b.op === "drive_sichern") {
      const daten = sicherungPruefen(b.daten), { at } = await accessToken("drive"), ordner = await driveOrdner(at);
      const f = await driveHoch(at, { name: dateiName(b.name, "CentPilot-Sicherung.json"), parents: [ordner], appProperties: { cp: "sicherung" } }, daten, "application/json");
      return json({ ok: true, datei: { id: f.id, name: f.name, zeit: f.createdTime, groesse: Number(f.size) || 0 } });
    }
    if (b.op === "drive_liste") {
      const { at } = await accessToken("drive"), q = new URLSearchParams({ q: driveFrage("sicherung"), orderBy: "createdTime desc", pageSize: "10", fields: "files(id,name,createdTime,size)", spaces: "drive" });
      const d = await google(at, "drive", `${DRIVE}?${q}`);
      return json({ ok: true, dateien: (d.files || []).map((f: any) => ({ id: f.id, name: f.name, zeit: f.createdTime, groesse: Number(f.size) || 0 })) });
    }
    if (b.op === "drive_holen") { // nur eigene Sicherungen (Markierung prüfen), höchstens 4,5 MB
      const id = driveId(b.id), { at } = await accessToken("drive");
      const m = await google(at, "drive", `${DRIVE}/${encodeURIComponent(id)}?fields=id,size,appProperties,trashed`);
      if (!m || (m.appProperties || {}).cp !== "sicherung" || m.trashed) return json({ ok: false, error: "Das ist keine CentPilot-Sicherung." }, 400);
      if (Number(m.size) > 4500000) return json({ ok: false, error: "Sicherung ist größer als 4,5 MB" }, 400);
      return json({ ok: true, daten: await google(at, "drive", `${DRIVE}/${encodeURIComponent(id)}?alt=media`, {}, true) });
    }
    if (b.op === "drive_tabelle") { // Umsätze als Google Tabelle: Drive wandelt die Tabulator-Datei beim Hochladen um
      const tsv = tabellePruefen(b.tsv), { at } = await accessToken("drive"), ordner = await driveOrdner(at);
      const f = await driveHoch(at, { name: dateiName(b.name, "CentPilot Umsätze"), parents: [ordner], mimeType: "application/vnd.google-apps.spreadsheet", appProperties: { cp: "tabelle" } }, tsv, "text/tab-separated-values");
      return json({ ok: true, link: /^https:\/\/docs\.google\.com\//.test(f.webViewLink || "") ? f.webViewLink : `https://docs.google.com/spreadsheets/d/${encodeURIComponent(f.id)}/edit` });
    }
    return json({ ok: false, error: "Unbekannte Aktion" }, 400);
  } catch (e: any) {
    if (e.code === 412) return json({ ok: false, error: e.message, api: e.api, projekt: projektNr(env("GOOGLE_CLIENT_ID")) }, 412);
    return json({ ok: false, error: e.message || "Fehler" }, e.code === 409 ? 409 : e.code === 404 ? 404 : /Format|fehlt|Zeitraum|Höchstens|Termin-ID|Listenname|Keine Einträge|verschlüsselt|größer/.test(e.message) ? 400 : 502);
  }
});
