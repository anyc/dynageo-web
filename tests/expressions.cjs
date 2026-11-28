const assert=require('node:assert/strict');
require('../expressions.js');
const {evaluate}=globalThis.DynaExpressions;
assert.equal(evaluate('2*n1 + (3^2)',{n1:4}),17);
assert.ok(Math.abs(evaluate('sin(pi/2)')-1)<1e-12);
assert.equal(evaluate('2^3^2'),512);
for(const s of ['process.exit()', '1/0', 'unknown + 1', '1 +', '1;2']) assert.throws(()=>evaluate(s));
console.log('Expressions: OK');
