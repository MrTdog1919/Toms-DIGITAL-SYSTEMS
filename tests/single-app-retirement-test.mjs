import assert from 'node:assert/strict';
import fs from 'node:fs';
for(const dir of ['dev','freund']){
 assert.deepEqual(fs.readdirSync(dir).sort(),['index.html','lifeos','sw.js']);
 assert.deepEqual(fs.readdirSync(dir+'/lifeos').sort(),['index.html','sw.js']);
 assert.match(fs.readFileSync(dir+'/lifeos/index.html','utf8'),/href="\.\.\/"/);
 assert.doesNotMatch(fs.readFileSync(dir+'/lifeos/sw.js','utf8'),/caches\.delete|localStorage/);
 const h=fs.readFileSync(dir+'/index.html','utf8');
 assert.ok(h.includes('href="../"'));
 assert.match(h,/id="migration"/);
 assert.doesNotMatch(h,/rel="manifest"|src="app\.js/);
 const sw=fs.readFileSync(dir+'/sw.js','utf8');
 assert.ok(sw.includes("key.startsWith('cp-"+dir+"-')"));
 assert.doesNotMatch(sw,/localStorage\.(?:clear|removeItem|setItem)/);
}
console.log('Eine App: alte Pfade nur Umzugsseiten, keine separate Installation.');
