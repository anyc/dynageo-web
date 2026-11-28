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
function map(p,spec,inverse){if(spec.kind==='affine'){const m=spec.matrix;if(inverse){const det=m[0]*m[3]-m[1]*m[2],x=p.x-m[4],y=p.y-m[5];return {x:(m[3]*x-m[1]*y)/det,y:(-m[2]*x+m[0]*y)/det}}return {x:m[0]*p.x+m[1]*p.y+m[4],y:m[2]*p.x+m[3]*p.y+m[5]}}if(spec.kind!=='translate')throw Error('unexpected mapping');const from=get(spec.from),to=get(spec.to),sign=inverse?-1:1;return {x:p.x+sign*(to.x-from.x),y:p.y+sign*(to.y-from.y)}}
const api=globalThis.DynaRational;
const actual=api.intersect(get(8),get(12),get,map);
assert.equal(actual.length,4);
for(const p of actual){const d=p.x*p.x+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-5);assert.ok(Math.abs((p.x/.8)**2+(p.y/.6)**2-1)<1e-5)}
const shifted=api.intersect(get(8),get(13),get,map);
assert.equal(shifted.length,3);
for(const p of shifted){const d=p.x*p.x+p.y*p.y,dx=p.x-1,e=dx*dx+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-5);assert.ok(Math.abs((dx/e)**2/4+(p.y/e)**2-1)<1e-5)}
let seed=52971;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
for(let i=0;i<40;i++){
 const theta=random()*2*Math.PI,px=2*Math.cos(theta),py=Math.sin(theta),d=px*px+py*py,known={x:px/d,y:py/d},angle=random()*2*Math.PI,r=.2+random(),center={id:200,type:'point',x:known.x+r*Math.cos(angle),y:known.y+r*Math.sin(angle)},edge={id:201,type:'point',x:center.x+r,y:center.y},circle={id:202,type:'circle',a:200,b:201};objects.push(center,edge,circle);const crossings=api.intersect(get(8),circle,get,map);assert.ok(crossings.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4),`missing known composed crossing ${i}`);objects.splice(-3,3);
}
// Known crossings remain discoverable after four distinct inversions.
for(let trial=0;trial<200;trial++){
 const theta=random()*Math.PI*2;let known={x:2*Math.cos(theta),y:Math.sin(theta)},source=4;const added=[];
 for(let i=0;i<4;i++){const center={id:300+i*3,type:'point',x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:301+i*3,type:'point',x:center.x+1.5,y:center.y},circle={id:302+i*3,type:'circle',a:center.id,b:edge.id},shape={id:400+i,type:'inverseCurve',inverseDomain:{source,circle:circle.id}};added.push(center,edge,circle,shape);source=shape.id;const dx=known.x-center.x,dy=known.y-center.y,d=dx*dx+dy*dy;known={x:center.x+2.25*dx/d,y:center.y+2.25*dy/d}}
 const p={id:500,type:'point',x:known.x-1,y:known.y-.37},q={id:501,type:'point',x:known.x+1,y:known.y+.37},line={id:502,type:'line',a:500,b:501};objects.push(...added,p,q,line);const intersections=api.intersect(get(source),line,get,map);assert.ok(intersections.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4),`missing four-inversion crossing ${trial}`);objects.splice(-added.length-3);
}
// Nonuniform affine maps across six inversions must retain known crossings.
for(let trial=0;trial<40;trial++){
 const theta=random()*Math.PI*2;let known={x:2*Math.cos(theta),y:Math.sin(theta)},source=4;const added=[];
 for(let i=0;i<6;i++){const center={id:600+i*4,type:'point',x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:601+i*4,type:'point',x:center.x+1.5,y:center.y},circle={id:602+i*4,type:'circle',a:center.id,b:edge.id},inverse={id:700+i*2,type:'inverseCurve',inverseDomain:{source,circle:circle.id}},mapped={id:701+i*2,type:'mappedCurve',mappedDomain:{source:inverse.id,spec:{kind:'affine',matrix:[1.1,.1,.04,.9,.05,-.03]}}};added.push(center,edge,circle,inverse,mapped);source=mapped.id;const dx=known.x-center.x,dy=known.y-center.y,d=dx*dx+dy*dy;known=map({x:center.x+2.25*dx/d,y:center.y+2.25*dy/d},mapped.mappedDomain.spec,false)}
 const p={id:800,type:'point',x:known.x-1,y:known.y-.37},q={id:801,type:'point',x:known.x+1,y:known.y+.37},line={id:802,type:'line',a:800,b:801};objects.push(...added,p,q,line);const crossings=api.intersect(get(source),line,get,map);assert.ok(crossings.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4),`missing nonuniform crossing ${trial}`);objects.splice(-added.length-3);
}
// Nonuniform affine maps across seven inversions must retain known crossings.
for(let trial=0;trial<20;trial++){
 const theta=random()*Math.PI*2;let known={x:2*Math.cos(theta),y:Math.sin(theta)},source=4;const added=[];
 for(let i=0;i<7;i++){const center={id:600+i*4,type:'point',x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:601+i*4,type:'point',x:center.x+1.5,y:center.y},circle={id:602+i*4,type:'circle',a:center.id,b:edge.id},inverse={id:700+i*2,type:'inverseCurve',inverseDomain:{source,circle:circle.id}},mapped={id:701+i*2,type:'mappedCurve',mappedDomain:{source:inverse.id,spec:{kind:'affine',matrix:[1.1,.1,.04,.9,.05,-.03]}}};added.push(center,edge,circle,inverse,mapped);source=mapped.id;const dx=known.x-center.x,dy=known.y-center.y,d=dx*dx+dy*dy;known=map({x:center.x+2.25*dx/d,y:center.y+2.25*dy/d},mapped.mappedDomain.spec,false)}
 const p={id:800,type:'point',x:known.x-1,y:known.y-.37},q={id:801,type:'point',x:known.x+1,y:known.y+.37},line={id:802,type:'line',a:800,b:801};objects.push(...added,p,q,line);const crossings=api.intersect(get(source),line,get,map);assert.ok(crossings.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4),`missing approximate nonuniform crossing ${trial}`);objects.splice(-added.length-3);
}
// Consecutive inversions in the same circle cancel before complexity checks.
let repeated=4;const chain=[];for(let i=0;i<12;i++){const shape={id:1000+i,type:'inverseCurve',inverseDomain:{source:repeated,circle:7}};chain.push(shape);repeated=shape.id}const p={id:1200,type:'point',x:-3,y:0},q={id:1201,type:'point',x:3,y:0},axis={id:1202,type:'line',a:1200,b:1201};objects.push(...chain,p,q,axis);assert.ok(api.canIntersect(get(repeated),axis,get));const restored=api.intersect(get(repeated),axis,get,map);assert.equal(restored.length,2);assert.ok(restored.every(p=>Math.abs(Math.abs(p.x)-2)<1e-7));objects.splice(-chain.length-3);
// The exact solver retains tangent contact after six inversions.
{
 let source=4;const added=[];for(let i=0;i<6;i++){const center={id:1300+i*3,type:'point',x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:1301+i*3,type:'point',x:center.x+1.5,y:center.y},circle={id:1302+i*3,type:'circle',a:center.id,b:edge.id},shape={id:1400+i,type:'inverseCurve',inverseDomain:{source,circle:circle.id}};added.push(center,edge,circle,shape);source=shape.id}objects.push(...added);
 function forward(theta){let p={x:2*Math.cos(theta),y:Math.sin(theta)};for(let i=0;i<6;i++){const c=get(1300+i*3),dx=p.x-c.x,dy=p.y-c.y,d=dx*dx+dy*dy;p={x:c.x+2.25*dx/d,y:c.y+2.25*dy/d}}return p}
 const known=forward(.47),before=forward(.47-1e-5),after=forward(.47+1e-5),dx=after.x-before.x,dy=after.y-before.y,p={id:1500,type:'point',x:known.x-dx,y:known.y-dy},q={id:1501,type:'point',x:known.x+dx,y:known.y+dy},line={id:1502,type:'line',a:1500,b:1501};objects.push(p,q,line);assert.ok(!api.isApproximate(get(source),line,get));const crossings=api.intersect(get(source),line,get,map);assert.ok(crossings.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4));p.x=1e8;p.y=-1;q.x=1e8;q.y=1;assert.equal(api.intersect(get(source),line,get,map).length,0);objects.splice(-added.length-3);
}
// Deeper histories use the numerical fallback, including tangent contact.
{
 let source=4;const added=[];for(let i=0;i<7;i++){const center={id:1300+i*3,type:'point',x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:1301+i*3,type:'point',x:center.x+1.5,y:center.y},circle={id:1302+i*3,type:'circle',a:center.id,b:edge.id},shape={id:1400+i,type:'inverseCurve',inverseDomain:{source,circle:circle.id}};added.push(center,edge,circle,shape);source=shape.id}objects.push(...added);
 function forward(theta){let p={x:2*Math.cos(theta),y:Math.sin(theta)};for(let i=0;i<7;i++){const c=get(1300+i*3),dx=p.x-c.x,dy=p.y-c.y,d=dx*dx+dy*dy;p={x:c.x+2.25*dx/d,y:c.y+2.25*dy/d}}return p}
 const known=forward(.47),before=forward(.47-1e-5),after=forward(.47+1e-5),dx=after.x-before.x,dy=after.y-before.y,p={id:1500,type:'point',x:known.x-dx,y:known.y-dy},q={id:1501,type:'point',x:known.x+dx,y:known.y+dy},line={id:1502,type:'line',a:1500,b:1501};objects.push(p,q,line);assert.ok(api.isApproximate(get(source),line,get));const crossings=api.intersect(get(source),line,get,map);assert.ok(crossings.some(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4));p.x=1e8;p.y=-1;q.x=1e8;q.y=1;assert.equal(api.intersect(get(source),line,get,map).length,0);objects.splice(-added.length-3);
}
console.log('Composed curve intersections: OK');
