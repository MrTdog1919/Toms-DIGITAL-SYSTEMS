// Beta-Feedback, reine Regeln: node tests/beta-feedback-test.mjs   (kein Netz)
import { pruefe, erlaubt, ARTEN, GRENZE_IP_STUNDE, GRENZE_GESAMT_STUNDE } from '../sync/beta-feedback/logic.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const wirft = f => { try { f(); return false; } catch { return true; } };
ok(pruefe({ art: 'fehler', text: ' Geht nicht ', name: 'Max', seite: '#heute', version: 'Beta v0.38.0 (25.12.2026 09:20 UTC)', geraet: 'Android' }).text === 'Geht nicht', 'Gültiges Feedback wird übernommen und getrimmt');
ok(pruefe({ text: 'abc', version: 'Beta v0.100.10 (25.12.2026 09:20 UTC)' }).version === 'Beta v0.100.10 (25.12.2026 09:20 UTC)', 'Versionstext der Freunde-Beta wird nicht gekürzt');
ok(pruefe({ art: 'quatsch', text: 'abc' }).art === 'idee', 'Unbekannte Art wird zu „idee“');
ok(ARTEN.join() === 'fehler,idee,lob,frage', 'Arten: fehler, idee, lob, frage');
ok(wirft(() => pruefe({ text: 'ab' })) && wirft(() => pruefe(null)) && wirft(() => pruefe([])) && wirft(() => pruefe('x')), 'Zu kurz oder kein Objekt wird abgelehnt');
ok(pruefe({ text: 'x'.repeat(5000) }).text.length === 2000, 'Text auf 2.000 Zeichen gekürzt');
ok(pruefe({ text: 'abc', name: 'n'.repeat(200), seite: 's'.repeat(200), version: 'v'.repeat(200), geraet: 'g'.repeat(200) }).name.length === 40, 'Name, Seite, Version, Gerät gekürzt');
const f = pruefe({ text: 'abc', iban: 'DE00', betrag: 12, ip_hash: 'x', id: 1 });
ok(Object.keys(f).sort().join() === 'art,geraet,name,seite,text,version', 'Nur erlaubte Felder (keine fremden wie iban, ip_hash, id)');
ok(!pruefe({ text: 'ab\u0000c\u0007d' }).text.match(/[\u0000-\u0008]/), 'Steuerzeichen entfernt');
ok(erlaubt(0, 0) && erlaubt(GRENZE_IP_STUNDE - 1, 5) && !erlaubt(GRENZE_IP_STUNDE, 5) && !erlaubt(0, GRENZE_GESAMT_STUNDE), 'Rate-Limit: je Absender und insgesamt');
console.log(fails ? `${fails} FEHLER` : 'Beta-Feedback ok');
process.exit(fails ? 1 : 0);
