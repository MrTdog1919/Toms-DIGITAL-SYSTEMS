const assert = require('node:assert/strict');
const HA = require('../smart-home.js');
const app = new URL(process.argv[2] || 'http://localhost:8000/');
assert.ok(['localhost','127.0.0.1'].includes(app.hostname));
const base = 'https://home.example.invalid';
const link = HA.setupLink(base,app.href+'?ignored=yes#old');
assert.equal(link,app.href+'#mehr/smarthome?ha=https%3A%2F%2Fhome.example.invalid');
for (const value of ['http://bad.invalid','https://a:b@bad.invalid','https://bad.invalid/path',
  base+'?key=value',base+'#x',base+'/..',base+'\\@other.invalid',base+'%2F','https://127.1']) {
  assert.throws(()=>HA.setupLink(value,app.href));
}
for (const tail of ['&ha=x','&token=x','%23x','%3Fsecret','%']) {
  assert.throws(()=>HA.setupFromHash(new URL(link).hash+tail,app.origin));
}
assert.throws(()=>HA.setupFromHash(new URL(link).hash,base));
console.log('PASS legacy address-only URLs remain parseable and reject invalid origins; app redirect is tested by smart-home-ui-test.js');
