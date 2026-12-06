// Lizenz-Kern + Stripe-Übersetzung (ohne Browser, ohne Netz, ohne echtes Stripe): node tests/billing-test.js
// Spielt die 15 Szenarien aus dem Monetarisierungs-Auftrag mit einem Speicher im Arbeitsspeicher durch.
// Nachgebildet: Server-Datenbank (Map/Set), Geräte (je eigener Token-Speicher), Stripe-Ereignisse. Keine echten Käufe.
const CPL = require('../billing/license.js');
const CPS = require('../billing/stripe.js');
const { webcrypto } = require('node:crypto');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const DAY = 86400000;
const T0 = Date.parse('2027-01-15T10:00:00Z');

(async () => {
  const kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const PRIV = await webcrypto.subtle.exportKey('jwk', kp.privateKey), PUB = await webcrypto.subtle.exportKey('jwk', kp.publicKey);
  const newDb = () => ({ events: new Set(), purchases: new Map() });
  // „Server“: Anmeldung → Lizenz ausrechnen → signierten Token ausgeben (wie Edge Function license/me)
  const me = async (db, user, now) => { const e = CPL.effective(CPL.purchasesOf(db, user), now); return { e, token: await CPL.signToken({ sub: user, status: e.status, product: e.product, until: e.until }, PRIV, now) }; };
  const ev = (id, type, ref, user, product, at, expires_at) => ({ id, provider: 'stripe', type, ref, user, product, at, expires_at });

  // ---- Flags: Standard = alles aus, nichts gesperrt ----
  ok(CPL.getFlags().MONETIZATION_ENABLED === false && CPL.getFlags().PREMIUM_ENABLED === false && CPL.getFlags().BETA_MODE === true, 'Standard-Flags: Monetarisierung aus, Premium aus, Beta an');
  ok(Object.keys(CPL.FEATURES).every(f => CPL.can(f, null, 99)), 'Flags aus: jede Funktion frei (auch ohne Lizenz, auch über Grenze)');
  CPL.setFlags({ PREMIUM_ENABLED: true }); // BETA_MODE bleibt true
  ok(CPL.can('csv_export', null) === true, 'BETA_MODE=true hebelt PREMIUM_ENABLED aus (niemand wird gesperrt)');
  CPL.setFlags({ PREMIUM_ENABLED: true, BETA_MODE: false, MONETIZATION_ENABLED: true });

  // ---- Katalog ----
  const price = id => CPL.product(id).price_cents;
  ok(price('cp_free') === 0 && price('cp_plus_monthly') === 299 && price('cp_plus_yearly') === 2499 && price('cp_lifetime') === 4999, 'Katalog: 0,00 / 2,99 / 24,99 / 49,99 €');
  ok(CPL.fmt(299) === '2,99 €', 'Preisformat deutsch');

  // 1. Neuer Nutzer = Free
  let db = newDb();
  let r = await me(db, 'u1', T0);
  ok(r.e.status === 'FREE' && !r.e.plus, '1 Neuer Nutzer erhält automatisch Free');
  let lic = await CPL.verifyToken(r.token, PUB, T0);
  ok(lic && lic.status === 'FREE' && !CPL.can('csv_export', lic) && CPL.can('goals_unlimited', lic, 0) && !CPL.can('goals_unlimited', lic, 1), '1 Free: Grenzen greifen nur mit PREMIUM_ENABLED (1 Sparziel frei, Export Plus)');

  // 2. Plus monatlich
  ok(CPL.applyEvent(db, ev('e1', 'purchase', 'sub_m', 'u1', 'cp_plus_monthly', T0, T0 + 31 * DAY)).ok, '2 Kauf Plus monatlich verarbeitet');
  r = await me(db, 'u1', T0 + DAY); lic = await CPL.verifyToken(r.token, PUB, T0 + DAY);
  ok(r.e.status === 'PLUS_MONTHLY' && CPL.can('csv_export', lic), '2 Plus monatlich: Status PLUS_MONTHLY, Plus-Funktionen frei');

  // 3. Plus jährlich
  const db3 = newDb();
  CPL.applyEvent(db3, ev('e2', 'purchase', 'sub_y', 'u3', 'cp_plus_yearly', T0, T0 + 365 * DAY));
  ok(CPL.effective(CPL.purchasesOf(db3, 'u3'), T0 + 200 * DAY).status === 'PLUS_YEARLY', '3 Plus jährlich: nach 200 Tagen noch PLUS_YEARLY');

  // 4. Lifetime
  const db4 = newDb();
  CPL.applyEvent(db4, ev('e3', 'purchase', 'pi_life', 'u4', 'cp_lifetime', T0));
  const e4 = CPL.effective(CPL.purchasesOf(db4, 'u4'), T0 + 3650 * DAY);
  ok(e4.status === 'LIFETIME' && e4.plus && e4.until === null, '4 Lifetime: nach 10 Jahren noch LIFETIME, ohne Ablauf');
  CPL.applyEvent(db4, ev('e3b', 'expire', 'pi_life', 'u4', null, T0 + DAY));
  ok(CPL.effective(CPL.purchasesOf(db4, 'u4'), T0 + 2 * DAY).status === 'EXPIRED', '4 (Gegenprobe) Lifetime nur durch Ablauf-/Erstattungs-Ereignis weg');

  // 5. Kündigung: läuft bis Periodenende
  CPL.applyEvent(db, ev('e4', 'cancel', 'sub_m', 'u1', null, T0 + 2 * DAY));
  r = await me(db, 'u1', T0 + 3 * DAY);
  ok(r.e.status === 'CANCELLED' && r.e.plus && r.e.until === T0 + 31 * DAY, '5 Kündigung: CANCELLED, Plus bis Laufzeitende');
  CPL.applyEvent(db, ev('e4b', 'uncancel', 'sub_m', 'u1', null, T0 + 4 * DAY));
  ok(CPL.effective(CPL.purchasesOf(db, 'u1'), T0 + 5 * DAY).status === 'PLUS_MONTHLY', '5 Kündigung zurückgenommen: wieder PLUS_MONTHLY');
  CPL.applyEvent(db, ev('e4c', 'cancel', 'sub_m', 'u1', null, T0 + 6 * DAY));

  // 6. Ablauf
  ok(CPL.effective(CPL.purchasesOf(db, 'u1'), T0 + 32 * DAY).status === 'EXPIRED', '6 Abo abgelaufen (Zeit): EXPIRED, kein Plus');
  CPL.applyEvent(db, ev('e5', 'expire', 'sub_m', 'u1', null, T0 + 31 * DAY));
  r = await me(db, 'u1', T0 + 32 * DAY); lic = await CPL.verifyToken(r.token, PUB, T0 + 32 * DAY);
  ok(r.e.status === 'EXPIRED' && !CPL.can('csv_export', lic) && CPL.label(lic).text.includes('Daten bleiben'), '6 Ablauf-Ereignis: EXPIRED, Hinweis „Daten bleiben erhalten“');

  // 7. Zahlung fehlgeschlagen → Kulanz → Free / bzw. Zahlung nachgeholt
  const db7 = newDb();
  CPL.applyEvent(db7, ev('f1', 'purchase', 'sub_f', 'u7', 'cp_plus_monthly', T0, T0 + 30 * DAY));
  CPL.applyEvent(db7, ev('f2', 'payment_failed', 'sub_f', 'u7', null, T0 + 30 * DAY));
  let e7 = CPL.effective(CPL.purchasesOf(db7, 'u7'), T0 + 33 * DAY);
  ok(e7.status === 'PAYMENT_PENDING' && e7.plus, '7 Zahlung fehlgeschlagen: PAYMENT_PENDING, Plus während Kulanz (7 Tage)');
  ok(!CPL.effective(CPL.purchasesOf(db7, 'u7'), T0 + 38 * DAY).plus, '7 Nach Kulanz ohne Zahlung: kein Plus');
  CPL.applyEvent(db7, ev('f3', 'recover', 'sub_f', 'u7', null, T0 + 34 * DAY, T0 + 60 * DAY));
  ok(CPL.effective(CPL.purchasesOf(db7, 'u7'), T0 + 40 * DAY).status === 'PLUS_MONTHLY', '7 Zahlung nachgeholt: wieder PLUS_MONTHLY');

  // 8. Erstattung → sofort weg, auch Lifetime; späte Verlängerung macht es nicht rückgängig
  const db8 = newDb();
  CPL.applyEvent(db8, ev('g1', 'purchase', 'pi_8', 'u8', 'cp_lifetime', T0));
  CPL.applyEvent(db8, ev('g2', 'refund', 'pi_8', null, null, T0 + DAY));
  ok(CPL.effective(CPL.purchasesOf(db8, 'u8'), T0 + 2 * DAY).status === 'REFUNDED', '8 Erstattung Lifetime: REFUNDED, kein Plus');
  CPL.applyEvent(db8, ev('g3', 'renew', 'pi_8', 'u8', null, T0 + 3 * DAY));
  ok(CPL.effective(CPL.purchasesOf(db8, 'u8'), T0 + 4 * DAY).status === 'REFUNDED', '8 Erstattet bleibt erstattet (spätes Ereignis ändert nichts)');

  // 9–11. Gerätewechsel, Neuinstallation, Wiederherstellen: Lizenz hängt am Konto, nicht am Gerät
  const db9 = newDb();
  CPL.applyEvent(db9, ev('h1', 'purchase', 'sub_9', 'u9', 'cp_plus_yearly', T0, T0 + 365 * DAY));
  const geraetA = { token: (await me(db9, 'u9', T0)).token };
  const geraetB = { token: null }; // neues Gerät / neu installiert: kein lokaler Token
  ok(await CPL.verifyToken(geraetB.token, PUB, T0) === null, '9 Neues Gerät ohne Anmeldung: kein Plus (nichts lokal)');
  geraetB.token = (await me(db9, 'u9', T0 + DAY)).token; // Anmeldung mit gleichem Konto
  ok((await CPL.verifyToken(geraetB.token, PUB, T0 + DAY)).status === 'PLUS_YEARLY', '9 Gerätewechsel: nach Anmeldung PLUS_YEARLY, keine neue Zahlung');
  ok(db9.purchases.size === 1, '10 Neuinstallation: kein zweiter Kauf angelegt');
  ok(CPL.applyEvent(db9, ev('h1', 'purchase', 'sub_9', 'u9', 'cp_plus_yearly', T0, T0 + 365 * DAY)).duplicate === true, '11 Kauf wiederherstellen: gleiches Ereignis nochmal = erkannt, nicht doppelt');
  ok(CPL.applyEvent(db9, ev('h9', 'purchase', 'sub_9', 'fremd', 'cp_plus_yearly', T0)).ok === false, '11 Fremdes Konto kann denselben Kauf nicht übernehmen');
  ok((await CPL.verifyToken(geraetA.token, PUB, T0 + DAY)).status === 'PLUS_YEARLY', '9 Altes Gerät bleibt gültig');

  // 12. iOS + Android mit gleichem Konto (Store-Ereignisse in gleichem Format)
  const db12 = newDb();
  CPL.applyEvent(db12, { id: 'a1', provider: 'apple', type: 'purchase', ref: '2000000123', user: 'u12', product: 'cp_plus_monthly', at: T0, expires_at: T0 + 30 * DAY });
  ok(CPL.effective(CPL.purchasesOf(db12, 'u12'), T0 + DAY).status === 'PLUS_MONTHLY', '12 Kauf auf iOS gilt nach Anmeldung auch auf Android (gleiches Konto)');
  CPL.applyEvent(db12, { id: 'g1', provider: 'google', type: 'purchase', ref: 'GPA.1', user: 'u12', product: 'cp_lifetime', at: T0 + 2 * DAY });
  ok(CPL.effective(CPL.purchasesOf(db12, 'u12'), T0 + 3 * DAY).status === 'LIFETIME', '12 Lifetime schlägt laufendes Abo (plattformübergreifend)');

  // 13. Premiumstatus wird synchronisiert: Änderung am Server → nächster Abruf zeigt neuen Status
  const before = (await me(db, 'u1', T0 + 40 * DAY)).e.status;
  CPL.applyEvent(db, ev('e9', 'purchase', 'sub_m2', 'u1', 'cp_plus_monthly', T0 + 41 * DAY, T0 + 72 * DAY));
  ok(before === 'EXPIRED' && (await me(db, 'u1', T0 + 42 * DAY)).e.status === 'PLUS_MONTHLY', '13 Statusänderung kommt beim nächsten Abruf auf allen Geräten an');

  // 14. Offline: Token gilt 30 Tage ohne Netz, danach Free (ohne Datenverlust)
  const off = (await me(db9, 'u9', T0)).token;
  ok((await CPL.verifyToken(off, PUB, T0 + 29 * DAY)).status === 'PLUS_YEARLY', '14 Offline: Token nach 29 Tagen noch gültig');
  ok(await CPL.verifyToken(off, PUB, T0 + 31 * DAY) === null, '14 Offline: nach 30 Tagen ungültig → App fällt auf Free zurück');
  const db14 = newDb(); CPL.applyEvent(db14, ev('k1', 'purchase', 'sub_k', 'u14', 'cp_plus_monthly', T0, T0 + 30 * DAY));
  const shortTok = (await me(db14, 'u14', T0 + 5 * DAY)).token; // Abo endet bei T0+30
  ok((await CPL.verifyToken(shortTok, PUB, T0 + 32 * DAY)).status === 'EXPIRED', '14 Offline: Abo-Ende im Token wird beachtet, auch ohne Netz');

  // 15. Finanzdaten bleiben unverändert: Lizenz-Kern fasst App-Daten nicht an
  const MP = require('../core.js');
  const S = MP.demoState(); const snap = JSON.stringify(S);
  CPL.can('csv_export', null); CPL.label(null); CPL.effective([], T0);
  ok(JSON.stringify(S) === snap && !/localStorage|S\.tx|state/.test(require('node:fs').readFileSync(require.resolve('../billing/license.js'), 'utf8').replace(/\/\/.*$/gm, '')), '15 Lizenz-Kern liest/schreibt keine Finanzdaten (kein localStorage, kein App-Stand)');

  // ---- Sicherheit ----
  const good = (await me(db9, 'u9', T0)).token;
  const [h, p, s] = good.split('.');
  const fake = h + '.' + CPL.b64u.enc(new TextEncoder().encode(JSON.stringify({ sub: 'u9', status: 'LIFETIME', exp: 9999999999 }))) + '.' + s;
  ok(await CPL.verifyToken(fake, PUB, T0) === null, 'Manipulierter Token (Status geändert) wird abgelehnt');
  const other = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const forged = await CPL.signToken({ sub: 'x', status: 'LIFETIME' }, await webcrypto.subtle.exportKey('jwk', other.privateKey), T0);
  ok(await CPL.verifyToken(forged, PUB, T0) === null, 'Token mit fremdem Schlüssel wird abgelehnt');
  ok(await CPL.verifyToken('kaputt', PUB, T0) === null && await CPL.verifyToken(good, null, T0) === null, 'Kaputter Token / fehlender Schlüssel: kein Absturz, kein Plus');
  ok(CPL.applyEvent(newDb(), { id: 'x', provider: 'stripe', type: 'purchase', ref: 'r', user: 'u', product: 'cp_free' }).ok === false, 'Free kann nicht „gekauft“ werden');
  ok(CPL.applyEvent(newDb(), { id: 'x', provider: 'stripe', type: 'cancel', ref: 'nix' }).retry === true, 'Ereignis zu unbekanntem Kauf: später erneut (Webhook-Reihenfolge)');
  const dbo = newDb(); CPL.applyEvent(dbo, ev('o2', 'renew', 'sub_o', 'uo', 'cp_plus_monthly', T0 + 31 * DAY, T0 + 61 * DAY));
  ok(CPL.effective(CPL.purchasesOf(dbo, 'uo'), T0 + 40 * DAY).status === 'PLUS_MONTHLY', 'Verlängerung kommt vor Kauf-Ereignis: trotzdem richtig');
  CPL.applyEvent(dbo, ev('o1', 'cancel', 'sub_o', 'uo', null, T0 + 5 * DAY));
  ok(dbo.purchases.get('stripe:sub_o').status === 'ACTIVE', 'Älteres Ereignis kommt zu spät: überschreibt neueren Stand nicht');

  // ---- Stripe ----
  const secret = 'whsec_test_nur_fuer_tests';
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const hdr = await CPS.signForTest(body, secret, T0);
  ok(await CPS.verifySignature(body, hdr, secret, T0), 'Stripe-Signatur: echt wird angenommen');
  ok(!(await CPS.verifySignature(body.replace('evt_1', 'evt_2'), hdr, secret, T0)), 'Stripe-Signatur: veränderter Inhalt abgelehnt');
  ok(!(await CPS.verifySignature(body, hdr, 'whsec_falsch', T0)), 'Stripe-Signatur: falsches Secret abgelehnt');
  ok(!(await CPS.verifySignature(body, hdr, secret, T0 + 10 * 60000)), 'Stripe-Signatur: älter als 5 Minuten abgelehnt (Replay)');
  const sdb = newDb();
  const life = CPS.toEvents({ id: 'evt_l', type: 'checkout.session.completed', created: T0 / 1000, data: { object: { mode: 'payment', payment_status: 'paid', payment_intent: 'pi_9', client_reference_id: 'us', metadata: { product: 'cp_lifetime' } } } });
  life.forEach(x => CPL.applyEvent(sdb, x));
  ok(CPL.effective(CPL.purchasesOf(sdb, 'us'), T0 + DAY).status === 'LIFETIME', 'Stripe Checkout (Einmalkauf) → LIFETIME');
  const subObj = (st, extra) => ({ id: 'sub_s', status: st, metadata: { user_id: 'us2', product: 'cp_plus_yearly' }, items: { data: [{ current_period_end: (T0 + 365 * DAY) / 1000 }] }, ...extra });
  const sdb2 = newDb(); const run = e => CPS.toEvents(e).forEach(x => CPL.applyEvent(sdb2, x));
  run({ id: 'evt_c', type: 'customer.subscription.created', created: T0 / 1000, data: { object: subObj('active') } });
  ok(CPL.effective(CPL.purchasesOf(sdb2, 'us2'), T0 + DAY).status === 'PLUS_YEARLY', 'Stripe Abo angelegt (Laufzeit an Positionen, neue API) → PLUS_YEARLY');
  run({ id: 'evt_u', type: 'customer.subscription.updated', created: T0 / 1000 + 100, data: { object: subObj('active', { cancel_at_period_end: true }) } });
  ok(CPL.effective(CPL.purchasesOf(sdb2, 'us2'), T0 + DAY).status === 'CANCELLED', 'Stripe Kündigung zum Laufzeitende → CANCELLED');
  run({ id: 'evt_p', type: 'customer.subscription.updated', created: T0 / 1000 + 200, data: { object: subObj('past_due') } });
  ok(CPL.effective(CPL.purchasesOf(sdb2, 'us2'), T0 + DAY).status === 'PAYMENT_PENDING', 'Stripe past_due → PAYMENT_PENDING');
  run({ id: 'evt_d', type: 'customer.subscription.deleted', created: T0 / 1000 + 300, data: { object: subObj('canceled') } });
  ok(CPL.effective(CPL.purchasesOf(sdb2, 'us2'), T0 + DAY).status === 'EXPIRED', 'Stripe Abo gelöscht → EXPIRED');
  ok(CPS.toEvents({ id: 'e', type: 'charge.refunded', data: { object: { refunded: false, payment_intent: 'pi_9' } } }).length === 0, 'Stripe Teil-Erstattung: Lizenz bleibt');
  CPS.toEvents({ id: 'evt_r', type: 'charge.refunded', created: T0 / 1000 + 400, data: { object: { refunded: true, payment_intent: 'pi_9' } } }).forEach(x => CPL.applyEvent(sdb, x));
  ok(CPL.effective(CPL.purchasesOf(sdb, 'us'), T0 + 2 * DAY).status === 'REFUNDED', 'Stripe volle Erstattung → REFUNDED');
  ok(CPS.toEvents({ id: 'e', type: 'invoice.created', data: { object: {} } }).length === 0, 'Unbekannte Stripe-Ereignisse werden ignoriert');

  console.log(fails ? `\n${fails} Fehler` : '\nLizenz ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
