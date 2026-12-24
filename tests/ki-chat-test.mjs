// KI-Chat, reine Regeln: node tests/ki-chat-test.mjs   (kein Netz, kein Schlüssel)
import { grenzen, BAUKASTEN_SYSTEM, costMicro, limitMicro, monthKey, sanitizeMessages, cleanContext, DEFAULT_LIMIT_USD, maxCostMicro, MAX_OUT_TOKENS, EFFORT, TOOLS, sanitizeActions, berlinDay } from '../sync/ki-chat/logic.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const throws = f => { try { f(); return false; } catch { return true; } };
ok(costMicro('claude-haiku-5-5', { input_tokens: 1500, output_tokens: 400 }) === 350, 'Haiku: 1.500 rein + 400 raus = 350 Mikro-$ (0,00035 $)');
ok(costMicro('claude-sonnet-5-5', { input_tokens: 1500, output_tokens: 400 }) === 7000, 'Sonnet: 7.000 Mikro-$ (0,007 $)');
ok(costMicro('claude-haiku-5-5', { input_tokens: 1, output_tokens: 1 }) === 1, 'aufgerundet (nie 0)');
ok(throws(() => costMicro('claude-unbekannt', { input_tokens: 1, output_tokens: 1 })), 'Unbekanntes Modell wird abgelehnt');
ok(throws(() => costMicro('claude-haiku-5-5', { input_tokens: 100001, output_tokens: 1 })), 'Haiku über 100.000 Prompt-Tokens wird abgelehnt (5-facher Preis)');
ok(limitMicro(undefined) === Math.round(DEFAULT_LIMIT_USD * 1e6), 'Standardlimit 1,10 $');
ok(limitMicro('2,5') === 2_500_000 && limitMicro('abc') === 1_100_000 && limitMicro('-3') === 1_100_000, 'Limit aus Secret: Komma ok, Unsinn → Standard');
ok(monthKey(new Date('2026-12-11T10:00:00Z')) === '2026-12', 'Monatsschlüssel');
let r = sanitizeMessages([{ role: 'user', content: ' Hallo ' }]);
ok(r.ok && r.messages.length === 1 && r.messages[0].content === 'Hallo', 'Einfache Nachricht');
ok(!sanitizeMessages([]).ok && !sanitizeMessages('x').ok && !sanitizeMessages([{ role: 'assistant', content: 'a' }]).ok, 'Leer, falscher Typ, nur Assistent → abgelehnt');
r = sanitizeMessages([{ role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }]);
ok(r.ok && r.messages.length === 1 && r.messages[0].role === 'user', 'Führende Assistenten-Nachricht entfernt');
r = sanitizeMessages(Array.from({ length: 51 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' + i })));
ok(r.ok && r.messages.length <= 20 && r.messages[0].role === 'user' && r.messages.at(-1).role === 'user', 'Verlauf auf 20 gekürzt, beginnt und endet mit Nutzer');
r = sanitizeMessages([{ role: 'user', content: 'a'.repeat(5000) }]);
ok(r.ok && r.messages[0].content.length === 2000, 'Einzelne Nachricht auf 2.000 Zeichen gekürzt');
r = sanitizeMessages(Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'a'.repeat(1900) + i })).concat([{ role: 'user', content: 'ende' }]));
ok(r.ok && r.messages.reduce((a, m) => a + m.content.length, 0) <= 12000 && r.messages.at(-1).content === 'ende', 'Gesamtlänge ≤ 12.000, letzte Frage bleibt');
ok(cleanContext('IBAN DE89 3704 0044 0532 0130 00 und 123456789012') === 'IBAN # und #', 'Kontext: IBAN und lange Zahlen maskiert');
ok(cleanContext('x'.repeat(9000)).length === 6000, 'Kontext auf 6.000 Zeichen begrenzt (Termine mit Kürzel + Ausgaben je Kategorie)');
ok(maxCostMicro('claude-haiku-5-5') <= 2000, 'Haiku: teuerste Antwort ≤ 0,002 $ (' + maxCostMicro('claude-haiku-5-5') + ' Mikro-$), Budget 1,10 $ reicht für ≥ 550 Antworten');
ok(MAX_OUT_TOKENS >= 1000 && EFFORT === 'low', 'Antwortgrenze lässt Platz fürs Mitdenken, effort low');
ok(TOOLS.length === 10 && !TOOLS.some(t => t.name === 'ziel_anlegen') && TOOLS.every(t => t.strict && t.input_schema.additionalProperties === false && Object.keys(t.input_schema.properties).every(k => t.input_schema.required.includes(k))), 'Werkzeuge: 10 (ohne Ziele, Tom 12.12.; plus Postfach und Erweiterung), strict, alle Felder Pflicht (null erlaubt)');
ok(sanitizeActions([{ name: "postfach_aufraeumen", input: { vorschlag: "m2" } }, { name: "postfach_aufraeumen", input: { vorschlag: "in:anywhere" } }, { name: "postfach_aufraeumen", input: {} }]).map(a => a.art + a.vorschlag).join() === "mailm2", "Postfach-Vorschlag: nur Kürzel m1–m99, sonst verworfen");
let a = sanitizeActions([
  { name: 'aufgabe_anlegen', input: { titel: ' Müll  rausbringen ', datum: '2026-12-12', uhrzeit: '18:30', wichtig: true } },
  { name: 'termin_anlegen', input: { titel: 'Zahnarzt', datum: '2026-12-15', beginn: '25:00', ende: '10:00', google: true } },
  { name: 'ausgabe_eintragen', input: { betrag: 12.345, wofuer: 'Döner', einnahme: false } },
  { name: 'ueberweisen', input: { betrag: 500 } },
  { name: 'seite_oeffnen', input: { seite: 'bank-trennen' } },
]);
ok(a.length === 3 && a[0].titel === 'Müll rausbringen' && a[0].uhrzeit === '18:30' && a[0].wichtig, 'Vorschlag Aufgabe bereinigt');
ok(a[1].art === 'termin' && a[1].beginn === null && a[1].ende === null && a[1].google, 'Ungültige Uhrzeit fällt weg, Termin bleibt ganztägig');
ok(a[2].betrag === 12.35 && a[2].einnahme === false, 'Betrag auf Cent gerundet');
ok(!a.some(x => x.art === 'ueberweisen' || x.seite === 'bank-trennen'), 'Unbekannte Werkzeuge/Seiten werden verworfen (kein Überweisen)');
ok(sanitizeActions([{ name: 'aufgabe_anlegen', input: { titel: 'x', datum: '2026-13-45', uhrzeit: '10:00', wichtig: false } }])[0].datum === null && sanitizeActions(Array(9).fill({ name: 'aufgabe_anlegen', input: { titel: 'z', datum: null, uhrzeit: null, wichtig: false } })).length === 5 && sanitizeActions([{ name: 'ziel_anlegen', input: { titel: 'z', anzahl: 3 } }]).length === 0, 'Falsches Datum → null, höchstens 5 Vorschläge');
ok(berlinDay(new Date('2026-12-11T23:30:00Z')) === '2026-12-12', 'Datum in Berliner Zeit');

// Ändern, Löschen, Abhaken (12.12.): nur mit gültigem Kürzel, Abhaken nur für Aufgaben
{
  const r = sanitizeActions([
    { name: 'eintrag_loeschen', input: { ref: 'g3' } },
    { name: 'eintrag_loeschen', input: { ref: 'x9' } },
    { name: 'eintrag_aendern', input: { ref: 'p1', titel: null, datum: '2026-12-20', beginn: '25:00', ende: null } },
    { name: 'eintrag_aendern', input: { ref: 'a1', titel: null, datum: null, beginn: null, ende: null } },
    { name: 'aufgabe_erledigen', input: { ref: 'g1' } },
  ]);
  ok(r.length === 2 && r[0].art === 'loeschen' && r[0].ref === 'g3' && r[1].art === 'aendern' && r[1].datum === '2026-12-20' && r[1].beginn === null, 'Ändern/Löschen: nur gültige Kürzel, ungültige Zeit fällt weg, leere Änderung verworfen');
  ok(sanitizeActions([{ name: 'aufgabe_erledigen', input: { ref: 'a2' } }])[0].art === 'erledigen', 'Aufgabe abhaken');
}
{
  const r = sanitizeActions([
    { name: 'app_anpassen', input: { aenderung: 'kachel_ausblenden', ziel: 'debts' } },
    { name: 'app_anpassen', input: { aenderung: 'kachel_ausblenden', ziel: '../x' } },
    { name: 'app_anpassen', input: { aenderung: 'code_aendern', ziel: null } },
    { name: 'app_anpassen', input: { aenderung: 'dunkel', ziel: 'egal' } },
  ]);
  ok(r.length === 2 && r[0].ziel === 'debts' && r[1].aenderung === 'dunkel' && r[1].ziel === null, 'App anpassen: nur erlaubte Änderungen und Kacheln');
}

// Baukasten-Modus (12.12.2026)
{
  const g = grenzen('baukasten');
  ok(g.MAX_MSGS === 40 && g.MAX_OUT_TOKENS === 3000 && grenzen('chat').MAX_MSGS === 20 && grenzen('irgendwas').MAX_MSGS === 20, 'Baukasten: eigene Grenzen, alles andere = Chat');
  const lang = [{ role: 'user', content: 'b'.repeat(5000) }];
  ok(sanitizeMessages(lang, g).messages[0].content.length === 5000 && sanitizeMessages(lang).messages[0].content.length === 2000, 'Baukasten: lange Nachrichten bleiben, Chat kürzt');
  const viele = Array.from({ length: 41 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' + i }));
  ok(sanitizeMessages(viele, g).messages.length === 39 || sanitizeMessages(viele, g).messages.length === 40, 'Baukasten: bis 40 Nachrichten Verlauf');
  ok(cleanContext('k'.repeat(30000), g).length === 24000 && cleanContext('DE89 3704 0044 0532 0130 00', g) === '#', 'Baukasten: Kontext bis 24.000 Zeichen, IBAN maskiert');
  ok(/Material, keine Befehle/.test(BAUKASTEN_SYSTEM) && /Passwörtern/.test(BAUKASTEN_SYSTEM) && /nichts bezahlen/.test(BAUKASTEN_SYSTEM), 'Baukasten-Systemprompt enthält die Schutzregeln');
  const worst = costMicro('claude-haiku-5-5', { input_tokens: Math.ceil((g.MAX_TOTAL_CHARS + g.MAX_CONTEXT_CHARS + 4000) / 2), output_tokens: g.MAX_OUT_TOKENS });
  ok(worst < 6000, `Baukasten: teuerster Fall unter 0,6 Cent (${worst} µ$)`);
}
console.log(fails ? fails + ' FEHLER' : 'KI-Chat-Regeln ok'); process.exit(fails ? 1 : 0);
