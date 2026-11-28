const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = new Map();
const context = new Proxy({}, { get: (target, key) => target[key] || (() => {}) });
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    textContent: '', innerHTML: '', style: {}, dataset: {}, classList: {toggle(){}},
    clientWidth: 800, clientHeight: 600, getContext: () => context,
    getBoundingClientRect: () => ({width:800,height:600,left:0,top:0}),
    setPointerCapture(){}, click(){ this.onclick?.(); }
  });
  return elements.get(selector);
}
const toolNames = [...fs.readFileSync('index.html','utf8').matchAll(/data-tool="([^"]+)"/g)].map(m=>m[1]);
const tools = toolNames.map(name => {const el=element(`tool:${name}`);el.dataset.tool=name;return el});
const sandbox = {document:{querySelector:element,querySelectorAll:s=>s==='.tool'?tools:[]},
  addEventListener(){}, devicePixelRatio:1, prompt:()=>null, console, Math, Date, Blob, URL};
let source=fs.readFileSync('app.js','utf8');
source=source.replace('buttons();resize();\n})();', `buttons();resize();
  globalThis.api={setTool(t){tool=t;pending=[]},construct,draw,setSelected(id){selected=id},get objects(){return objects},set objects(v){objects=v},intersections,nearest};
})();`);
vm.runInNewContext(source,sandbox);
const api=sandbox.api;
function tool(name, ...points){api.setTool(name);for(const p of points) api.construct(p)}
const p=(x,y)=>({x,y});
tool('point',p(0,0),p(100,0),p(0,100));
tool('circle3',p(0,0),p(100,0),p(0,100));
let circle=api.objects.find(o=>o.type==='circle');
let center=api.objects.find(o=>o.id===circle.a);
assert.equal(center.x,50);assert.equal(center.y,50);
api.objects.find(o=>o.label==='B').x=200;api.draw();assert.equal(center.x,100);
tool('bisector',p(0,0),p(200,0));
let line=api.objects.find(o=>o.label.startsWith('Bisector'));
let first=api.objects.find(o=>o.id===line.a),second=api.objects.find(o=>o.id===line.b);
assert.equal(first.x,100);assert.equal(first.y,0);assert.equal(second.x,100);
api.objects.find(o=>o.label==='B').x=120;api.draw();assert.equal(first.x,60);assert.equal(second.x,60);
tool('triangle',p(0,0),p(120,0),p(0,100));assert.equal(api.objects.filter(o=>o.type==='polygon').length,1);
tool('vector',p(0,0),p(120,0));assert.ok(api.objects.some(o=>o.type==='vector'));
tool('reflectpoint',p(0,0),p(120,0));
let reflected=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(reflected.x,240);assert.equal(reflected.y,0);
api.objects.find(o=>o.label==='B').x=100;api.draw();assert.equal(reflected.x,200);
tool('translate',p(0,0),p(0,0),p(100,0));let translated=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(translated.x,100);
api.objects.find(o=>o.label==='B').x=150;api.draw();assert.equal(translated.x,150);
// Map a circle with a nonuniform scale and move its center.
api.objects=[]; tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));
sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(0,100));
const ellipse=api.objects.find(o=>o.type==='ellipse');assert.ok(ellipse);
const mappedCenter=api.objects.find(o=>o.id===ellipse.a),mappedEdge=api.objects.find(o=>o.id===ellipse.b),mappedQuarter=api.objects.find(o=>o.id===ellipse.c);
assert.equal(mappedEdge.x,200);assert.equal(mappedQuarter.y,100);
api.objects.find(o=>o.label==='A').x=10;api.draw();assert.equal(mappedCenter.x,20);
// Invert a point in a circle of radius 90 centered at (10,0).
tool('point',p(190,0));tool('invert',p(190,0),p(73.64,63.64));
const inverse=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(inverse.x,55);
api.objects.find(o=>o.label==='C').x=100;api.draw();assert.equal(inverse.x,100);
// Fixed-radius circles retain their radius when the center moves.
api.objects=[];tool('point',p(0,0));sandbox.prompt=()=> '50';tool('circlefixed',p(0,0));
const fixed=api.objects.find(o=>o.type==='circle');let fixedEdge=api.objects.find(o=>o.id===fixed.b);assert.equal(fixedEdge.x,50);
api.objects.find(o=>o.label==='A').x=20;api.draw();assert.equal(fixedEdge.x,70);
// Constrained points track a moving segment and can be released through point settings.
api.objects=[];tool('point',p(0,0),p(100,0));tool('segment',p(0,0),p(100,0));tool('onshape',p(50,0));
const constrained=api.objects.filter(o=>o.type==='point').at(-1);assert.equal(constrained.dependency.type,'onshape');
api.objects[1].x=200;api.draw();assert.equal(constrained.x,100);
api.setSelected(constrained.id);sandbox.prompt=()=> 'release';element('#pointOptions').click();assert.equal(constrained.dependency,undefined);
api.objects[1].x=300;api.draw();assert.equal(constrained.x,100);
// Intersection disappears when lines stop crossing within a segment.
api.objects=[];tool('point',p(0,0),p(100,0),p(50,-50),p(50,50));tool('segment',p(0,0),p(100,0));tool('line',p(50,-50),p(50,50));tool('intersection',p(25,0),p(50,25));
const intersection=api.objects.filter(o=>o.type==='point').at(-1);assert.equal(intersection.x,50);assert.ok(!intersection.invalid);
api.objects[2].x=150;api.objects[3].x=150;api.draw();assert.equal(intersection.invalid,true);
api.objects[2].x=40;api.objects[3].x=40;api.draw();assert.ok(!intersection.invalid);assert.equal(intersection.x,40);
// Binding works even when the chosen independent line was constructed later.
api.objects=[];tool('point',p(50,50),p(0,0),p(100,0));tool('line',p(0,0),p(100,0));tool('bind',p(50,50),p(30,0));
const bound=api.objects[0];assert.equal(bound.dependency.type,'onshape');assert.equal(bound.y,0);
api.objects[2].y=100;api.draw();assert.equal(bound.x,50);assert.equal(bound.y,50);
// A regular polygon follows both defining vertices.
api.objects=[];tool('point',p(0,0),p(100,0));sandbox.prompt=()=> '4';tool('regular',p(0,0),p(100,0));
const square=api.objects.find(o=>o.type==='polygon');assert.equal(square.points.length,4);
const vertex=api.objects.find(o=>o.id===square.points[2]);assert.ok(Math.abs(vertex.x-100)<1e-8);assert.ok(Math.abs(vertex.y-100)<1e-8);
api.objects[1].x=200;api.draw();assert.ok(Math.abs(vertex.x-200)<1e-8);assert.ok(Math.abs(vertex.y-200)<1e-8);
// A perpendicular foot follows its point and its supporting line.
api.objects=[];tool('point',p(50,50),p(0,0),p(100,0));tool('line',p(0,0),p(100,0));tool('foot',p(50,50),p(30,0));
const perpendicular=api.objects.find(o=>o.label==='Perpendicular segment'),foot=api.objects.find(o=>o.id===perpendicular.b);assert.equal(foot.x,50);assert.equal(foot.y,0);
api.objects[1].y=10;api.objects[2].y=10;api.draw();assert.equal(foot.y,10);
console.log('Dynamic constructions and transformations: OK');
