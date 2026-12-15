#!/usr/bin/env node
// CentPilot Business Health Check (Business Engine, Maßnahme 5): ein ehrlicher Wochenbericht aus echten Quellen.
//   node tools/health-check.mjs               → Markdown nach stdout
//   node tools/health-check.mjs --json        → dasselbe als JSON
//   node tools/health-check.mjs --no-github   → ohne GitHub-Abfrage (offline / Tests)
// Regeln: nur lesen, nichts schreiben, nichts senden, keine Schlüssel. Wo es keine Daten gibt, steht „keine Daten“.
// Quellen: Dateien in diesem Repo + (optional) GitHub-REST über „gh api“ für offene PRs.
// Umsatz, Zahlende und Nutzung kommen erst mit dem Produkt-Server (centpilot-prod). Bis dahin: „keine Daten“.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const argv = process.argv.slice(2);
const rd = f => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { return null; } };
const ex = f => fs.existsSync(path.join(root, f));

export function sammeln(opts = {}) {
  const app = rd('app.js') || '';
  const version = (app.match(/CentPilot v(\d+\.\d+\.\d+)/) || [])[1] || 'keine Daten';
  const patches = ex('tools/dev-patches') ? fs.readdirSync(path.join(root, 'tools/dev-patches')).filter(f => f.endsWith('.patch')).sort() : [];
  const tests = ex('tests') ? fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('-test.js')).length : 0;
  const leer = (f, re) => { const t = rd(f); return t ? re.test(t) : null; };
  // Schalter: „aus“ = leerer Server-Eintrag in der Konfiguration
  const konto = leer('billing/konto.js', /CONFIG = Object\.freeze\(\{ url: '', key: '' \}\)/);
  const feedback = leer('billing/feedback.js', /CONFIG = Object\.freeze\(\{ url: '', key: '' \}\)/);
  const entscheid = rd('docs/projekt/DECISIONS.md') || '';
  const offen = ((entscheid.split(/## Offen/)[1] || '').match(/^\|(?!\s*Thema|\s*---)/gm) || []).length;
  let prs = 'nicht geprüft', prListe = [];
  if (!opts.noGithub) {
    const r = spawnSync('gh', ['api', 'repos/mrtdog1919/toms-digital-systems/pulls?state=open&per_page=100'], { encoding: 'utf8', timeout: 20000 });
    if (r.status === 0) { try { const l = JSON.parse(r.stdout); prs = String(l.length); prListe = l.map(p => `#${p.number}${p.draft ? ' (Entwurf)' : ''}: ${p.title}`); } catch (e) { prs = 'keine Daten'; } }
    else prs = 'keine Daten (GitHub nicht erreichbar)';
  }
  return {
    datum: (opts.datum || new Date()).toISOString().slice(0, 10),
    version, devPatches: patches.length, testDateien: tests,
    kontoAus: konto, feedbackAus: feedback,
    lizenzDatei: ex('LICENSE') || ex('LICENSE.md') || ex('LICENSE.txt'),
    offeneEntscheidungen: offen, offenePRs: prs, prListe,
    // Alles, was echte Betriebsdaten braucht, ist ehrlich leer:
    umsatzEur: 'keine Daten', zahlende: 'keine Daten', aktiveFremdnutzer: 'keine Daten', feedbacksProWoche: 'keine Daten',
  };
}

export function bericht(h) {
  const aus = v => (v === null ? 'unbekannt' : v ? 'aus' : 'AN');
  const L = [];
  L.push(`# CentPilot Business Health Check · ${h.datum}`);
  L.push('', '_Nur echte Zahlen. „keine Daten“ heißt: es wird noch nichts gemessen. Nichts ist geschätzt._', '');
  L.push('## Geschäft', '| Frage | Stand |', '|---|---|',
    `| Umsatz | ${h.umsatzEur} (kein Zahlungsweg eingerichtet) |`,
    `| Zahlende Kunden | ${h.zahlende} |`,
    `| Aktive Fremdnutzer | ${h.aktiveFremdnutzer} |`,
    `| Rückmeldungen pro Woche | ${h.feedbacksProWoche} (Senden: ${aus(h.feedbackAus)}) |`);
  L.push('', '## Produkt', '| Punkt | Stand |', '|---|---|',
    `| App-Version (Live-Stand im Repo) | v${h.version} |`,
    `| Dev-Patches, die noch nicht Live sind | ${h.devPatches} |`,
    `| Testdateien | ${h.testDateien} |`,
    `| Benutzerkonten | ${aus(h.kontoAus)} |`,
    `| LICENSE-Datei im öffentlichen Repo | ${h.lizenzDatei ? 'ja' : 'NEIN (Verkaufsrechte unklar)'} |`,
    `| Offene Entscheidungen für Tom | ${h.offeneEntscheidungen} (docs/projekt/DECISIONS.md) |`,
    `| Offene Pull Requests | ${h.offenePRs} |`);
  if (h.prListe.length) L.push('', ...h.prListe.map(x => '- ' + x));
  // Nächster Schritt: genau einer, nach fester Reihenfolge
  let n;
  if (h.feedbacksProWoche === 'keine Daten' && h.feedbackAus !== false) n = 'Nachfrage prüfen: 5–10 Bekannte persönlich einladen, Rückmeldung per „Text kopieren“ an Tom schicken lassen.';
  else if (!h.lizenzDatei) n = 'Entscheidung zu LICENSE oder privatem Repo treffen (Entscheidungspaket).';
  else n = 'Offene Entscheidungen aus dem Entscheidungspaket abarbeiten.';
  L.push('', '## Nächster Schritt (genau einer)', n, '');
  return L.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const h = sammeln({ noGithub: argv.includes('--no-github') });
  console.log(argv.includes('--json') ? JSON.stringify(h, null, 2) : bericht(h));
}
