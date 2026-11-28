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
console.log('Conic intersections: OK');
