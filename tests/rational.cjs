const assert=require('node:assert/strict');
require('../geometry.js');require('../rational.js');
const objects=[
 {id:1,type:'point',x:0,y:0},{id:2,type:'point',x:2,y:0},{id:3,type:'point',x:0,y:1},
 {id:4,type:'ellipse',a:1,b:2,c:3},
 {id:5,type:'point',x:0,y:0},{id:6,type:'point',x:1,y:0},{id:7,type:'circle',a:5,b:6},
 {id:8,type:'inverseCurve',inverseDomain:{source:4,circle:7}},
 {id:9,type:'point',x:0,y:0},{id:10,type:'point',x:.8,y:0},{id:11,type:'point',x:0,y:.6},{id:12,type:'ellipse',a:9,b:10,c:11},
 {id:13,type:'mappedCurve',mappedDomain:{source:8,spec:{kind:'translate',from:1,to:14}}},
 {id:14,type:'point',x:1,y:0},
];
const get=id=>objects.find(o=>o.id===id);
function map(p,spec,inverse){if(spec.kind!=='translate')throw Error('unexpected mapping');const from=get(spec.from),to=get(spec.to),sign=inverse?-1:1;return {x:p.x+sign*(to.x-from.x),y:p.y+sign*(to.y-from.y)}}
const api=globalThis.DynaRational;
const actual=api.intersect(get(8),get(12),get,map);
assert.equal(actual.length,4);
for(const p of actual){const d=p.x*p.x+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-5);assert.ok(Math.abs((p.x/.8)**2+(p.y/.6)**2-1)<1e-5)}
const shifted=api.intersect(get(8),get(13),get,map);
assert.equal(shifted.length,3);
for(const p of shifted){const d=p.x*p.x+p.y*p.y,dx=p.x-1,e=dx*dx+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-5);assert.ok(Math.abs((dx/e)**2/4+(p.y/e)**2-1)<1e-5)}
console.log('Composed curve intersections: OK');
