// CentPilot Gmail – reine Regeln (ohne Netz, in Node testbar: node tests/gmail-test.mjs)
// Sicherheitsgrundsatz: Die App schickt NIE eine freie Suchanfrage. Sie wählt nur aus festen Gruppen
// (Kategorie + Alter oder ein Absender-Domain-Name). Aufräumen heißt ausschließlich „aus dem Posteingang nehmen + Label
// CentPilot/Aufgeräumt“. Endgültig löschen und in den Papierkorb legen gibt es hier nicht.
// WebCrypto (globalThis.crypto) gibt es in Deno und Node ≥ 20.
export const SCOPE = "https://www.googleapis.com/auth/gmail.modify";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const LABEL_NAME = "CentPilot/Aufgeräumt";
export const MAX_PER_RUN = 500;      // höchstens so viele Mails je „Übernehmen“
export const AUTO_LIMIT = 25;
export const AUTO_QUERY = "in:inbox category:promotions older_than:60d is:read -is:starred -is:important -subject:rechnung -subject:invoice -subject:bestellung -subject:order -subject:zahlung -subject:payment -subject:vertrag -subject:termin -subject:booking -subject:kündigung -subject:security";
// Independent metadata check. Ambiguous messages are skipped, not classified by AI.
export function autoCleanupEligible(m, now = Date.now()) {
  const labels = Array.isArray(m?.labelIds) ? m.labelIds : [];
  const date = Number(m?.internalDate);
  if (!okId(m?.id) || !Number.isSafeInteger(date) || date <= 0 || date > now - 60 * 86400000 ||
      !labels.includes("INBOX") || !labels.includes("CATEGORY_PROMOTIONS") ||
      labels.some(x => String(x).startsWith("Label_") || ["UNREAD","STARRED","IMPORTANT","SENT","DRAFT","SPAM","TRASH","CATEGORY_PERSONAL","CATEGORY_UPDATES"].includes(x))) return false;
  const h = n => (m.payload?.headers || []).find(x => String(x.name).toLowerCase() === n)?.value || "";
  const subject = String(h("subject")).normalize("NFKC").trim();
  if (!subject || !String(h("list-unsubscribe")).trim()) return false;
  const protectedWords = /rechnung|invoice|receipt|quittung|bestell|order|liefer|delivery|versand|shipping|zahlung|payment|mahnung|reminder|vertrag|contract|kündig|cancel|abo|subscription|membership|buchung|booking|termin|appointment|reservier|reservation|bestätig|confirmation|security|sicherheit|password|passwort|konto|account|bank|steuer|tax|versicherung|insurance|gericht|court|anwalt|legal|gesundheit|medical|arzt|doctor|rückerstatt|refund|gutschrift|credit|betrug|fraud|warnung|alert|verification|verifizier/i;
  return !protectedWords.test(subject) && /angebot|rabatt|sale|deal|aktion|gutschein|coupon|newsletter|special offer|discount|sparangebot|offerta|promotion|promo/i.test(subject);
}
export const SAMPLE = 150;           // so viele neueste Posteingangs-Mails werden für die Absender-Auswertung angesehen
export const KATEGORIEN = { werbung: "CATEGORY_PROMOTIONS", soziales: "CATEGORY_SOCIAL", updates: "CATEGORY_UPDATES", foren: "CATEGORY_FORUMS" };
export const KAT_NAME = { werbung: "Werbung", soziales: "Soziale Netzwerke", updates: "Benachrichtigungen", foren: "Foren" };
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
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
/** Tabellenzeile → Zustand für die App (nie das Token). Leeres Token = Google hat die Freigabe beendet. */
export function zustand(row, now = Date.now()) {
  if (!row) return { connected: false, abgelaufen: false, bis: null };
  const zuEnde = !row.token_enc || !!(row.ablauf && Date.parse(row.ablauf) <= now);
  return { connected: !zuEnde, abgelaufen: zuEnde, bis: zuEnde ? null : row.ablauf || null };
}
/** Google-Fehler „Schnittstelle im Projekt nicht eingeschaltet“ erkennen. */
export function apiAus(d) {
  const e = d && d.error || {};
  return (e.details || []).some(x => x && x.reason === "SERVICE_DISABLED") || (e.errors || []).some(x => x && x.reason === "accessNotConfigured");
}
/** Projektnummer aus der Client-ID (für den Link zum Einschalten). */
export const projektNr = clientId => (String(clientId || "").match(/^(\d{6,20})-/) || [])[1] || "";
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
    return { q: `in:inbox category:${g.kategorie === "werbung" ? "promotions" : g.kategorie === "soziales" ? "social" : g.kategorie === "foren" ? "forums" : g.kategorie} older_than:${tage}d -is:starred`, titel: `${KAT_NAME[g.kategorie]} älter als ${tage} Tage` };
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

// Deterministic extraction on the existing private Gmail connection. Never return raw text.
export function mailSuggestion(m,since){
  const received=Number(m.internalDate);
  if(!Number.isFinite(received)||received<=since||!okId(m.id))return null;
  const header=k=>String(m.payload?.headers?.find(x=>x.name.toLowerCase()===k)?.value||'').slice(0,180);
  const source=header('from').match(/@([a-z0-9.-]+\.[a-z]{2,})>?$/i)?.[1]?.toLowerCase();
  const subject=header('subject'),snippet=String(m.snippet||'').slice(0,360),text=subject+' '+snippet;
  if(!source||/ignore|ignorier|passwort|password|login|verify your|einmalig|one.time|angebot|newsletter|security code|system prompt|gift card|zahlung fehlgeschlagen/i.test(text))return null;
  const kind=/termin|buchung|appointment|booking|reservierung/i.test(subject)?'event':/\babo\b|abonnement|vertrag|subscription|membership/i.test(subject)?'abo':'';
  const status=/storniert|storno|cancel[le]|gekündigt|kündigung/i.test(subject)?'Storno':/geändert|änderungen?|verschoben|rescheduled|changed|updated|verl\u00e4ngert|renewed/i.test(subject)||kind==='event'&&/\b(?:dein|ihr) termin wurde (?:verschoben|geändert)\b/i.test(snippet)?'Änderung':'Neu';
  if(!kind||status==='Neu'&&!/bestätig|confirmation|confirmed|aktiviert|activated|started|welcome|abgeschlossen|verlängert|renewed/i.test(subject))return null;
  const bookingRef=kind==='event'&&/(?:^|\.)treatwell\.(?:de|com|co\.uk|at|ch|example)$/.test(source)?(snippet.match(/\bBestellreferenz:\s*#?([a-z0-9]{6,24})\b/i)?.[1]?.toUpperCase()||''):'';
  // An order date is not a visit date. For these confirmations only parse the visit section.
  const dateText=kind==='event'&&/\b(?:bestelldatum|order date)\s*:/i.test(snippet)?(snippet.match(/(?:zeit und datum|time and date|anstehende buchung\(en\)|upcoming booking\(s\))\s*:?\s*(.*)/i)?.[1]||''):text;
  // Do not guess whether 03/04 means March 4 or 3 April, or which of several dates is the appointment.
  const dates=new Set();
  const addDate=(y,m,d)=>{
    const iso=[y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
    if(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso))dates.add(iso);
  };
  for(const [,y,m,d] of dateText.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g))addDate(y,m,d);
  for(const [,a,sep,b,c] of dateText.matchAll(/\b(\d{1,2})([./])(\d{1,2})\2(\d{4})\b/g)){
    if(sep==='.'||+a>12)addDate(c,b,a);
    else if(+b>12||+a===+b)addDate(c,a,b);
    else {addDate(c,a,b);addDate(c,b,a);}
  }
  const months=['januar january jan','februar february feb','m\u00e4rz maerz march mar','april apr','mai may','juni june jun','juli july jul','august aug','september sep sept','oktober october oct okt','november nov','dezember december dec dez'];
  const monthOf=m=>months.findIndex(x=>x.split(' ').includes(m.toLowerCase()))+1;
  for(const [,d,m,y] of dateText.matchAll(/\b(\d{1,2})\.?\s+([\p{L}]+)\s+(\d{4})\b/gu)){const n=monthOf(m);if(n)addDate(y,n,d);}
  for(const [,m,d,y] of dateText.matchAll(/\b([\p{L}]+)\s+(\d{1,2})(?:,)?\s+(\d{4})\b/gu)){const n=monthOf(m);if(n)addDate(y,n,d);}
  const day=dates.size===1?[...dates][0]:'';
  const named=text.match(/(?:\bbei |\bat |anbieter: |provider: )([\p{L}][\p{L} &'-]{1,45}?)(?=,| · | am | on |\.|$)/iu);
  const row={source,kind,status,day,received,ref:m.id,name:named?.[1]?.trim()||source,...(bookingRef?{bookingRef}:{})};
  if(kind==='event'){
    const t=dateText.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?![.\d])\s*(am|pm)?\b/i);
    const time=t?String(t[3]?+t[1]%12+(/pm/i.test(t[3])?12:0):+t[1]).padStart(2,'0')+':'+t[2]:'';
    return {...row,time,place:text.match(/(?:ort|adresse|location|address):\s*([\p{L}\d ,.-]{2,65})/iu)?.[1]||''};
  }
  const price=text.match(/(\u20ac|EUR|USD|GBP|\$|\u00a3)\s*(\d+(?:[.,]\d+)*)(?![\d.,])|(?:^|[^\d.,])(\d+(?:[.,]\d+)*)\s*(\u20ac|EUR|USD|GBP|\$|\u00a3)/i);
  const unit=(price?.[1]||price?.[4]||'').toUpperCase();
  const raw=price?.[2]||price?.[3]||'';
  const amount=/^\d+$/.test(raw)?Number(raw):
    /^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(raw)?Number(raw.replace(/\./g,'').replace(',','.')):
    /^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(raw)?Number(raw.replace(/,/g,'')):
    /^\d+[.,]\d{2}$/.test(raw)?Number(raw.replace(',','.')):0;
  const interval=/jährlich|yearly|annual|pro jahr/i.test(text)?12:/monatlich|monthly|pro monat|per month/i.test(text)?1:0;
  return {...row,amount:Number.isFinite(amount)?amount:0,currency:({'€':'EUR','$':'USD','£':'GBP'})[unit]||unit,interval};
}
