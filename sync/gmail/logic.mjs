// CentPilot Gmail – reine Regeln (ohne Netz, in Node testbar: node tests/gmail-test.mjs)
// Sicherheitsgrundsatz: Die App schickt NIE eine freie Suchanfrage. Sie wählt nur aus festen Gruppen
// (Kategorie + Alter oder ein Absender-Domain-Name). Aufräumen heißt ausschließlich „aus dem Posteingang nehmen + Label
// CentPilot/Aufgeräumt“. Endgültig löschen und in den Papierkorb legen gibt es hier nicht.
// WebCrypto (globalThis.crypto) gibt es in Deno und Node ≥ 20.
export const SCOPE = "https://www.googleapis.com/auth/gmail.modify";
export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const LABEL_NAME = "CentPilot/Aufgeräumt";
export const STATE_MAX_AGE_MS = 10 * 60 * 1000;
export const MAX_PER_RUN = 500;      // höchstens so viele Mails je „Übernehmen“
export const SAMPLE = 150;           // so viele neueste Posteingangs-Mails werden für die Absender-Auswertung angesehen
export const KATEGORIEN = { werbung: "CATEGORY_PROMOTIONS", soziales: "CATEGORY_SOCIAL", updates: "CATEGORY_UPDATES", foren: "CATEGORY_FORUMS" };
export const KAT_NAME = { werbung: "Werbung", soziales: "Soziale Netzwerke", updates: "Benachrichtigungen", foren: "Foren" };
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function hmacKey(secret) { return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
/** Signierter state für den Google-Rücksprung. */
export async function makeState(secret, now = Date.now()) {
  const body = b64u(enc.encode(JSON.stringify({ t: now, n: b64u(crypto.getRandomValues(new Uint8Array(12))) })));
  const sig = b64u(await crypto.subtle.sign("HMAC", await hmacKey("gmail-state:" + secret), enc.encode(body)));
  return body + "." + sig;
}
export async function checkState(secret, state, now = Date.now()) {
  const [body, sig] = String(state || "").split(".");
  if (!body || !sig) return false;
  let ok = false;
  try { ok = await crypto.subtle.verify("HMAC", await hmacKey("gmail-state:" + secret), unb64u(sig), enc.encode(body)); } catch { return false; }
  if (!ok) return false;
  try { const { t } = JSON.parse(dec.decode(unb64u(body))); return typeof t === "number" && now - t >= 0 && now - t <= STATE_MAX_AGE_MS; } catch { return false; }
}
async function aesKey(secret) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("gmail-token:" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function seal(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(plain));
  return "m1." + b64u(iv) + "." + b64u(ct);
}
export async function unseal(secret, sealed) {
  const [v, iv, ct] = String(sealed || "").split(".");
  if (v !== "m1" || !iv || !ct) throw new Error("Unbekanntes Format");
  return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, await aesKey(secret), unb64u(ct)));
}
export function authUrl(clientId, redirectUri, state) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", state });
  return AUTH_URL + "?" + q;
}
const txt = (v, n = 120) => typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
/** Absender-Header „Name <a@b.de>“ → { name, domain }. Nur Name und Domain, nie die volle Adresse. */
export function parseFrom(h) {
  const s = String(h || "");
  const m = s.match(/<([^>]+)>/), addr = (m ? m[1] : s).trim().toLowerCase();
  const at = addr.lastIndexOf("@");
  const domain = at > 0 ? addr.slice(at + 1).replace(/[^a-z0-9.-]/g, "") : "";
  let name = txt(m ? s.slice(0, s.indexOf("<")).replace(/^["'\s]+|["'\s]+$/g, "") : "", 60);
  if (!name) name = domain || "Unbekannt";
  return { name, domain };
}
/** Gültige Domain für die Suche (kein Leerzeichen, kein Operator). */
export const okDomain = d => typeof d === "string" && d.length <= 100 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d);
/** Mail-ID prüfen (Gmail-IDs sind Hex). */
export const okId = v => typeof v === "string" && /^[0-9a-f]{8,24}$/.test(v);
/** Gruppe prüfen und die feste Gmail-Suche daraus bauen. Alles Weitere wird verworfen. */
export function groupQuery(g) {
  if (!g || typeof g !== "object") throw new Error("Gruppe fehlt");
  if (g.art === "kategorie") {
    if (!KATEGORIEN[g.kategorie]) throw new Error("Unbekannte Kategorie");
    const tage = Number.isInteger(g.tage) ? g.tage : 30;
    if (tage < 7 || tage > 365) throw new Error("Alter 7 bis 365 Tage");
    return { q: `in:inbox category:${g.kategorie === "werbung" ? "promotions" : g.kategorie === "soziales" ? "social" : g.kategorie} older_than:${tage}d -is:starred`, titel: `${KAT_NAME[g.kategorie]} älter als ${tage} Tage` };
  }
  if (g.art === "absender") {
    if (!okDomain(g.domain)) throw new Error("Absender-Domain im falschen Format");
    return { q: `in:inbox from:${g.domain} -is:starred`, titel: `Alle Mails von ${g.domain}` };
  }
  throw new Error("Unbekannte Gruppe");
}
/** Auswertung aus den Kopfzeilen der neuesten Mails: Absender gruppieren. msgs: [{from, unsub, unread}] */
export function senderStats(msgs) {
  const by = new Map();
  for (const m of msgs) {
    const f = parseFrom(m.from); if (!f.domain) continue;
    const e = by.get(f.domain) || { domain: f.domain, name: f.name, count: 0, unread: 0, newsletter: false };
    e.count++; if (m.unread) e.unread++; if (m.unsub) e.newsletter = true;
    by.set(f.domain, e);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}
/** Aufräum-Vorschläge. counts = geschätzte Mails je Kategorie (älter als 30 Tage), stats = senderStats. Höchstens 6. */
export function suggestions(counts, stats) {
  const out = [];
  for (const k of Object.keys(KATEGORIEN)) {
    const n = Number(counts && counts[k]) || 0;
    if (n >= 10) out.push({ id: "m" + (out.length + 1), gruppe: { art: "kategorie", kategorie: k, tage: 30 }, titel: `${KAT_NAME[k]} älter als 30 Tage`, anzahl: n, grund: "Meist erledigt, bleibt über Label und Suche auffindbar." });
  }
  for (const s of stats.filter(s => s.newsletter && s.count >= 4).slice(0, 3)) {
    out.push({ id: "m" + (out.length + 1), gruppe: { art: "absender", domain: s.domain }, titel: `Newsletter von ${s.name}`, anzahl: s.count, grund: `${s.count} Mails in den neuesten ${SAMPLE}, mit Abmelde-Link.` });
  }
  return out.slice(0, 6);
}
/** Gmail-Änderung für „aufräumen“ und „rückgängig“ (immer nur Posteingang + unser Label). */
export function batchBody(ids, labelId, undo) {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_PER_RUN || !ids.every(okId)) throw new Error("Mail-Liste ungültig");
  if (typeof labelId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(labelId)) throw new Error("Label ungültig");
  return undo ? { ids, addLabelIds: ["INBOX"], removeLabelIds: [labelId] } : { ids, addLabelIds: [labelId], removeLabelIds: ["INBOX"] };
}

/** Mails für „Termine finden“: nur Absendername, Betreff und kurzer Auszug (Gmail-Snippet), höchstens 15, gekürzt. Nie volle Adresse. */
export const MAX_TERMIN_MAILS = 15;
export const TERMIN_QUERY = "in:inbox newer_than:14d -category:promotions -category:social -category:forums";
export function terminMails(msgs) {
  return (Array.isArray(msgs) ? msgs : []).map(m => ({
    von: parseFrom(m.from).name, betreff: txt(m.subject, 100), auszug: txt(m.snippet, 200), datum: /^\d{4}-\d{2}-\d{2}$/.test(m.datum || "") ? m.datum : "",
  })).filter(m => m.betreff || m.auszug).slice(0, MAX_TERMIN_MAILS);
}
