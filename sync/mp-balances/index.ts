// CentPilot Kontostände – Supabase Edge Function (nur lesen)
// Holt die aktuellen Salden deiner verbundenen Konten bei Enable Banking und gibt sie an die App.
// Eigene Funktion, damit der Bankabruf (mp-sync) unverändert bleibt. Es wird nichts in mp_bank_tx geschrieben.
//
// Secrets: dieselben wie mp-sync (EB_APP_ID, EB_PRIVATE_KEY, MP_TOKEN bzw. MP_AUTH). Nichts Neues einzutragen.
// Schonend für das Bank-Limit (PSD2: nur wenige Abrufe pro Tag): Salden werden 6 Stunden zwischengespeichert (Tabelle mp_config,
// Schlüssel bal:<Konto>). Mit {force:true} wird frühestens nach 30 Minuten neu geholt, mit {force:true, neu:true} nur für Konten,
// zu denen seit dem letzten Stand Umsätze dazugekommen sind.
// Lehnt die Bank ab, gilt der letzte bekannte Stand weiter (asOf sagt, wie alt er ist) und das Konto hat Pause: 6 Stunden nach
// „zu viele Abrufe“ (so empfiehlt es Enable Banking), sonst 30 Minuten (Schlüssel balpause:<Konto>).
//
// Route (POST, JSON, Header x-mp-token oder x-mp-auth): {force?: boolean, neu?: boolean}
//   → {ok, accounts: [{bank, name, amount, currency, type, asOf, cached}],
//      errors: ["Bank: Grund"]                      – Konten ganz ohne Stand oder mit abgelaufener Freigabe
//      hinweise: [{bank, grund: "limit"|"fehler", offen}]} – Konten, für die der letzte bekannte Stand gilt (offen: seitdem kamen Umsätze dazu)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const EB = "https://api.enablebanking.com";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let d = 0; for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
function derLen(n: number) { if (n < 128) return [n]; const b: number[] = []; while (n > 0) { b.unshift(n & 255); n >>= 8; } return [0x80 | b.length, ...b]; }
function pkcs1to8(pkcs1: Uint8Array) {
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const oct = [0x04, ...derLen(pkcs1.length)];
  const inner = [0x02, 0x01, 0x00, ...algo, ...oct];
  return new Uint8Array([0x30, ...derLen(inner.length + pkcs1.length), ...inner, ...pkcs1]);
}
let keyCache: CryptoKey | null = null;
async function privateKey() {
  if (keyCache) return keyCache;
  const pem = (Deno.env.get("EB_PRIVATE_KEY") || "").replace(/\\n/g, "\n");
  const isPkcs1 = pem.includes("BEGIN RSA PRIVATE KEY");
  const raw = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), c => c.charCodeAt(0));
  keyCache = await crypto.subtle.importKey("pkcs8", isPkcs1 ? pkcs1to8(raw) : raw, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  return keyCache;
}
async function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ typ: "JWT", alg: "RS256", kid: Deno.env.get("EB_APP_ID") });
  const body = enc({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 });
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await privateKey(), new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}
async function eb(path: string) {
  const r = await fetch(EB + path, { headers: { Authorization: `Bearer ${await jwt()}`, "Content-Type": "application/json" } });
  const t = await r.text();
  let d: any; try { d = JSON.parse(t); } catch { d = { raw: t }; }
  if (!r.ok) throw Object.assign(new Error(`Enable Banking ${r.status}: ${d.message || d.error || t.slice(0, 200)}`), { status: r.status, limit: r.status === 429 || /RATE_LIMIT/.test(t) });
  return d;
}

const CACHE_MS = 6 * 3600e3, FORCE_MIN_MS = 30 * 60e3, PAUSE_LIMIT_MS = 6 * 3600e3, PAUSE_FEHLER_MS = 30 * 60e3;
const PREFER = ["CLBD", "ITBD", "ITAV", "XPCD", "CLAV", "OPBD"]; // gebuchter Saldo zuerst
type Wunsch = { force: boolean; neu: boolean };
async function neueUmsaetze(uid: string, seit: string) {
  const { data, error } = await db.from("mp_bank_tx").select("id").eq("account_uid", uid).gt("created_at", seit).limit(1);
  return !!error || !!data?.length; // im Zweifel nachfragen
}
async function saldoHolen(uid: string) {
  const d = await eb(`/accounts/${uid}/balances`);
  const list: any[] = d.balances || [];
  const pick = PREFER.map(t => list.find(b => b.balance_type === t)).find(Boolean) || list[0];
  if (!pick) throw new Error("Die Bank liefert keinen Saldo.");
  return { amount: Math.round(parseFloat(pick.balance_amount?.amount || "0") * 100) / 100, currency: pick.balance_amount?.currency || "EUR", type: pick.balance_type || "" };
}
// Liefert den Stand eines Kontos. `grund` steht dabei, wenn die Bank gerade nicht geantwortet hat und der letzte Stand weiter gilt.
async function balanceOf(bank: string, uid: string, { force, neu }: Wunsch): Promise<{ stand: Record<string, unknown>; grund?: string; offen?: boolean }> {
  const key = `bal:${uid}`, pauseKey = `balpause:${uid}`;
  const { data } = await db.from("mp_config").select("key,value").in("key", [key, pauseKey]);
  const lies = (k: string) => { try { return JSON.parse((data || []).find((x: any) => x.key === k)?.value || "null"); } catch { return null; /* kaputter Eintrag: neu holen */ } };
  const c = lies(key), pause = lies(pauseKey);
  const age = c ? Date.now() - Date.parse(c.t) : Infinity;
  const letzter = c && { ...c.v, asOf: c.t, cached: true };
  if (pause && Date.parse(pause.bis) > Date.now()) { // zuerst: Auch ein zweites Gerät soll den Grund erfahren
    if (!c) throw new Error(pause.text);
    return { stand: letzter, grund: pause.grund, offen: await neueUmsaetze(uid, c.t) };
  }
  if (c && age < (force ? FORCE_MIN_MS : CACHE_MS)) return { stand: letzter };
  if (c && neu && age < CACHE_MS && !(await neueUmsaetze(uid, c.t))) return { stand: letzter };
  try {
    const v = await saldoHolen(uid), t = new Date().toISOString();
    await db.from("mp_config").upsert({ key, value: JSON.stringify({ t, v }) });
    if (pause) await db.from("mp_config").delete().eq("key", pauseKey);
    return { stand: { ...v, asOf: t, cached: false } };
  } catch (e) {
    const { status, limit, message } = e as Error & { status?: number; limit?: boolean };
    const grund = limit ? "limit" : "fehler", text = String(message || e).slice(0, 160);
    await db.from("mp_config").upsert({ key: pauseKey, value: JSON.stringify({ bis: new Date(Date.now() + (limit ? PAUSE_LIMIT_MS : PAUSE_FEHLER_MS)).toISOString(), grund, text }) });
    console.warn(`Kontostand ${bank}: ${limit ? "zu viele Abrufe" : "keine Antwort"} (HTTP ${status || "-"})`); // fürs Server-Protokoll, ohne Konto und Betrag
    if (!c) throw e;
    return { stand: letzter, grund, offen: await neueUmsaetze(uid, c.t) };
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const body = await req.json().catch(() => ({}));
  const token = Deno.env.get("MP_TOKEN"), authCode = Deno.env.get("MP_AUTH");
  const allowed = (!!authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (!!token && safeEq(req.headers.get("x-mp-token"), token));
  if (!allowed) return json({ ok: false, error: "Sync-Passwort falsch oder nicht gesetzt." }, 401);
  try {
    const { data: sess, error } = await db.from("mp_session").select("bank,accounts,account_names,valid_until").order("bank");
    if (error) throw error;
    const accounts: unknown[] = [], errors: string[] = [], hinweise: { bank: string; grund: string; offen: boolean }[] = [];
    const wunsch = { force: !!body.force, neu: !!body.neu };
    for (const s of sess || []) {
      if (s.valid_until && new Date(s.valid_until) < new Date()) { errors.push(`${s.bank}: Freigabe abgelaufen`); continue; }
      const uids: string[] = s.accounts || [];
      for (let i = 0; i < uids.length; i++) {
        try {
          const { stand, grund, offen } = await balanceOf(s.bank, uids[i], wunsch);
          accounts.push({ bank: s.bank, name: (s.account_names || [])[i] || "Konto", ...stand });
          const schon = hinweise.find(h => h.bank === s.bank && h.grund === grund);
          if (schon) schon.offen ||= !!offen; else if (grund) hinweise.push({ bank: s.bank, grund, offen: !!offen });
        }
        catch (e) { errors.push(`${s.bank}: ${String((e as Error).message || e).slice(0, 160)}`); }
      }
    }
    return json({ ok: true, accounts, errors, hinweise });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
