// Gmail, reine Regeln: node tests/gmail-test.mjs   (kein Netz, keine Zugangsdaten)
import { AUTO_LIMIT, AUTO_QUERY, autoCleanupEligible, seal, unseal, zustand, apiAus, projektNr, parseFrom, okDomain, okId, groupQuery, senderStats, suggestions, batchBody, terminMails, TERMIN_QUERY, SCOPE, MAX_PER_RUN } from '../sync/gmail/logic.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const throws = f => { try { f(); return false; } catch { return true; } };
const S = 'test-geheimnis', t0 = Date.UTC(2026, 11, 14, 12);
const sealed = await seal(S, '1//refresh-beispiel');
ok(sealed.startsWith('m1.') && !sealed.includes('refresh') && await unseal(S, sealed) === '1//refresh-beispiel', 'Token verschlüsselt und wieder lesbar');
let bad = false; try { await unseal('anderes', sealed); } catch { bad = true; } ok(bad, 'falscher Schlüssel: nicht lesbar');
ok(SCOPE.endsWith('gmail.modify') && !SCOPE.includes('mail.google.com'), 'Bereich gmail.modify (kein Vollzugriff, kein endgültiges Löschen)');
ok(zustand(null).connected === false && zustand({ token_enc: 'm1.x', ablauf: null }, t0).connected && zustand({ token_enc: 'm1.x', ablauf: new Date(t0 - 1).toISOString() }, t0).abgelaufen && zustand({ token_enc: '', ablauf: null }, t0).abgelaufen, 'Zustand: aus, verbunden, Frist vorbei, von Google beendet');
ok(apiAus({ error: { errors: [{ reason: 'accessNotConfigured' }] } }) && apiAus({ error: { details: [{ reason: 'SERVICE_DISABLED' }] } }) && !apiAus({ error: { errors: [{ reason: 'insufficientPermissions' }] } }) && !apiAus(null), 'Fehler „Schnittstelle aus“ erkannt');
ok(projektNr('123456789012-abc.apps.googleusercontent.com') === '123456789012' && projektNr('boese?x=1') === '', 'Projektnummer aus der Client-ID');
ok(JSON.stringify(parseFrom('"Shop & Co" <News@Shop.example.de>')) === JSON.stringify({ name: 'Shop & Co', domain: 'shop.example.de' }) && parseFrom('a@b.de').name === 'b.de' && parseFrom('').domain === '', 'Absender: nur Name und Domain');
ok(okDomain('shop.example.de') && !okDomain('a b.de') && !okDomain('x.de OR in:trash') && !okDomain('-x.de') && !okDomain('de'), 'Domain geprüft (keine Such-Operatoren)');
ok(okId('18c3a1b2d4e5f607') && !okId('../x') && !okId('') && !okId(5), 'Mail-ID geprüft');
ok(groupQuery({ art: 'kategorie', kategorie: 'werbung', tage: 30 }).q === 'in:inbox category:promotions older_than:30d -is:starred' && groupQuery({ art: 'absender', domain: 'shop.de' }).q === 'in:inbox from:shop.de -is:starred', 'Gruppe → feste Suche, Markierte bleiben');
ok(throws(() => groupQuery({ art: 'kategorie', kategorie: 'spam' })) && throws(() => groupQuery({ art: 'kategorie', kategorie: 'werbung', tage: 1 })) && throws(() => groupQuery({ art: 'absender', domain: 'x.de OR label:wichtig' })) && throws(() => groupQuery({ art: 'frei', q: 'in:anywhere' })) && throws(() => groupQuery(null)), 'Freie Suchen und Unsinn abgelehnt');
ok(['werbung', 'soziales', 'updates', 'foren'].map(k => groupQuery({ art: 'kategorie', kategorie: k }).q.match(/category:(\w+)/)[1]).join() === 'promotions,social,updates,forums', 'Kategorien mit den Namen, die Gmail kennt');
const stats = senderStats([{ from: 'N <n@shop.de>', unsub: true, unread: true }, { from: 'N <n@shop.de>', unsub: true }, { from: 'N <x@shop.de>', unsub: true }, { from: 'N <y@shop.de>', unsub: true }, { from: 'Oma <o@gmx.de>' }, { from: '' }]);
ok(stats.length === 2 && stats[0].domain === 'shop.de' && stats[0].count === 4 && stats[0].unread === 1 && stats[0].newsletter && !stats[1].newsletter, 'Absender gruppiert, Newsletter erkannt');
const sg = suggestions({ werbung: 120, soziales: 3, updates: 40, foren: 0 }, stats);
ok(sg.length === 3 && sg[0].id === 'm1' && sg[0].gruppe.kategorie === 'werbung' && sg[1].gruppe.kategorie === 'updates' && sg[2].gruppe.domain === 'shop.de' && sg.every(s => !throws(() => groupQuery(s.gruppe)) || false), 'Vorschläge: Kategorien ab 10 Mails, Newsletter ab 4, alle gültig');
const bb = batchBody(['18c3a1b2d4e5f607'], 'Label_1', false), un = batchBody(['18c3a1b2d4e5f607'], 'Label_1', true);
ok(bb.removeLabelIds[0] === 'INBOX' && bb.addLabelIds[0] === 'Label_1' && un.addLabelIds[0] === 'INBOX' && un.removeLabelIds[0] === 'Label_1' && !JSON.stringify([bb, un]).includes('TRASH'), 'Aufräumen = nur Posteingang raus + Label, rückgängig möglich, nie Papierkorb');
ok(throws(() => batchBody([], 'L')) && throws(() => batchBody(Array(MAX_PER_RUN + 1).fill('18c3a1b2d4e5f607'), 'L')) && throws(() => batchBody(['../x'], 'L')) && throws(() => batchBody(['18c3a1b2d4e5f607'], 'a b')), 'Grenzen: höchstens ' + MAX_PER_RUN + ' Mails, nur gültige IDs');
const tm = terminMails([{ from: 'Dr. Weber <praxis@weber-zahn.de>', subject: 'Terminerinnerung Zahnarzt  Freitag', snippet: 'Wir erinnern Sie an Ihren Termin am 18.12. um 15:00 Uhr. ' + 'x'.repeat(400), datum: '2026-12-14' }, { from: 'a@b.de', subject: '', snippet: '' }, ...Array(30).fill({ from: 'x@y.de', subject: 'Hallo', snippet: 'Text' })]);
ok(tm.length === 15 && tm[0].von === 'Dr. Weber' && tm[0].auszug.length === 200 && tm[0].betreff === 'Terminerinnerung Zahnarzt Freitag' && !JSON.stringify(tm).includes('weber-zahn.de'), 'Termin-Mails: höchstens 15, gekürzt, nie volle Adresse, leere fallen weg');
ok(/newer_than:14d/.test(TERMIN_QUERY) && /-category:promotions/.test(TERMIN_QUERY) && !/trash|delete/i.test(TERMIN_QUERY), 'Termin-Suche: feste Abfrage, nur 14 Tage, ohne Werbung');

const old = {id:'18c3a1b2d4e5f607',internalDate:String(t0-61*86400000),labelIds:['INBOX','CATEGORY_PROMOTIONS'],payload:{headers:[{name:'Subject',value:'Sommer-Angebot: Rabatt'},{name:'List-Unsubscribe',value:'<https://example.test/optout>'}]}};
ok(AUTO_LIMIT===25 && /is:read/.test(AUTO_QUERY) && /-is:important/.test(AUTO_QUERY) && /older_than:60d/.test(AUTO_QUERY), 'Auto: fixed bounded query');
ok(autoCleanupEligible(old,t0), 'Auto: eligible old read promotion');
for(const label of ['UNREAD','STARRED','IMPORTANT','Label_42','CATEGORY_UPDATES','TRASH','SPAM','SENT'])ok(!autoCleanupEligible({...old,labelIds:[...old.labelIds,label]},t0),'Auto: protect '+label);
for(const subject of ['Rabatt auf Ihre Rechnung','Sale - order confirmation','Angebot zu Ihrem Vertrag','Newsletter zur Zahlung','Newsletter Termin','Newsletter legal','Newsletter Passwort','Newsletter Steuer','Newsletter Abo','Hallo'])ok(!autoCleanupEligible({...old,payload:{headers:[{name:'Subject',value:subject},old.payload.headers[1]]}},t0),'Auto: protect '+subject);
ok(!autoCleanupEligible({...old,internalDate:String(t0-59*86400000)},t0)&&!autoCleanupEligible({...old,internalDate:null},t0)&&!autoCleanupEligible({...old,payload:{headers:[old.payload.headers[0]]}},t0)&&!autoCleanupEligible({...old,labelIds:['INBOX']},t0), 'Auto: missing metadata, recent or non-promo protected');

console.log(fails ? fails + ' FEHLER' : 'Gmail-Regeln ok'); process.exit(fails ? 1 : 0);
