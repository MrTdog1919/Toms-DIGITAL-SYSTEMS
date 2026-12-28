import assert from 'node:assert/strict';
import fs from 'node:fs';
for(const dir of ['dev','freund']){
 assert.deepEqual(fs.readdirSync(dir).sort(),['index.html','sw.js']);
 const h=fs.readFileSync(dir+'/index.html','utf8');
 assert.ok(h.includes('href="../"'));
 assert.match(h,/id="migration"/);
 assert.doesNotMatch(h,/rel="manifest"|src="app\.js/);
 const sw=fs.readFileSync(dir+'/sw.js','utf8');
 assert.ok(sw.includes("key.startsWith('cp-"+dir+"-')"));
 assert.doesNotMatch(sw,/localStorage\.(?:clear|removeItem|setItem)/);
}
console.log('Eine App: alte Pfade nur Umzugsseiten, keine separate Installation.');
