// Google Kalender, reine Regeln: node tests/gcal-test.mjs   (kein Netz, keine Zugangsdaten)
import { makeState, checkState, seal, unseal, slimEvent, newEventBody, range, authUrl, eventId, SCOPE, STATE_MAX_AGE_MS } from '../sync/gcal/logic.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const throws = f => { try { f(); return false; } catch { return true; } };
const S = 'test-geheimnis', t0 = Date.UTC(2026, 11, 11, 12);
const st = await makeState(S, t0);
ok(await checkState(S, st, t0 + 1000), 'state: gültig');
ok(!(await checkState(S, st, t0 + STATE_MAX_AGE_MS + 1)), 'state: nach 10 Minuten abgelaufen');
ok(!(await checkState('anderes', st, t0 + 1000)), 'state: fremder Schlüssel abgelehnt');
ok(!(await checkState(S, st.replace(/^./, c => c === 'A' ? 'B' : 'A'), t0 + 1000)) && !(await checkState(S, 'kaputt', t0)), 'state: verändert/kaputt abgelehnt');
const sealed = await seal(S, '1//refresh-beispiel');
ok(sealed.startsWith('g1.') && !sealed.includes('refresh') && await unseal(S, sealed) === '1//refresh-beispiel', 'Token verschlüsselt und wieder lesbar');
let bad = false; try { await unseal('anderes', sealed); } catch { bad = true; } ok(bad, 'Token mit falschem Schlüssel nicht lesbar');
const u = new URL(authUrl('cid', 'https://x.supabase.co/functions/v1/gcal', 'st'));
ok(u.searchParams.get('scope') === SCOPE && u.searchParams.get('access_type') === 'offline' && u.searchParams.get('prompt') === 'consent', 'Anmelde-Link: nur Termine, dauerhaft, mit Zustimmung');
ok(JSON.stringify(slimEvent({ id: 'a', summary: ' Zahnarzt ', start: { dateTime: '2026-12-15T09:30:00Z' }, end: { dateTime: '2026-12-15T10:15:00Z' }, attendees: [{ email: 'x@y' }], description: 'geheim' }))
  === JSON.stringify({ id: 'a', title: 'Zahnarzt', date: '2026-12-15', start: '10:30', end: '11:15', allDay: false }), 'Termin: Berliner Zeit, ohne Teilnehmer/Beschreibung');
ok(slimEvent({ id: 'b', summary: 'Urlaub', start: { date: '2026-12-24' }, end: { date: '2026-12-27' } }).allDay && slimEvent({ status: 'cancelled' }) === null, 'Ganztägig erkannt, abgesagt fällt weg');
ok(JSON.stringify(newEventBody({ title: 'Friseur', date: '2026-12-18', start: '15:00', end: null })) === JSON.stringify({ summary: 'Friseur', start: { dateTime: '2026-12-18T15:00:00', timeZone: 'Europe/Berlin' }, end: { dateTime: '2026-12-18T16:00:00', timeZone: 'Europe/Berlin' } }), 'Neuer Termin: ohne Ende = 1 Stunde');
ok(newEventBody({ title: 'Geburtstag', date: '2026-12-31', start: null }).end.date === '2027-01-01', 'Ganztägig: Ende am Folgetag');
ok(throws(() => newEventBody({ title: '', date: '2026-12-18' })) && throws(() => newEventBody({ title: 'x', date: '18.12.' })) && throws(() => newEventBody({ title: 'x', date: '2026-12-18', start: '25:00' })), 'Ungültige Eingaben abgelehnt');
ok(range('2026-12-11', '2026-12-12').timeMin === '2026-12-10T00:00:00.000Z' && throws(() => range('2026-12-11', '2027-03-01')) && throws(() => range('2026-12-12', '2026-12-11')), 'Zeitraum geprüft (max. 62 Tage)');
ok(eventId('abc_20261213T140000Z') === 'abc_20261213T140000Z' && throws(() => eventId('../calendars')) && throws(() => eventId('')) && throws(() => eventId(5)), 'Termin-ID geprüft (kein Pfad-Trick)');
console.log(fails ? fails + ' FEHLER' : 'Google-Kalender-Regeln ok'); process.exit(fails ? 1 : 0);
