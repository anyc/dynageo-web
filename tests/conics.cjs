const assert=require('node:assert/strict');
require('../geometry.js');
const {intersectConics}=globalThis.DynaGeometry;
const ellipse={center:{x:0,y:0},u:{x:2,y:0},v:{x:0,y:1}};
const circle={center:{x:0,y:0},u:{x:Math.SQRT2,y:0},v:{x:0,y:Math.SQRT2}};
const crossings=intersectConics(ellipse,circle);assert.equal(crossings.length,4);
for(const p of crossings){assert.ok(Math.abs(p.x*p.x/4+p.y*p.y-1)<1e-7);assert.ok(Math.abs(p.x*p.x+p.y*p.y-2)<1e-7)}
const tangent={center:{x:3,y:0},u:{x:1,y:0},v:{x:0,y:1}};
const touches=intersectConics(ellipse,tangent);assert.equal(touches.length,1);assert.ok(Math.abs(touches[0].x-2)<1e-7);
assert.equal(intersectConics(ellipse,ellipse).length,0);
const inverseTarget={center:{x:0,y:0},u:{x:.8,y:0},v:{x:0,y:.6}};
const inverseCrossings=globalThis.DynaGeometry.intersectInvertedConic(ellipse,{center:{x:0,y:0},radius:1},inverseTarget);
assert.equal(inverseCrossings.length,4);
for(const p of inverseCrossings){const d=p.x*p.x+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-6)}
const nearMiss={center:{x:3.00001,y:0},u:{x:1,y:0},v:{x:0,y:1}};
assert.equal(intersectConics(ellipse,nearMiss).length,0);
const roots=globalThis.DynaGeometry.realRoots([150000000,-250000001.5,-99999997.5,1]);
for(const expected of [-3,.5,1e8])assert.ok(roots.some(x=>Math.abs(x-expected)<1e-6*Math.max(1,Math.abs(expected))));
console.log('Conic intersections: OK');
