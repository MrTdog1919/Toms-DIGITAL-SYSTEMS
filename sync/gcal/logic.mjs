// CentPilot Google Kalender – reine Regeln (ohne Netz, in Node testbar: node tests/gcal-test.mjs)
// WebCrypto (globalThis.crypto) gibt es in Deno und Node ≥ 20.
export const SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const SCOPE_LISTE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly"; // nur die Namen deiner Kalender, damit auch „Familie“ & Co. erscheinen
export const SCOPE_POST = "https://www.googleapis.com/auth/gmail.modify";
/** Ein Google-Konto, zwei Teile. Beide laufen über dieselbe Weiterleitungsadresse (…/functions/v1/gcal). */
export const TEILE = { kalender: [SCOPE, SCOPE_LISTE], postfach: [SCOPE_POST] };
export const LISTE_URL = "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=100&fields=items(id,summary,summaryOverride,primary,selected,accessRole)";
export const MAX_KALENDER = 8;
export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
export const TZ = "Europe/Berlin";
export const STATE_MAX_AGE_MS = 10 * 60 * 1000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function hmacKey(secret) { return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
/** Welche Teile verbunden werden sollen. Unbekanntes fällt weg, ohne Angabe nur der Kalender (alte App-Versionen). */
export function umfang(v) {
  const l = (Array.isArray(v) ? v : []).filter((x, i, a) => typeof x === "string" && Object.hasOwn(TEILE, x) && a.indexOf(x) === i);
  return l.length ? l : ["kalender"];
}
/** Signierter state für den Google-Rücksprung (gegen fremde Verknüpfungen). Trägt mit, welche Teile gewünscht sind. */
export async function makeState(secret, now = Date.now(), teile = ["kalender"]) {
  const body = b64u(enc.encode(JSON.stringify({ t: now, n: b64u(crypto.getRandomValues(new Uint8Array(12))), u: umfang(teile) })));
  const sig = b64u(await crypto.subtle.sign("HMAC", await hmacKey("gcal-state:" + secret), enc.encode(body)));
  return body + "." + sig;
}
/** state prüfen und lesen. @returns {Promise<null|{teile:string[]}>} null = ungültig oder älter als 10 Minuten */
export async function readState(secret, state, now = Date.now()) {
  const [body, sig] = String(state || "").split(".");
  if (!body || !sig) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmacKey("gcal-state:" + secret), unb64u(sig), enc.encode(body)))) return null;
    const { t, u } = JSON.parse(dec.decode(unb64u(body)));
    return typeof t === "number" && now - t >= 0 && now - t <= STATE_MAX_AGE_MS ? { teile: umfang(u) } : null;
  } catch { return null; }
}
// Kalender und Postfach haben eigene Schlüssel (die Funktion gmail liest ihr Format m1 selbst)
const SIEGEL = { kalender: ["g1", "gcal-token:"], postfach: ["m1", "gmail-token:"] };
async function aesKey(secret, teil) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(SIEGEL[teil][1] + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
/** Refresh-Token verschlüsselt ablegen. @param {string} secret @param {string} plain @param {string} teil kalender | postfach */
export async function seal(secret, plain, teil = "kalender") {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret, teil), enc.encode(plain));
  return SIEGEL[teil][0] + "." + b64u(iv) + "." + b64u(ct);
}
/** @param {string} secret @param {string} sealed @param {string} teil */
export async function unseal(secret, sealed, teil = "kalender") {
  const [v, iv, ct] = String(sealed || "").split(".");
  if (v !== SIEGEL[teil][0] || !iv || !ct) throw new Error("Unbekanntes Format");
  return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, await aesKey(secret, teil), unb64u(ct)));
}
/** Anmelde-Link. include_granted_scopes: was schon erlaubt ist, bleibt erlaubt (Postfach dazu, ohne den Kalender zu verlieren). */
export function authUrl(clientId, redirectUri, state, teile = ["kalender"]) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: umfang(teile).flatMap(t => TEILE[t]).join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return AUTH_URL + "?" + q;
}
/** Was hat Google wirklich erlaubt? (Einzelne Häkchen kann man bei Google weglassen.) */
export function freigaben(scope) {
  const l = String(scope || "").split(/\s+/);
  return { kalender: l.includes(SCOPE), postfach: l.includes(SCOPE_POST) };
}
/** Ablauf der Freigabe. Google nennt ihn nur, wenn sie befristet ist (z. B. 7 Tage im Testmodus), sonst null. */
export function ablauf(sekunden, now = Date.now()) {
  const n = Number(sekunden);
  return Number.isFinite(n) && n > 0 && n < 400 * 86400 ? new Date(now + n * 1000).toISOString() : null;
}
/** Tabellenzeile → Zustand für die App (nie das Token). Leeres Token = Google hat die Freigabe beendet. */
export function zustand(row, now = Date.now()) {
  if (!row) return { verbunden: false, abgelaufen: false, bis: null, seit: null };
  const zuEnde = !row.token_enc || (row.ablauf && Date.parse(row.ablauf) <= now);
  return { verbunden: !zuEnde, abgelaufen: !!zuEnde, bis: zuEnde ? null : row.ablauf || null, seit: row.connected_at || null };
}
/** Projektnummer aus der Client-ID (für Links in die Google Cloud). */
export const projektNr = clientId => (String(clientId || "").match(/^(\d{6,20})-/) || [])[1] || "";
/** Rückkehr-Seite in der App (Supabase liefert HTML nur als Text aus, deshalb eine eigene Seite). Nur feste Kürzel, nie Tokens. */
export function rueckUrl(basis, st, x = {}) {
  const q = new URLSearchParams({ st });
  for (const k of ["kalender", "postfach"]) if (x[k]) q.set(k, x[k]);
  if (x.projekt) q.set("projekt", x.projekt);
  return basis + "?" + q;
}
/** Google-Fehler „Schnittstelle im Projekt nicht eingeschaltet“ erkennen. */
export function apiAus(d) {
  const e = d && d.error || {};
  return (e.details || []).some(x => x && x.reason === "SERVICE_DISABLED") || (e.errors || []).some(x => x && x.reason === "accessNotConfigured");
}
/** Antwort der Google-Anmeldeseite (Location) → „bereit“ oder Googles Fehlerkürzel. Für die Selbstprüfung ohne Anmeldung. */
export function pruefErgebnis(location) {
  let u; try { u = new URL(location); } catch { return "unklar"; }
  if (u.hostname !== "accounts.google.com") return "unklar";
  const f = u.searchParams.get("authError");
  if (f === null) return /\/signin\//.test(u.pathname) ? "bereit" : "unklar";
  try { return (atob(f.replace(/-/g, "+").replace(/_/g, "/")).match(/[a-z][a-z_]{5,40}/) || ["fehler"])[0]; } catch { return "fehler"; }
}
/** Kalenderliste → was gelesen wird: Hauptkalender zuerst, dann die in Google eingeblendeten. Ohne Feiertage, Geburtstage, Kalenderwochen. */
export function kalenderListe(items) {
  const l = (Array.isArray(items) ? items : []).filter(k => k && typeof k.id === "string" && !k.primary && k.selected && !/#(holiday|contacts|weeknum)@/.test(k.id) && ["reader", "writer", "owner"].includes(k.accessRole));
  return [{ id: "primary", name: "" }, ...l.slice(0, MAX_KALENDER - 1).map(k => ({ id: k.id, name: txt(k.summaryOverride || k.summary, 40) || "Weiterer Kalender" }))];
}
/** Termine aus mehreren Kalendern zusammenlegen: dieselbe Einladung nur einmal (Hauptkalender gewinnt), nach Zeit sortiert. */
export function zusammen(listen) {
  const da = new Set(), out = [];
  for (const { name, items } of listen) for (const x of items || []) {
    const e = slimEvent(x); if (!e) continue;
    const k = x.iCalUID ? `${x.iCalUID}|${e.date}|${e.start}` : null;
    if (k) { if (da.has(k)) continue; da.add(k); }
    out.push(name ? { ...e, kalender: name } : e);
  }
  return out.sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")));
}
const iso = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + "T00:00:00Z"));
const hm = v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const txt = (v, n = 200) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";
/** Google-Termin → schlanke Form für die App (nur Titel, Datum, Uhrzeit; keine Teilnehmer, keine Beschreibung). */
export function slimEvent(e) {
  if (!e || e.status === "cancelled") return null;
  const s = e.start || {}, en = e.end || {};
  if (s.date) return { id: String(e.id || ""), title: txt(e.summary) || "(ohne Titel)", date: s.date, start: null, end: null, allDay: true };
  if (!s.dateTime) return null;
  const f = d => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d)).replace(",", "");
  const [d0, t0] = f(s.dateTime).split(" "); const t1 = en.dateTime ? f(en.dateTime).split(" ")[1] : null;
  return { id: String(e.id || ""), title: txt(e.summary) || "(ohne Titel)", date: d0, start: t0, end: t1, allDay: false };
}
/** Eingabe für einen neuen Termin prüfen und in Google-Form bringen. Ganztägig, wenn kein Beginn. */
export function newEventBody(x) {
  const title = txt(x && x.title, 200);
  if (!title) throw new Error("Titel fehlt");
  if (!iso(x.date)) throw new Error("Datum im Format JJJJ-MM-TT");
  if (x.start != null && !hm(x.start)) throw new Error("Beginn im Format HH:MM");
  if (x.end != null && !hm(x.end)) throw new Error("Ende im Format HH:MM");
  if (!x.start) {
    const next = new Date(Date.parse(x.date + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
    return { summary: title, start: { date: x.date }, end: { date: next } };
  }
  let end = x.end;
  if (!end || end <= x.start) { const [h, m] = x.start.split(":").map(Number); const t = Math.min(h * 60 + m + 60, 23 * 60 + 59); end = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); }
  return { summary: title, start: { dateTime: `${x.date}T${x.start}:00`, timeZone: TZ }, end: { dateTime: `${x.date}T${end}:00`, timeZone: TZ } };
}
/** Zeitraum für die Liste: höchstens 62 Tage. Je einen Tag Puffer (Berliner Zeit), die Funktion filtert danach aufs Datum. */
export function range(from, to) {
  if (!iso(from) || !iso(to) || to < from) throw new Error("Zeitraum ungültig");
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 62) throw new Error("Höchstens 62 Tage");
  return { timeMin: new Date(Date.parse(from + "T00:00:00Z") - 864e5).toISOString(), timeMax: new Date(Date.parse(to + "T00:00:00Z") + 2 * 864e5).toISOString() };
}
/** Google-Termin-ID prüfen (Buchstaben, Ziffern, _ und -; Wiederholungen haben z. B. „abc_20261213T140000Z“). */
export function eventId(v) {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,1024}$/.test(v)) throw new Error("Termin-ID im falschen Format");
  return v;
}
