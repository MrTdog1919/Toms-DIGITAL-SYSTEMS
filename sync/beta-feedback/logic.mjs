// CentPilot Beta-Feedback: reine Regeln (ohne Netz), getrennt von der Funktion, damit sie testbar sind.
export const ARTEN = ['fehler', 'idee', 'lob', 'frage'];
export const GRENZE_IP_STUNDE = 10, GRENZE_GESAMT_STUNDE = 120;
const kurz = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
// Nimmt den Roh-Body und gibt nur die erlaubten, gekürzten Felder zurück, oder wirft einen Fehler mit verständlichem Text.
export function pruefe(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error('Ungültige Anfrage.');
  const text = kurz(b.text, 2000);
  if (text.length < 3) throw new Error('Bitte ein paar Worte schreiben.');
  const art = ARTEN.includes(b.art) ? b.art : 'idee';
  return { art, text, name: kurz(b.name, 40), seite: kurz(b.seite, 60), version: kurz(b.version, 40), geraet: kurz(b.geraet, 20) };
}
// Rate-Limit: je Absender (Hash) und insgesamt pro Stunde. Gibt true zurück, wenn gespeichert werden darf.
export const erlaubt = (nIp, nGesamt) => nIp < GRENZE_IP_STUNDE && nGesamt < GRENZE_GESAMT_STUNDE;
