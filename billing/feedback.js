// CentPilot Feedback-Kern: freiwillige, anonyme Rückmeldung (Business Engine, Maßnahme 2).
// Läuft im Browser (klassisches <script>, globalThis.CPF) und in Node (require) für Tests. Keine Abhängigkeiten.
//
// Datenschutz-Grundsätze (im Test geprüft):
//  - Nur wenn die Person selbst auf „Senden“ tippt. Nie automatisch, kein Tracking, keine Messung im Hintergrund.
//  - Gesendet werden NUR: Art, Text, App-Version, Stand (Dev/Live/Beta). Keine Kennung, kein Konto, keine Finanzdaten.
//  - Im Text werden E-Mail-Adressen, IBAN, Telefon- und lange Zahlenfolgen vor dem Senden unkenntlich gemacht.
//  - Antwortadresse nur, wenn die Person sie freiwillig einträgt.
//
// Status: Entwurf. Standardmäßig AUS (kein Server eingetragen). Einschalten nur mit Toms Freigabe:
// CONFIG.url + CONFIG.key (öffentlicher „publishable“ Schlüssel) im Projekt „centpilot-prod“ eintragen.
(function (root) {
  'use strict';

  const CONFIG = Object.freeze({ url: '', key: '' }); // leer = aus
  const ARTEN = Object.freeze({ idee: 'Idee', fehler: 'Fehler', frage: 'Frage', lob: 'Lob', preis: 'Preis / Kaufen' });
  const MAX = 1000;
  const MIN_ABSTAND = 30 * 1000; // ms zwischen zwei Sendungen (gegen Doppeltippen)

  const cfg = () => {
    const c = root.CPF_CONFIG || CONFIG; // CPF_CONFIG nur für Tests
    return c && c.url && c.key ? { url: String(c.url).replace(/\/+$/, ''), key: String(c.key) } : null;
  };
  const enabled = () => !!cfg();

  // Persönliches unkenntlich machen. Reihenfolge wichtig: erst IBAN, dann E-Mail, dann Zahlenfolgen.
  function bereinigen(text) {
    let t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    t = t.replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/gi, '[IBAN entfernt]');
    t = t.replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}/g, '[E-Mail entfernt]');
    t = t.replace(/(?:\+|00)?\d[\d\s\/().-]{7,}\d/g, m => (m.replace(/\D/g, '').length >= 8 ? '[Nummer entfernt]' : m));
    return t.slice(0, MAX);
  }

  function pruefen(art, text) {
    if (!Object.prototype.hasOwnProperty.call(ARTEN, art)) return 'Bitte eine Art wählen.';
    if (bereinigen(text).length < 5) return 'Bitte ein paar Worte mehr schreiben (mindestens 5 Zeichen).';
    return '';
  }

  // Genau diese vier Felder verlassen das Gerät – nichts sonst.
  function paket(art, text, info) {
    const i = info || {};
    return {
      art,
      text: bereinigen(text),
      version: String(i.version || '').slice(0, 40),
      stand: ['dev', 'live', 'beta'].includes(i.stand) ? i.stand : 'dev',
    };
  }

  function create(opts) {
    const o = opts || {};
    const net = o.fetch || ((...a) => root.fetch(...a));
    const now = o.now || (() => Date.now());
    let zuletzt = 0;
    return {
      enabled,
      async senden(art, text, info) {
        if (!enabled()) return { ok: false, error: 'Feedback-Senden ist noch nicht eingeschaltet.' };
        const p = pruefen(art, text); if (p) return { ok: false, error: p };
        if (now() - zuletzt < MIN_ABSTAND) return { ok: false, error: 'Bitte einen Moment warten, bevor du noch etwas sendest.' };
        const c = cfg(); let r;
        try {
          r = await net(c.url + '/functions/v1/feedback', {
            method: 'POST',
            headers: { 'content-type': 'application/json', apikey: c.key, authorization: 'Bearer ' + c.key },
            body: JSON.stringify(paket(art, text, info)),
            credentials: 'omit', referrerPolicy: 'no-referrer',
          });
        } catch (e) { return { ok: false, error: 'Keine Verbindung. Bitte Internet prüfen.' }; }
        if (r.status === 429) return { ok: false, error: 'Heute sind schon viele Rückmeldungen eingegangen. Bitte morgen noch einmal.' };
        if (!r.ok) return { ok: false, error: 'Das hat nicht geklappt. Bitte später noch einmal.' };
        zuletzt = now();
        return { ok: true, info: 'Danke! Deine Rückmeldung ist angekommen.' };
      },
    };
  }

  // Textfassung zum Kopieren, falls Senden aus ist (Testpersonen schicken den Text selbst an Tom).
  function kopierText(art, text, info) {
    const p = paket(art, text, info);
    return `CentPilot-Rückmeldung (${ARTEN[p.art] || p.art}, ${p.stand} ${p.version})\n${p.text}`;
  }

  const CPF = { CONFIG, ARTEN, MAX, enabled, bereinigen, pruefen, paket, kopierText, create };
  root.CPF = CPF;
  if (typeof module !== 'undefined' && module.exports) module.exports = CPF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
