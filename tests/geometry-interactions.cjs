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
  globalThis.api={setTool(t){tool=t;pending=[]},construct,draw,get objects(){return objects},set objects(v){objects=v},intersections,nearest};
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
console.log('Dynamic constructions and transformations: OK');
