// CentPilot Google Kalender – reine Regeln (ohne Netz, in Node testbar: node tests/gcal-test.mjs)
// WebCrypto (globalThis.crypto) gibt es in Deno und Node ≥ 20.
export const SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
export const TZ = "Europe/Berlin";
export const STATE_MAX_AGE_MS = 10 * 60 * 1000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function hmacKey(secret) { return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
/** Signierter state für den Google-Rücksprung (gegen fremde Verknüpfungen). @param {string} secret @param {number} now */
export async function makeState(secret, now = Date.now()) {
  const body = b64u(enc.encode(JSON.stringify({ t: now, n: b64u(crypto.getRandomValues(new Uint8Array(12))) })));
  const sig = b64u(await crypto.subtle.sign("HMAC", await hmacKey("gcal-state:" + secret), enc.encode(body)));
  return body + "." + sig;
}
/** @param {string} secret @param {string} state @param {number} now @returns {Promise<boolean>} */
export async function checkState(secret, state, now = Date.now()) {
  const [body, sig] = String(state || "").split(".");
  if (!body || !sig) return false;
  let ok = false;
  try { ok = await crypto.subtle.verify("HMAC", await hmacKey("gcal-state:" + secret), unb64u(sig), enc.encode(body)); } catch { return false; }
  if (!ok) return false;
  try { const { t } = JSON.parse(dec.decode(unb64u(body))); return typeof t === "number" && now - t >= 0 && now - t <= STATE_MAX_AGE_MS; } catch { return false; }
}
async function aesKey(secret) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("gcal-token:" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
/** Refresh-Token verschlüsselt ablegen. @param {string} secret @param {string} plain */
export async function seal(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(plain));
  return "g1." + b64u(iv) + "." + b64u(ct);
}
/** @param {string} secret @param {string} sealed */
export async function unseal(secret, sealed) {
  const [v, iv, ct] = String(sealed || "").split(".");
  if (v !== "g1" || !iv || !ct) throw new Error("Unbekanntes Format");
  return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, await aesKey(secret), unb64u(ct)));
}
export function authUrl(clientId, redirectUri, state) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return AUTH_URL + "?" + q;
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
