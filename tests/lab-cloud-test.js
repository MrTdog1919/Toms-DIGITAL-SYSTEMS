// Research Lab → Quanten-Cloud (Dev): node tests/lab-cloud-test.js http://localhost:8000/dev/
// Plattform wird simuliert (Netzwerk-Abfangen), es läuft nichts Echtes und es entstehen keine Kosten.
// Prüft: Kostenbremse sichtbar, Kennzeichnung, Freigabe nur als PC-Befehl (kein Freigabe-Knopf), Abbrechen sendet POST,
// alte Plattform ohne /api/quantum → Update-Hinweis. Nur fiktive Beispieldaten.
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8000/dev/';
const KEY = process.argv[3] || 'centpilot.dev.v1';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FEHLER') + ' ' + m); if (!c) fails++; };
const seed = k => {
  const s = MP.demoState(); s.welcome = false; s.demo = false; s.betaOk = true; s.betaSince = Date.now(); s.settings.viewChosen = true;
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem(k + '.logos', 'aus');
};
const STATUS = { ok: true, version: '0.5.0', hardware: { cpu: 'Test-CPU', cores: 4, ram_available_gb: 4, gpu: {} }, erlaubt: '2 GB', grenzen: { qubits: 20, shots: 100000 } };
const EINST = { QUANTUM_CLOUD_ENABLED: false, QUANTUM_QPU_ENABLED: false, QUANTUM_REQUIRE_APPROVAL: true, QUANTUM_MONTHLY_BUDGET: 0, QUANTUM_MAX_JOB_COST: 0 };
const JOBS = [
  { id: 'qaaa', label: 'LOCAL_SIMULATION', status: 'DONE', provider: 'lokal', device: 'cp-statevector', shots: 500, estimated_cost_eur: 0, reason: '' },
  { id: 'qbbb', label: 'CLOUD_SIMULATION', status: 'PENDING_APPROVAL', provider: 'ibm', device: 'ibm_test', shots: 100, estimated_cost_eur: 0, reason: 'Freigabe durch Tom nötig' },
  { id: 'qccc', label: '', status: 'BLOCKED', provider: 'lokal', device: '', shots: 100, estimated_cost_eur: null, reason: 'Kosten unbekannt – Berechnung blockiert' },
];
async function run(oldPlatform) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone SE'], serviceWorkers: 'block' });
  await ctx.route('**/*supabase.co/**', r => r.abort());
  const posts = [];
  await ctx.route('http://127.0.0.1:8765/**', r => {
    const u = new URL(r.request().url()), j = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (r.request().method() === 'POST') posts.push(u.pathname);
    if (u.pathname === '/api/status') return j(STATUS);
    if (oldPlatform) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"fehler":"Unbekannte Adresse"}' });
    if (u.pathname === '/api/quantum/providers') return j({ ok: true, anbieter: [{ name: 'ibm', titel: 'IBM Quantum', sdk_installed: false, credentials: false, verification: 'implementiert, nicht live verifiziert', message: 'SDK fehlt' }] });
    if (u.pathname === '/api/quantum/usage') return j({ ok: true, monatsbudget_eur: 0, monat_ausgegeben_eur_geschaetzt: 0, auftragslimit_eur: 0, einstellungen: EINST });
    if (u.pathname === '/api/quantum/jobs') return j({ ok: true, auftraege: JOBS });
    if (u.pathname === '/api/quantum/algorithms') return j({ ok: true, algorithmen: [{ name: 'grover', titel: 'Grover-Suche', art: 'LOCAL_SIMULATION' }, { name: 'annealing', titel: 'Annealing', art: 'QUANTUM_INSPIRED' }] });
    if (u.pathname === '/api/quantum/optimize') return j({ ok: true, ergebnis: { aufgabe: 'abo', budget: 30, behalten: ['Streaming', 'Musik'], kuendigen: ['Fitness'], kosten_behalten: 24, nutzen_behalten: 15, empfehlung: 'klassisch', hinweis: 'Klassisch ist Referenz.', verfahren: [{ verfahren: 'klassisch (exakt)', art: 'LOCAL_CLASSICAL', wert: 15, sekunden: 0.002, zulaessig: true }, { verfahren: 'Quanten-Annealing (simuliert)', art: 'QUANTUM_INSPIRED', wert: 9, sekunden: 0.02, zulaessig: true }] } });
    if (u.pathname === '/api/algo') return j({ ok: true, ergebnisse: [{ agent: 'Quantum Research Agent', bestanden: true, status: 'ok', zusammenfassung: 'Grover: Trefferquote 96 % (Theorie 96 %)', pruefungen: [] }] });
    if (/\/cancel$/.test(u.pathname)) return j({ ok: true, auftrag: { ...JOBS[1], status: 'CANCELLED' } });
    return r.fulfill({ status: 404, body: '{}' });
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(seed, KEY);
  await p.goto(url + '#mehr/lab'); await p.reload(); await p.waitForTimeout(1200);
  const txt = await p.evaluate(() => document.querySelector('#view').innerText);
  if (oldPlatform) {
    ok(/älter als v0\.5\.0/.test(txt), 'Alte Plattform: Update-Hinweis statt Fehler');
  } else {
    ok(/Kostenbremse/.test(txt) && /Cloud aus/.test(txt) && /Echte Hardware aus/.test(txt), 'Kostenbremse sichtbar: Cloud aus, Hardware aus');
    ok(/implementiert, nicht live verifiziert/.test(txt), 'Prüfstand des Anbieters sichtbar');
    ok(/Lokale Simulation/.test(txt) && /Cloud-Simulation/.test(txt), 'Kennzeichnung der Aufträge sichtbar');
    ok(!/Echte Quantenhardware/.test(txt), 'Keine Anzeige „Echte Quantenhardware“ ohne QPU-Auftrag');
    ok(/quantum freigeben qbbb/.test(txt), 'Freigabe nur als PC-Befehl');
    ok(await p.locator('button:has-text("Freigeben")').count() === 0, 'Kein Freigabe-Knopf in der App');
    ok(/Kosten unbekannt/.test(txt), 'Blockier-Grund sichtbar');
    ok(/Grover-Suche/.test(txt) && /Quanteninspiriert/.test(txt), 'Algorithmen-Bibliothek mit Kennzeichnung sichtbar');
    await p.locator('[data-act="labAlgo"][data-arg="grover"]').click(); await p.waitForTimeout(600);
    ok(posts.includes('/api/algo') && /Trefferquote 96/.test(await p.evaluate(() => document.querySelector('#labOut').innerText)), 'Algorithmus starten zeigt Ergebnis');
    await p.locator('#labOpt button').click(); await p.waitForTimeout(600);
    const t3 = await p.evaluate(() => document.querySelector('#labOut').innerText);
    ok(posts.includes('/api/quantum/optimize') && /Behalten: Streaming, Musik/.test(t3) && /Lokal, klassisch/.test(t3), 'Abo-Optimierung zeigt Auswahl und Kennzeichnung');
    await p.locator('[data-act="labFilter"][data-arg="CLOUD_SIMULATION"]').click(); await p.waitForTimeout(300);
    const t2 = await p.evaluate(() => document.querySelector('#view').innerText);
    ok(/Cloud-Simulation/.test(t2) && !/Lokale Simulation · fertig/.test(t2), 'Filter nach Kennzeichnung zeigt nur passende Aufträge');
    await p.locator('[data-act="labFilter"][data-arg=""]').click(); await p.waitForTimeout(300);
    await p.locator('[data-act="labCancel"]').first().click(); await p.waitForTimeout(500);
    ok(posts.includes('/api/quantum/jobs/qbbb/cancel'), 'Abbrechen sendet POST an die Plattform');
  }
  ok(errs.length === 0, 'Keine Skriptfehler' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
}
(async () => {
  await run(false); await run(true);
  console.log(fails ? `${fails} Fehler` : 'Alles ok'); process.exit(fails ? 1 : 0);
})();
