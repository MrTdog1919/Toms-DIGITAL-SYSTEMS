// Kopiert den Lizenz-Kern (billing/*.js) für die Server-Funktionen nach sync/billing/_shared/.
// Aufruf: node tools/build-billing.mjs  (die GitHub-Prüfung meldet, wenn die Kopie veraltet ist)
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
for (const f of ['license.js', 'stripe.js']) fs.copyFileSync(path.join(root, 'billing', f), path.join(root, 'sync/billing/_shared', f));
console.log('Lizenz-Kern nach sync/billing/_shared/ kopiert');
