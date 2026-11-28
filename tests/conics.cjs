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
let seed=24791;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
for(let i=0;i<400;i++){
  const angle=random()*Math.PI*2,rotation=random()*Math.PI*2,a=.2+random()*8,b=.2+random()*8,center={x:(random()-.5)*40,y:(random()-.5)*40},u={x:a*Math.cos(rotation),y:a*Math.sin(rotation)},v={x:-b*Math.sin(rotation),y:b*Math.cos(rotation)},known={x:center.x+u.x*Math.cos(angle)+v.x*Math.sin(angle),y:center.y+u.y*Math.cos(angle)+v.y*Math.sin(angle)},offset=random()*Math.PI*2,r=.3+random()*5;
  const target={center:{x:known.x+r*Math.cos(offset),y:known.y+r*Math.sin(offset)},u:{x:r,y:0},v:{x:0,y:r}},solutions=intersectConics({center,u,v},target);
  assert.ok(solutions.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4),`missing known crossing ${i}`);
}
console.log('Conic intersections: OK');
