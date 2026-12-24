// CentPilot Profil-Kern (Dev-Patch 99zi): ein Profil je Gerät/Person. Ohne Oberfläche, ohne Abhängigkeiten, ohne Netz.
// Läuft im Browser (klassisches <script>, globalThis.CPP) und in Node (require) für Tests.
//
// Zweck: Wer die App nutzt, legt beim ersten Start ein eigenes Profil an: Anzeigename (freiwillig), Arbeitsweise, Ziele,
// gewünschte Datenquellen und die Datenschutz-Entscheidungen (Einwilligungen). Alles liegt NUR auf diesem Gerät
// (eigener Speicher-Eintrag je App-Ausgabe), wird nie hochgeladen und nie mit anderen Nutzern geteilt.
// Es gibt keine Standard-Einwilligung: jede Entscheidung ist anfangs „nein“ und wird mit Datum und Textversion gemerkt.
// Export (JSON) und Löschen sind eingebaut. Keine Konten, kein Server, keine Kosten.
(function (root) {
  'use strict';

  const FORMAT = 'centpilot-profil';
  const VERSION = 1;

  const ARTEN = ['ruhig', 'ausgewogen', 'alles'];
  const ZIELE = ['ausgaben', 'impuls', 'sparen', 'schulden', 'tag', 'kochen'];
  const QUELLEN = ['manuell', 'csv', 'bank', 'kalender', 'postfach'];

  // Einwilligungen: Text je Entscheidung, v = Textversion (ändert sich der Text, wird neu gefragt).
  const EINWILLIGUNGEN = Object.freeze({
    logos: { v: 1, titel: 'Firmenlogos zeigen', text: 'Für bekannte Firmen lädt die App das Logo von DuckDuckGo. Gesendet wird nur die Webadresse der Firma (z. B. netflix.com), nie Beträge.' },
    ki: { v: 1, titel: 'KI-Funktionen nutzen', text: 'Fragst du die KI, wird dein Chattext (und, wenn du „Überblick“ einschaltest, eine Zusammenfassung deiner Termine und Ausgaben je Kategorie) an Anthropic (Claude) gesendet. Keine einzelnen Buchungen, keine Kontonummern.' },
    wetter: { v: 1, titel: 'Wetter und Abfahrten anzeigen', text: 'Für das Wetter geht der gewählte Ort (auf etwa 1 km gerundet) an Open-Meteo, für Abfahrten die gewählte Haltestelle an den VBB-Dienst. Kein Konto, keine Finanzdaten.' },
    unterwegs: { v: 1, titel: 'Tankpreise und Wechselkurse laden', text: 'Tippst du auf „Preise in der Nähe“, geht dein Standort (auf etwa 1 km gerundet) mit deinem eigenen Schlüssel an Tankerkönig. Für Wechselkurse fragt die App bei Frankfurter nur die gewählte Währung ab. Von allein wird nichts abgefragt. Keine Finanzdaten.' },
    kalender: { v: 1, titel: 'Google Kalender verbinden', text: 'Termine werden aus deinem Google Kalender gelesen und, wenn du es bestätigst, dorthin geschrieben. Du meldest dich dafür selbst bei Google an.' },
    postfach: { v: 1, titel: 'Postfach (E-Mail) auswerten', text: 'Mails werden auf Rechnungen, Fristen und Termine durchsucht, damit Vorschläge entstehen. Aufräumen oder Eintragen passiert erst, wenn du tippst.' },
    aufgaben: { v: 1, titel: 'Google Tasks verbinden', text: 'Einkaufsliste und Kündigungsfristen gehen als Aufgaben in deine Google Tasks, aber nur, wenn du tippst. Beim Abgleich holt die App die Titel dieser einen Liste zurück. In Google wird nie etwas gelöscht, nur abgehakt.' },
    drive: { v: 1, titel: 'Google Drive verbinden', text: 'Die App legt in deinem Google Drive den Ordner „CentPilot“ an: Sicherungen, verschlüsselt mit deinem Sync-Passwort, und auf Wunsch deine Umsätze als Google Tabelle (die ist nicht verschlüsselt). Die App sieht nur Dateien, die sie selbst angelegt hat.' },
    bank: { v: 1, titel: 'Bankabruf nutzen', text: 'Umsätze holt ein lizenzierter Kontoinformationsdienst (EU) nur lesend. Dein Bank-Passwort sieht CentPilot nie. Freigabe bis 180 Tage, jederzeit trennbar.' },
    sync: { v: 1, titel: 'Geräte synchronisieren', text: 'Deine Einträge werden auf dem Gerät mit deinem Sync-Passwort verschlüsselt und auf einem Server in der EU abgelegt. Der Server sieht nur unlesbare Daten.' },
    feedback: { v: 1, titel: 'Rückmeldung an den Entwickler senden', text: 'Nur der Text, den du selbst schreibst, plus Art, Seite, Version und Gerätetyp. Keine Finanzdaten, kein Name.' },
  });

  const NAME_MAX = 40;
  const iso = ms => new Date(ms).toISOString();

  // ---------- Prüfungen (ohne Netz) ----------
  function nameBereinigen(n) {
    // Steuerzeichen und doppelte Leerzeichen entfernen, kürzen. Leer ist erlaubt (Name ist freiwillig).
    return String(n == null ? '' : n).replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }
  const nurErlaubte = (arr, erlaubt) => Array.from(new Set((Array.isArray(arr) ? arr : []).filter(x => erlaubt.includes(x))));

  // store: { get(k), set(k, v), del(k) } – im Browser localStorage, in Tests ein Objekt
  function realBrowserStore() {
    return {
      get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
      del: k => { try { localStorage.removeItem(k); } catch (e) { } },
    };
  }

  function create(opts) {
    const o = opts || {};
    const prefix = o.prefix || 'moneypilot.v1';
    const store = o.store || realBrowserStore();
    const now = o.now || (() => Date.now());
    const rnd = o.random || (() => Math.random().toString(36).slice(2, 10) + now().toString(36));
    const PK = prefix + '.profil';

    function lesen() {
      let p = null;
      try { p = JSON.parse(store.get(PK) || 'null'); } catch (e) { p = null; }
      if (!p || typeof p !== 'object' || p.format !== FORMAT) return null;
      return normalisieren(p);
    }
    function normalisieren(p) {
      const e = {};
      for (const id of Object.keys(EINWILLIGUNGEN)) {
        const x = p.einwilligungen && p.einwilligungen[id];
        if (x && typeof x === 'object') e[id] = { ja: x.ja === true, zeit: typeof x.zeit === 'string' ? x.zeit : '', v: +x.v || 0 };
      }
      const q = {}; QUELLEN.forEach(k => { q[k] = !!(p.quellen && p.quellen[k]); }); q.manuell = true;
      return {
        format: FORMAT, version: VERSION, id: String(p.id || ''), name: nameBereinigen(p.name),
        art: ARTEN.includes(p.art) ? p.art : '', ziele: nurErlaubte(p.ziele, ZIELE), quellen: q, einwilligungen: e,
        erstellt: typeof p.erstellt === 'string' ? p.erstellt : '', geaendert: typeof p.geaendert === 'string' ? p.geaendert : '',
      };
    }
    function schreiben(p) {
      p.geaendert = iso(now());
      const ok = store.set(PK, JSON.stringify(p));
      return ok !== false;
    }

    const vorhanden = () => !!lesen();

    // Neues Profil. Wirft nicht; ein bestehendes Profil wird NICHT überschrieben (dafür aendern()).
    function anlegen(d) {
      if (vorhanden()) return { ok: false, grund: 'vorhanden' };
      const t = iso(now()), x = d || {};
      const p = normalisieren({ format: FORMAT, id: rnd(), name: x.name, art: x.art, ziele: x.ziele, quellen: x.quellen, einwilligungen: {}, erstellt: t });
      if (!schreiben(p)) return { ok: false, grund: 'speicher' };
      if (x.einwilligungen) setzeEinwilligungen(x.einwilligungen);
      return { ok: true, profil: lesen() };
    }
    function aendern(d) {
      const p = lesen(); if (!p) return { ok: false, grund: 'kein-profil' };
      const x = d || {};
      if ('name' in x) p.name = nameBereinigen(x.name);
      if ('art' in x && ARTEN.includes(x.art)) p.art = x.art;
      if ('ziele' in x) p.ziele = nurErlaubte(x.ziele, ZIELE);
      if ('quellen' in x) QUELLEN.forEach(k => { if (k !== 'manuell' && k in (x.quellen || {})) p.quellen[k] = !!x.quellen[k]; });
      if (!schreiben(p)) return { ok: false, grund: 'speicher' };
      return { ok: true, profil: lesen() };
    }
    function setzeEinwilligung(id, ja) {
      if (!EINWILLIGUNGEN[id]) return { ok: false, grund: 'unbekannt' };
      const p = lesen(); if (!p) return { ok: false, grund: 'kein-profil' };
      p.einwilligungen[id] = { ja: ja === true, zeit: iso(now()), v: EINWILLIGUNGEN[id].v };
      if (!schreiben(p)) return { ok: false, grund: 'speicher' };
      return { ok: true };
    }
    function setzeEinwilligungen(map) {
      const r = [];
      for (const id of Object.keys(map || {})) r.push(setzeEinwilligung(id, map[id]).ok);
      return r.every(Boolean);
    }
    // Gilt nur, wenn ausdrücklich zugestimmt UND der Text seither unverändert ist
    function erlaubt(id) {
      const p = lesen(); const e = p && p.einwilligungen[id];
      return !!(e && e.ja && EINWILLIGUNGEN[id] && e.v === EINWILLIGUNGEN[id].v);
    }
    // Entscheidungen, zu denen noch nichts gesagt wurde oder deren Text sich geändert hat
    function offen() {
      const p = lesen(); if (!p) return Object.keys(EINWILLIGUNGEN);
      return Object.keys(EINWILLIGUNGEN).filter(id => { const e = p.einwilligungen[id]; return !e || e.v !== EINWILLIGUNGEN[id].v; });
    }
    // Export: das Profil als Objekt (Download als .json macht die Oberfläche). Enthält nur Profildaten, keine Finanzdaten, keine Schlüssel.
    function exportieren() {
      const p = lesen(); if (!p) return null;
      return { format: FORMAT + '-export', version: VERSION, exportiert: iso(now()), profil: p, hinweis: 'Dieses Profil liegt nur auf deinem Gerät. Es enthält keine Umsätze, Passwörter oder Schlüssel.' };
    }
    // Aus einem Export wiederherstellen (z. B. neues Gerät). Prüft das Format, übernimmt nur bekannte Felder.
    function importieren(obj) {
      const p = obj && obj.profil;
      if (!obj || obj.format !== FORMAT + '-export' || !p || p.format !== FORMAT) return { ok: false, grund: 'format' };
      const n = normalisieren(p); n.id = n.id || rnd();
      if (!schreiben(n)) return { ok: false, grund: 'speicher' };
      return { ok: true, profil: lesen() };
    }
    function loeschen() { store.del(PK); return !lesen(); }

    return { lesen, vorhanden, anlegen, aendern, setzeEinwilligung, setzeEinwilligungen, erlaubt, offen, exportieren, importieren, loeschen, key: PK };
  }

  const api = { create, nameBereinigen, EINWILLIGUNGEN, ARTEN, ZIELE, QUELLEN, FORMAT, VERSION, NAME_MAX };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPP = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
