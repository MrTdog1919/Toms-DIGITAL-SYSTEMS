import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
let url;
try {
  url = new URL(process.argv[2] || 'http://localhost:8000/');
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) throw new Error();
} catch {
  console.error('Use a local synthetic test server: http://localhost:8000/');
  process.exit(2);
}
const base = url.href.endsWith('/') ? url.href : url.href + '/';
const checks = [
  ['Whitespace', 'git', ['diff', '--check']],
  ['Staged whitespace', 'git', ['diff', '--cached', '--check']],
  ['JavaScript syntax', process.execPath, ['--check', 'app.js']],
  ['Financial calculations', process.execPath, ['test.js']],
  ['Mobile design and touch targets', process.execPath, ['tests/design-test.js', base, 'moneypilot.v1']],
  ['AI companion and motion preferences', process.execPath, ['tests/ki-buddy-test.js', base, 'moneypilot.v1']],
  ['AI chat and approvals', process.execPath, ['tests/ki-chat-ui-test.js', base, 'moneypilot.v1']],
];
const failed = [];
for (const [label, command, args] of checks) {
  console.log('\n=== ' + label + ' ===');
  const result = spawnSync(command, args, {cwd:resolve(root), stdio:'inherit', timeout:180000});
  if (result.status !== 0 || result.error) {
    failed.push(label);
    if(result.error) console.error(result.error.message);
  }
}
console.log(failed.length ? '\nFAILED: '+failed.join(', ') : '\nPreflight: all '+checks.length+' checks passed.');
process.exitCode = failed.length ? 1 : 0;
