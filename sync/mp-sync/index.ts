// MoneyPilot Sync – Supabase Edge Function
// Holt Umsätze über Enable Banking (PSD2, kostenloser "restricted mode" für eigene Konten)
// und speichert sie in der Tabelle mp_bank_tx. Die App holt sie dort ab.
//
// Secrets (im Supabase-Dashboard eintragen, nie im Code):
//   EB_APP_ID       – Application ID aus dem Enable-Banking-Control-Panel
//   EB_PRIVATE_KEY  – Inhalt der .pem-Datei (privater Schlüssel der Enable-Banking-App)
//   MP_TOKEN        – dein selbst gewähltes Sync-Passwort (auch in der App eintragen)
// Automatisch vorhanden: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
// Routen (alle POST, JSON):
//   /banks   {country}            → Liste der Banken
//   /start   {bank, country, redirect} → Link zur Bank-Freigabe
//   /finish  {code}               → Freigabe abschließen, Konten speichern
//   /run     {}                   → Umsätze abrufen (App oder täglicher Zeitplan); erster Abruf je Konto bis 2 Jahre zurück
//   /tx      {since}              → gespeicherte Umsätze für die App
//   /status  {}                   → verbundene Banken, Gültigkeit, letzter Abruf
//   /health  {}                   → Prüfung: Secrets gesetzt? Enable Banking erreichbar?
//   /disconnect {bank}            → Verbindung zu einer Bank trennen
//   /state-get {since}            → App-Stand für Gerätesync (nur wenn neuer als since)
//   /state-put {data, base, force} → App-Stand speichern (409, wenn ein anderes Gerät neuer ist)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const EB = "https://api.enablebanking.com";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-mp-token, x-mp-auth, x-cron-key, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// Vergleich ohne Zeitunterschied (gegen Raten über die Antwortzeit)
const safeEq = (a: string | null, b: string) => { if (a === null || a.length !== b.length) return false; let d = 0; for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---------- JWT (RS256) für Enable Banking ----------
const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
function derLen(n: number) { if (n < 128) return [n]; const b = []; while (n > 0) { b.unshift(n & 255); n >>= 8; } return [0x80 | b.length, ...b]; }
function pkcs1to8(pkcs1: Uint8Array) {
  // RSA PKCS#1 → PKCS#8 einpacken (falls der Schlüssel als "BEGIN RSA PRIVATE KEY" vorliegt)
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
async function eb(path: string, init: RequestInit = {}) {
  const r = await fetch(EB + path, { ...init, headers: { Authorization: `Bearer ${await jwt()}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  let d: any; try { d = JSON.parse(t); } catch { d = { raw: t }; }
  if (!r.ok) throw new Error(`Enable Banking ${r.status}: ${d.message || d.error || t.slice(0, 200)}`);
  return d;
}

// ---------- Umsätze umwandeln ----------
async function sha(s: string) { return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).slice(0, 32); }
async function mapTx(acc: string, t: any) {
  const debit = t.credit_debit_indicator === "DBIT";
  const amount = Math.round(parseFloat(t.transaction_amount?.amount || "0") * 100) / 100 * (debit ? -1 : 1);
  const party = debit ? (t.creditor?.name || t.creditor_name) : (t.debtor?.name || t.debtor_name);
  const purpose = (Array.isArray(t.remittance_information) ? t.remittance_information.join(" ") : (t.remittance_information || "")) || t.bank_transaction_code?.description || "";
  const date = t.booking_date || t.value_date || t.transaction_date;
  const ref = t.entry_reference || t.transaction_id;
  const id = await sha(`${acc}|${ref || `${date}|${amount}|${party}|${purpose}`}`);
  return { id, account_uid: acc, booking_date: date, amount, payee: party || "", purpose: purpose.slice(0, 500), status: t.status || "BOOK" };
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
async function cfgGet(key: string) { const { data } = await db.from("mp_config").select("value").eq("key", key).maybeSingle(); return data?.value ?? null; }
async function cfgSet(key: string, value: string) { await db.from("mp_config").upsert({ key, value }); }

// Konten einer Freigabe nachladen: manche Banken (z. B. PayPal, Sparda) liefern beim Abschluss noch keine Konten-Liste.
async function ensureAccounts(s: any) {
  if (Array.isArray(s.accounts) && s.accounts.length) return s;
  const d = await eb(`/sessions/${s.session_id}`);
  const uids: string[] = (d.accounts || []).map((a: any) => typeof a === "string" ? a : a?.uid).filter(Boolean);
  if (!uids.length) throw new Error(`Bei dieser Bank wurden keine Konten freigegeben. Bitte neu verbinden und bei der Bank die Konten auswählen. (Enable Banking: Status ${d.status || "?"}, Konten ${(d.accounts_data || d.accounts || []).length})`);
  const names: string[] = [];
  for (const uid of uids) {
    let n = "Konto";
    try { const a = await eb(`/accounts/${uid}/details`); n = a.name || a.product || a.account_id?.iban?.replace(/^(.{4}).*(.{4})$/, "$1 … $2") || a.account_id?.other?.identification || "Konto"; } catch { /* Name ist nicht wichtig */ }
    names.push(n);
  }
  await db.from("mp_session").update({ accounts: uids, account_names: names }).eq("bank", s.bank);
  return { ...s, accounts: uids, account_names: names };
}

async function fetchAccount(s: any, acc: string, dateFrom: string) {
  let ck: string | undefined, guard = 0, total = 0;
  do {
    const q = new URLSearchParams({ date_from: dateFrom });
    if (ck) q.set("continuation_key", ck);
    const d = await eb(`/accounts/${acc}/transactions?${q}`);
    const rows = [];
    for (const t of d.transactions || []) {
      if ((t.status || "BOOK") !== "BOOK") { s._pending = (s._pending || 0) + 1; continue; } // vorgemerkt: kommt, sobald die Bank bucht
      if (t.booking_date || t.value_date || t.transaction_date) rows.push({ ...(await mapTx(acc, t)), bank: s.bank });
    }
    if (rows.length) { const { error } = await db.from("mp_bank_tx").upsert(rows, { onConflict: "id", ignoreDuplicates: true }); if (error) throw error; }
    total += rows.length;
    ck = d.continuation_key || undefined;
  } while (ck && ++guard < 50);
  return total;
}

// Erster Abruf je Konto: so weit zurück, wie die Bank erlaubt (2 Jahre → 1 Jahr → 180 → 90 Tage).
// Danach nur noch ab dem letzten Umsatz dieses Kontos (10 Tage Überlappung, Doppelte werden übersprungen).
const BACKFILL_DAYS = [730, 365, 180, 90];
async function syncSession(s0: any) {
  if (s0.valid_until && new Date(s0.valid_until) < new Date()) throw new Error("Freigabe abgelaufen. Bitte Bank neu verbinden.");
  const s = await ensureAccounts(s0); s0._pending = 0; s._pending = 0;
  let total = 0; const errs: string[] = [];
  for (const acc of s.accounts as string[]) {
    try {
      const bfKey = `backfill:${acc}`;
      if (!(await cfgGet(bfKey))) {
        let lastErr: unknown = null, done = false;
        for (const days of BACKFILL_DAYS) {
          try { total += await fetchAccount(s, acc, isoDay(Date.now() - days * 864e5)); await cfgSet(bfKey, `${days}|${new Date().toISOString()}`); done = true; break; }
          catch (e) { lastErr = e; if (/\b429\b|too many/i.test(String((e as Error).message || e))) break; }
        }
        if (!done) throw lastErr;
      } else {
        const { data: last } = await db.from("mp_bank_tx").select("booking_date").eq("account_uid", acc).order("booking_date", { ascending: false }).limit(1);
        // Auch der Merkzettel `lastbook:<Konto>` zählt: Nach dem Aufräumen alter Umsätze (MP_TX_RETENTION_DAYS) fehlen sie sonst in der Tabelle
        const lb = await cfgGet(`lastbook:${acc}`);
        const lastDay = Math.max(last?.length ? Date.parse(last[0].booking_date) : 0, lb ? Date.parse(lb) : 0);
        const from = lastDay ? lastDay - 10 * 864e5 : Date.now() - 90 * 864e5;
        total += await fetchAccount(s, acc, isoDay(from));
      }
    } catch (e) { errs.push(String((e as Error).message || e)); }
  }
  if (errs.length && errs.length === s.accounts.length) throw new Error(errs[0]);
  s0._pending = s._pending;
  if (errs.length) await db.from("mp_session").update({ last_error: `${errs.length} von ${s.accounts.length} Konten: ${errs[0]}`.slice(0, 300) }).eq("bank", s.bank);
  return total;
}

// Stufe 3a: Bankumsätze liegen im Klartext in mp_bank_tx (der Server holt sie selbst bei der Bank). Damit sie dort nicht dauerhaft
// liegen, löscht der Server Umsätze, die (a) älter als MP_TX_RETENTION_DAYS Tage (mindestens 7) sind UND (b) von der App bestätigt
// wurden (Route tx-ack: die App hat sie übernommen und verschlüsselt in ihren Gerätesync geschrieben). Ohne das Secret passiert nichts.
async function purgeOld() {
  const days = Number(Deno.env.get("MP_TX_RETENTION_DAYS") || 0);
  if (!(days >= 7)) return { aktiv: false };
  const ack = await cfgGet("tx_ack");
  if (!ack) return { aktiv: true, geloescht: 0, grund: "noch keine Bestätigung der App" };
  const cutoff = new Date(Math.min(Date.now() - days * 864e5, Date.parse(ack))).toISOString();
  // Letzten Buchungstag je Konto merken, damit der nächste Abruf nicht wieder bei „2 Jahre zurück“ beginnt
  const { data: sess } = await db.from("mp_session").select("accounts");
  const accs = [...new Set((sess || []).flatMap((x: any) => x.accounts || []))] as string[];
  for (const acc of accs) {
    const { data: m } = await db.from("mp_bank_tx").select("booking_date").eq("account_uid", acc).lt("created_at", cutoff).order("booking_date", { ascending: false }).limit(1);
    if (m?.length) { const key = `lastbook:${acc}`; const cur = await cfgGet(key); if (!cur || m[0].booking_date > cur) await cfgSet(key, m[0].booking_date); }
  }
  const { error, count } = await db.from("mp_bank_tx").delete({ count: "exact" }).lt("created_at", cutoff);
  if (error) throw error;
  return { aktiv: true, geloescht: count || 0 };
}

async function run() {
  const { data: list } = await db.from("mp_session").select("*");
  if (!list?.length) return { ok: false, error: "Noch keine Bank verbunden." };
  const result: Record<string, unknown> = {};
  for (const s of list) {
    try {
      await db.from("mp_session").update({ last_error: null }).eq("bank", s.bank);
      const n = await syncSession(s);
      result[s.bank] = s._pending ? { gebucht: n, vorgemerkt: s._pending } : n;
      await db.from("mp_session").update({ last_sync: new Date().toISOString() }).eq("bank", s.bank);
    } catch (e) {
      result[s.bank] = String((e as Error).message || e);
      await db.from("mp_session").update({ last_error: String((e as Error).message || e).slice(0, 300) }).eq("bank", s.bank);
    }
  }
  const purge = await purgeOld().catch((e) => ({ fehler: String((e as Error).message || e) }));
  return { ok: true, result, purge };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const route = new URL(req.url).pathname.split("/").pop();
  const body = await req.json().catch(() => ({}));
  // Zugang: App mit Sync-Passwort, Zeitplan mit internem Schlüssel aus der Datenbank
  // Neu (Stufe 2b): Die App meldet sich mit einem abgeleiteten Anmelde-Code (x-mp-auth) an. Der Server kennt dann nur MP_AUTH,
  // nicht mehr das Sync-Passwort, aus dem der Schlüssel entsteht. Das alte Verfahren (x-mp-token = MP_TOKEN) geht so lange,
  // wie MP_TOKEN gesetzt ist. Nach der Umstellung MP_TOKEN löschen (siehe docs/VERSCHLUESSELUNG.md).
  const token = Deno.env.get("MP_TOKEN");
  const authCode = Deno.env.get("MP_AUTH");
  let allowed = (!!authCode && safeEq(req.headers.get("x-mp-auth"), authCode)) || (!!token && safeEq(req.headers.get("x-mp-token"), token));
  if (!allowed && (route === "run" || route === "health") && req.headers.get("x-cron-key")) {
    const { data } = await db.from("mp_config").select("value").eq("key", "cron_key").maybeSingle();
    allowed = !!data && data.value === req.headers.get("x-cron-key");
  }
  if (!allowed) return json({ ok: false, error: "Sync-Passwort falsch oder nicht gesetzt.", auth: authCode ? "v2" : "v1" }, 401);
  try {
    if (route === "banks") {
      const d = await eb(`/aspsps?country=${encodeURIComponent(body.country || "DE")}&psu_type=personal`);
      return json({ ok: true, banks: (d.aspsps || []).map((a: any) => ({ name: a.name, country: a.country, maxDays: Math.floor((a.maximum_consent_validity || 0) / 86400) || null })) });
    }
    if (route === "start") {
      const d0 = await eb(`/aspsps?country=${encodeURIComponent(body.country || "DE")}&psu_type=personal`);
      const bank = (d0.aspsps || []).find((a: any) => a.name === body.bank);
      const maxSec = bank?.maximum_consent_validity || 90 * 86400;
      const validUntil = new Date(Date.now() + Math.min(maxSec, 180 * 86400) * 1000 - 3600e3).toISOString();
      const state = crypto.randomUUID();
      await db.from("mp_config").upsert({ key: "auth_state", value: JSON.stringify({ state, bank: body.bank }) });
      const d = await eb("/auth", { method: "POST", body: JSON.stringify({ access: { valid_until: validUntil }, aspsp: { name: body.bank, country: body.country || "DE" }, state, redirect_url: body.redirect, psu_type: "personal" }) });
      return json({ ok: true, url: d.url, validUntil });
    }
    if (route === "finish") {
      const { data: st } = await db.from("mp_config").select("value").eq("key", "auth_state").maybeSingle();
      const pending = st ? JSON.parse(st.value) : {};
      if (!body.state || pending.state !== body.state) return json({ ok: false, error: "Freigabe passt nicht zur Anfrage. Bitte neu starten." }, 400);
      const d = await eb("/sessions", { method: "POST", body: JSON.stringify({ code: body.code }) });
      const accounts = (d.accounts || []).map((a: any) => a.uid);
      const names = (d.accounts || []).map((a: any) => a.name || a.account_id?.iban?.replace(/^(.{4}).*(.{4})$/, "$1 … $2") || "Konto");
      const bank = pending.bank || d.aspsp?.name || "Bank";
      const sess = { bank, session_id: d.session_id, accounts, account_names: names, valid_until: d.access?.valid_until || null, last_sync: null, last_error: null };
      // Direkt nach der Bank-Anmeldung erlauben viele Banken mehr als 90 Tage Verlauf: Konten dieser Bank neu ganz abrufen
      const { data: old } = await db.from("mp_session").select("accounts").eq("bank", bank).maybeSingle();
      const resetUids = [...new Set([...(old?.accounts || []), ...accounts])];
      if (resetUids.length) await db.from("mp_config").delete().in("key", resetUids.map((u: string) => `backfill:${u}`));
      await db.from("mp_session").upsert(sess);
      await db.from("mp_config").delete().eq("key", "auth_state");
      let fetched: unknown = 0;
      try { fetched = await syncSession(sess); await db.from("mp_session").update({ last_sync: new Date().toISOString() }).eq("bank", bank); } catch (e) { fetched = String((e as Error).message || e); }
      return json({ ok: true, bank, accounts: names, fetched });
    }
    if (route === "run") return json(await run());
    if (route === "health") {
      const has = { EB_APP_ID: !!Deno.env.get("EB_APP_ID"), EB_PRIVATE_KEY: !!Deno.env.get("EB_PRIVATE_KEY"), MP_TOKEN: !!token, MP_AUTH: !!authCode };
      let eb_ok: unknown = false;
      try { const d = await eb(`/aspsps?country=DE&psu_type=personal`); eb_ok = (d.aspsps || []).length; } catch (e) { eb_ok = String((e as Error).message || e); }
      return json({ ok: true, secrets: has, enable_banking: eb_ok });
    }
    if (route === "disconnect") {
      const { data: s } = await db.from("mp_session").select("*").eq("bank", body.bank).maybeSingle();
      if (s) { try { await eb(`/sessions/${s.session_id}`, { method: "DELETE" }); } catch { /* schon abgelaufen */ } await db.from("mp_session").delete().eq("bank", body.bank); }
      return json({ ok: true });
    }
    if (route === "tx") {
      // Alle neuen Umsätze in Seiten zu 1000 (die Datenbank liefert pro Abfrage höchstens 1000 Zeilen)
      const all: any[] = [];
      for (let off = 0; off < 50000; off += 1000) {
        let q = db.from("mp_bank_tx").select("id,account_uid,booking_date,amount,payee,purpose,created_at").order("created_at").order("id").range(off, off + 999);
        if (body.since) q = q.gt("created_at", body.since);
        const { data, error } = await q; if (error) throw error;
        all.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      return json({ ok: true, tx: all });
    }
    if (route === "tx-ack") {
      // Die App meldet: alle Umsätze bis `upto` (created_at) sind übernommen und verschlüsselt im Gerätesync gespeichert
      const up = String(body.upto || "");
      if (!/^\d{4}-\d\d-\d\dT/.test(up) || isNaN(Date.parse(up))) return json({ ok: false, error: "upto fehlt" }, 400);
      const cur = await cfgGet("tx_ack");
      if (!cur || Date.parse(up) > Date.parse(cur)) await cfgSet("tx_ack", up);
      return json({ ok: true });
    }
    if (route === "state-get") {
      const { data, error } = await db.from("mp_state").select("data,version,updated_at").eq("id", 1).maybeSingle();
      if (error) throw error;
      const v = Number(data?.version || 0);
      if (!data || v <= Number(body.since || 0)) return json({ ok: true, version: v, data: null });
      return json({ ok: true, version: v, data: data.data, updated_at: data.updated_at });
    }
    if (route === "state-put") {
      if (!body.data || typeof body.data !== "object") return json({ ok: false, error: "Keine Daten" }, 400);
      if (JSON.stringify(body.data).length > 5_000_000) return json({ ok: false, error: "Daten zu groß" }, 413);
      // Verschlüsselung Stufe 2: mit MP_REQUIRE_SEALED=1 nimmt der Server nur noch verschlüsselte Stände an (App ab v0.17.2).
      const sealed = body.data.enc === "cp1" && typeof body.data.ct === "string" && typeof body.data.iv === "string" && typeof body.data.s === "string";
      if (Deno.env.get("MP_REQUIRE_SEALED") === "1" && !sealed) return json({ ok: false, error: "Bitte CentPilot aktualisieren: Der Server nimmt nur noch verschlüsselte Daten an." }, 426);
      const { data: cur, error } = await db.from("mp_state").select("data,version").eq("id", 1).maybeSingle();
      if (error) throw error;
      const v = Number(cur?.version || 0);
      if (!body.force && Number(body.base || 0) !== v) return json({ ok: false, conflict: true, version: v, data: cur?.data || null }, 409);
      const row = { id: 1, data: body.data, version: v + 1, updated_at: new Date().toISOString() };
      if (!cur) { const r = await db.from("mp_state").insert(row); if (r.error) return json({ ok: false, conflict: true, version: v, data: null }, 409); }
      else {
        const r = await db.from("mp_state").update(row).eq("id", 1).eq("version", v).select("version");
        if (r.error) throw r.error;
        if (!r.data?.length) { const { data: n } = await db.from("mp_state").select("data,version").eq("id", 1).maybeSingle(); return json({ ok: false, conflict: true, version: n?.version || 0, data: n?.data || null }, 409); }
      }
      return json({ ok: true, version: v + 1 });
    }
    if (route === "status") {
      const { data } = await db.from("mp_session").select("bank,account_names,valid_until,last_sync,last_error").order("bank");
      return json({ ok: true, banks: data || [] });
    }
    return json({ ok: false, error: "Unbekannte Route" }, 404);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
