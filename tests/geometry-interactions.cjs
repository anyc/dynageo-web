const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = new Map();
let transform=[1,0,0,1,0,0],stack=[],arcs=[],fills=[],strokes=[],texts=[];
function multiply(m,n){return [m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]]}
const canvasMethods={measureText(text){return {width:String(text).length*7}},setTransform(...m){transform=m},save(){stack.push(transform.slice())},restore(){transform=stack.pop()},translate(x,y){transform=multiply(transform,[1,0,0,1,x,y])},scale(x,y){transform=multiply(transform,[x,0,0,y,0,0])},transform(...m){transform=multiply(transform,m)},clearRect(){arcs=[];fills=[];strokes=[];texts=[]},fillText(text,x,y){texts.push({text:String(text),x:transform[0]*x+transform[2]*y+transform[4],y:transform[1]*x+transform[3]*y+transform[5]})},fill(){fills.push(this.fillStyle)},stroke(){strokes.push(this.strokeStyle)},arc(x,y){arcs.push({x:transform[0]*x+transform[2]*y+transform[4],y:transform[1]*x+transform[3]*y+transform[5]})}};
const context = new Proxy(canvasMethods, { get: (target, key) => target[key] || (() => {}) });
function makeElement() {return {
    listeners:{}, addEventListener(type,handler,options){this.listeners[type]={handler,options}}, textContent: '', innerHTML: '', style: {}, dataset: {}, classList: {toggle(){}},children:[],attributes:{},get firstElementChild(){return this.children[0]},
    clientWidth: 800, clientHeight: 600, getContext: () => context,
    getBoundingClientRect: () => ({width:800,height:600,left:0,top:0}),
    showModal(){this.open=true}, close(){this.open=false}, setPointerCapture(){}, contains(){return false}, focus(){this.focused=true}, setAttribute(k,v){this.attributes[k]=v}, append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},click(){ this.onclick?.(); }
  }}
function element(selector) {
  if (!elements.has(selector)) elements.set(selector,makeElement());
  return elements.get(selector);
}
const markup=fs.readFileSync('index.html','utf8');
const options=[...markup.matchAll(/<button class="menu-tool" type="button" data-tool="([^"]+)" data-label="([^"]+)"/g)].map(m=>({value:m[1],textContent:m[2]}));
const toolNames=options.map(o=>o.value);
const german=require('../translations.js').de;for(const label of [...options.map(o=>o.textContent),...[...markup.matchAll(/data-i18n="([^"]+)"/g)].map(m=>m[1])])assert.ok(german[label],`Missing German translation: ${label}`);
assert.equal(new Set(toolNames).size,toolNames.length);
assert.ok((markup.match(/class="tool-menu-group"/g)||[]).length>=5);
const tools = options.map(option => {const el=element(`tool:${option.value}`);el.dataset.tool=option.value;el.dataset.label=option.textContent;return el});
for(const name of toolNames){const svg=fs.readFileSync(`assets/legacy-icons-svg/${name}.svg`,'utf8');assert.match(svg,/viewBox="0 0 32 32"/);assert.match(svg,/<path /);assert.doesNotMatch(svg,/<image/)}
require('../expressions.js');
require('../geometry.js');
require('../rational.js');
const listeners={},docListeners={};
const sandbox = {DynaTranslations:require('../translations.js'),DynaExpressions:globalThis.DynaExpressions,DynaGeometry:globalThis.DynaGeometry,DynaRational:globalThis.DynaRational,document:{querySelector:element,querySelectorAll:s=>s==='.menu-tool'?tools:[],createElement:makeElement,addEventListener(type,callback){docListeners[type]=callback}},
  addEventListener(type,callback){listeners[type]=callback}, devicePixelRatio:1, prompt:()=>null, confirm:()=>true, localStorage:{values:new Map(),getItem(k){return this.values.has(k)?this.values.get(k):null},setItem(k,v){this.values.set(k,v)}}, console, Math, Date, Blob, URL, Image:class{constructor(){this.complete=true;this.naturalWidth=10}}, FileReader:class{readAsDataURL(){this.result='data:image/png;base64,AA==';this.onload()}}};
let source=fs.readFileSync('app.js','utf8');
sandbox.updateCount=0;
source=source.replace('function updateDerivedPoints() {', 'function updateDerivedPoints() { globalThis.updateCount++;');
source=source.replace(/\}\)\(\);\s*$/, `globalThis.api={setTool,reloadFavorites(){loadFavorites();renderFavorites()},construct,draw(){geometryDirty=true;curveLengthCache.clear();draw()},redraw:draw,setSelected(id){selected=id},expressionValues,hoverTarget,visibleLine,overlapStatus,previewIntersections,lengthOf,deleteObject,get objects(){return objects},set objects(v){objects=v;geometryDirty=true;curveLengthCache.clear()},intersections,nearest};
})();`);
vm.runInNewContext(source,sandbox);
const api=sandbox.api;
const favoriteLabel=item=>item.children[0].children[1].textContent;
assert.ok(element('#favoriteTools').children.some(item=>favoriteLabel(item)==='Delete'&&item.children[0].children[0].src.endsWith('/delete.svg')));
tools.find(t=>t.dataset.tool==='midpoint').click();assert.equal(element('#activeToolLabel').textContent,'Midpoint');assert.ok(element('#activeToolIcon').src.endsWith('/midpoint.svg'));assert.equal(element('#toolMenuSummary').focused,true);element('#toolMenu').open=true;docListeners.click({target:{}});assert.equal(element('#toolMenu').open,false);element('#toolMenu').open=true;listeners.keydown({target:{matches:()=>false},key:'Escape',ctrlKey:false,metaKey:false,altKey:false});assert.equal(element('#toolMenu').open,false);assert.equal(element('#toolMenuSummary').focused,true);assert.match(element('#hint').textContent,/midpoint/);listeners.keydown({target:{matches:()=>false},key:'l',ctrlKey:false,metaKey:false,altKey:false});assert.equal(element('#activeToolLabel').textContent,'Line');api.setTool('midpoint');element('#favoriteToggle').click();assert.ok(element('#favoriteTools').children.some(item=>favoriteLabel(item)==='Midpoint'));assert.ok(JSON.parse(sandbox.localStorage.getItem('dynageoweb.favoriteTools.v1')).includes('midpoint'));api.reloadFavorites();let midpointFavorite=element('#favoriteTools').children.find(item=>favoriteLabel(item)==='Midpoint');assert.ok(midpointFavorite);midpointFavorite.children[0].click();assert.equal(element('#activeToolLabel').textContent,'Midpoint');midpointFavorite.children[1].click();assert.ok(!JSON.parse(sandbox.localStorage.getItem('dynageoweb.favoriteTools.v1')).includes('midpoint'));sandbox.localStorage.setItem('dynageoweb.favoriteTools.v1','[]');api.reloadFavorites();assert.equal(element('#favoriteTools').children.length,0);const originalSetItem=sandbox.localStorage.setItem;sandbox.localStorage.setItem=()=>{throw Error('storage blocked')};api.setTool('point');element('#favoriteToggle').click();assert.match(element('#status').textContent,/storage is unavailable/);sandbox.localStorage.setItem=originalSetItem;api.setTool('delete');element('#favoriteToggle').click();assert.ok(element('#favoriteTools').children.some(item=>favoriteLabel(item)==='Delete'));
function tool(name, ...points){api.setTool(name);for(const p of points) api.construct(p)}
const p=(x,y)=>({x,y});
// Switching language updates tools, prompts, status and favorites without interrupting construction.
api.objects=[];api.setTool('segment');api.construct(p(0,0));element('#language').onchange({target:{value:'de'}});assert.equal(sandbox.localStorage.getItem('dynageoweb.language.v1'),'de');assert.equal(element('#activeToolLabel').textContent,'Strecke');assert.ok(element('#favoriteTools').children.some(item=>favoriteLabel(item)==='Löschen'));assert.match(element('#hint').textContent,/Punkte/);api.construct(p(80,0));assert.ok(api.objects.some(o=>o.type==='segment'));api.setTool('coordinates');let promptMessages=[];sandbox.prompt=(message)=>{promptMessages.push(message);return null};api.construct(p(0,0));assert.equal(promptMessages[0],'X-Koordinate');element('#gridSnap').click();assert.equal(element('#gridSnap').textContent,'Fangen: an');assert.equal(element('#status').textContent,'Rasterfang eingeschaltet');element('#gridSnap').click();element('#language').onchange({target:{value:'en'}});assert.equal(element('#activeToolLabel').textContent,'Coordinates');assert.equal(sandbox.localStorage.getItem('dynageoweb.language.v1'),'en');api.objects=[];api.draw();
// Axis labels use drawing coordinates and keep positive y above the origin.
api.objects=[];api.draw();assert.equal(texts.length,0);element('#axisLabels').click();assert.equal(element('#axisLabels').attributes['aria-pressed'],'true');assert.ok(texts.some(t=>t.text==='1'&&t.x>400&&t.y>300));assert.ok(texts.some(t=>t.text==='1'&&t.x>400&&t.y<300));assert.ok(texts.some(t=>t.text==='-1'&&t.x>400&&t.y>300));element('#zoomIn').click();assert.ok(texts.some(t=>t.text==='1'&&t.x>400&&t.y<300));element('#axisLabels').click();assert.equal(element('#axisLabels').attributes['aria-pressed'],'false');assert.equal(texts.length,0);element('#fit').click();
// Axis labels leave enough horizontal space for the actual rendered numbers.
api.objects=[];api.setTool('select');element('#axisLabels').click();const axisWheel=element('#board').listeners.wheel;for(let i=0;i<5;i++)axisWheel.handler({clientX:400,clientY:300,deltaY:-500,deltaMode:0,preventDefault(){}});function checkAxisSpacing(){const labels=texts.filter(t=>Math.abs(t.y-314)<1e-7).sort((a,b)=>a.x-b.x);assert.ok(labels.length>2);for(let i=1;i<labels.length;i++)assert.ok(labels[i].x-labels[i-1].x>=labels[i-1].text.length*7+8,`overlapping axis labels ${labels[i-1].text} and ${labels[i].text}`)}checkAxisSpacing();element('#board').onpointerdown({pointerId:1,clientX:400,clientY:500});element('#board').onpointermove({clientX:600,clientY:500});element('#board').onpointerup();checkAxisSpacing();element('#axisLabels').click();element('#fit').click();
// Wheel zoom keeps the pointer anchored and snapping follows the visible grid.
api.objects=[];tool('point',p(100,0));const wheel=element('#board').listeners.wheel;assert.equal(wheel.options.passive,false);let wheelPrevented=false;wheel.handler({clientX:500,clientY:300,deltaY:-500,deltaMode:0,preventDefault(){wheelPrevented=true}});assert.ok(wheelPrevented);assert.ok(arcs.some(q=>Math.abs(q.x-500)<1e-7&&Math.abs(q.y-300)<1e-7));element('#gridSnap').click();tool('point',p(26,0));assert.equal(api.objects.at(-1).x,20);wheel.handler({clientX:500,clientY:300,deltaY:500,deltaMode:0,preventDefault(){}});wheel.handler({clientX:500,clientY:300,deltaY:500,deltaMode:0,preventDefault(){}});tool('point',p(26,0));assert.equal(api.objects.at(-1).x,0);element('#gridSnap').click();element('#fit').click();
// Object colors render immediately and participate in undo and redo.
api.objects=[];tool('point',p(0,0),p(100,0));tool('segment',p(0,0),p(100,0));
api.setSelected(api.objects[0].id);api.draw();assert.equal(element('#objectColor').value,'#287d72');assert.equal(element('#objectColor').disabled,false);
const colorPicker=element('#objectColor');colorPicker.value='#ef1234';colorPicker.onchange({target:colorPicker});assert.equal(api.objects[0].color,'#ef1234');assert.ok(fills.includes('#ef1234'));
element('#undo').click();assert.equal(api.objects[0].color,undefined);element('#redo').click();assert.equal(api.objects[0].color,'#ef1234');
api.setSelected(api.objects[0].id);api.draw();element('#resetColor').click();assert.equal(api.objects[0].color,undefined);assert.equal(colorPicker.value,'#287d72');
api.setSelected(api.objects[2].id);api.draw();colorPicker.value='#1234ab';colorPicker.onchange({target:colorPicker});assert.equal(api.objects[2].color,'#1234ab');assert.ok(strokes.includes('#1234ab'));
api.setSelected(null);api.draw();assert.equal(colorPicker.disabled,true);
api.objects=[];api.draw();
const updateBaseline=sandbox.updateCount;api.redraw();api.redraw();assert.equal(sandbox.updateCount,updateBaseline);
const clipped=api.visibleLine(p(0,0),p(.001,0));assert.ok(Math.abs(clipped[0].x+400)<1e-8);assert.ok(Math.abs(clipped[1].x-400)<1e-8);const clippedRay=api.visibleLine(p(0,0),p(.001,0),true);assert.equal(clippedRay[0].x,0);assert.equal(clippedRay[1].x,400);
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
// Affine maps preserve an arc as a constrained elliptical arc.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,100));tool('arc',p(0,0),p(100,0),p(0,100));
sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(70.71,70.71));const ellipticalArc=api.objects.find(o=>o.type==='ellipsearc');assert.ok(ellipticalArc);
tool('onshape',p(141.42,70.71));const onArc=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(onArc.dependency.object,ellipticalArc.id);assert.ok(Math.abs(onArc.x-141.42)<0.1);assert.ok(Math.abs(onArc.y-70.71)<0.1);
// Inverting a line creates a circle that responds to line movement.
api.objects=[];tool('point',p(0,0),p(100,0),p(200,-100),p(200,100));tool('circle',p(0,0),p(100,0));tool('line',p(200,-100),p(200,100));tool('invert',p(200,30),p(0,100));
const inverseLine=api.objects.find(o=>o.label==='L1⁻¹');assert.ok(inverseLine);let invCenter=api.objects.find(o=>o.id===inverseLine.a),invEdge=api.objects.find(o=>o.id===inverseLine.b);assert.equal(invCenter.x,25);assert.equal(invEdge.x-invCenter.x,25);
api.objects[2].x=100;api.objects[3].x=100;api.draw();assert.equal(invCenter.x,50);assert.equal(invEdge.x-invCenter.x,50);
// Line/ellipse intersections respect finite segment bounds.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(0,100));const ellipseForIntersection=api.objects.find(o=>o.type==='ellipse');
tool('point',p(-300,0),p(300,0));tool('segment',p(-300,0),p(300,0));const secant=api.objects.find(o=>o.type==='segment');let crossings=api.intersections(ellipseForIntersection,secant);assert.equal(crossings.length,2);assert.ok(Math.abs(crossings[0].x+200)<1e-7);assert.ok(Math.abs(crossings[1].x-200)<1e-7);const preview=api.previewIntersections(ellipseForIntersection,secant);assert.equal(api.previewIntersections(ellipseForIntersection,secant),preview);api.setTool('point');api.construct(p(350,200));assert.notEqual(api.previewIntersections(ellipseForIntersection,secant),preview);
api.objects.find(o=>o.id===secant.b).x=0;api.draw();crossings=api.intersections(ellipseForIntersection,secant);assert.equal(crossings.length,1);
// An inverted segment keeps its finite domain when intersected.
api.objects=[];tool('point',p(0,0),p(100,0),p(200,-100),p(200,100),p(-300,0),p(300,0));tool('circle',p(0,0),p(100,0));tool('segment',p(200,-100),p(200,100));tool('line',p(-300,0),p(300,0));tool('invert',p(200,30),p(0,100));
const invertedSegment=api.objects.find(o=>o.inverseDomain);assert.ok(invertedSegment);const xAxis=api.objects.find(o=>o.label==='L1');const segmentCrossings=api.intersections(invertedSegment,xAxis);assert.equal(segmentCrossings.length,1);assert.ok(Math.abs(segmentCrossings[0].x-50)<1e-7);const invertedLength=api.lengthOf(invertedSegment);assert.ok(invertedLength.approximate);assert.ok(Math.abs(invertedLength.value-50*Math.atan(4/3))<.001);tool('length',p(50,0));assert.ok(Math.abs(api.expressionValues().Length1-invertedLength.value/40)<1e-8);
// Inverting an ellipse yields a curve with exact line intersections.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(0,100));tool('invert',p(200,0),p(70.71,70.71));
const invertedEllipse=api.objects.find(o=>o.type==='inverseCurve');assert.ok(invertedEllipse);
tool('point',p(-200,0),p(200,0));tool('line',p(-200,0),p(200,0));const axis=api.objects.find(o=>o.type==='line');const inverseCrossings=api.intersections(invertedEllipse,axis);assert.equal(inverseCrossings.length,2);for(const v of inverseCrossings)assert.ok(Math.abs(Math.abs(v.x)-50)<1e-6);tool('intersection',p(150,0),p(0,100));const inverseIntersection=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(inverseIntersection.dependency.type,'intersection');assert.ok(!inverseIntersection.invalid);assert.ok(Math.abs(Math.abs(inverseIntersection.x)-50)<1e-6);sandbox.prompt=()=> '90';tool('rotate',p(0,100),p(0,0));const mappedCurve=api.objects.find(o=>o.type==='mappedCurve');assert.ok(mappedCurve);const mappedCrossings=api.intersections(mappedCurve,axis);assert.equal(mappedCrossings.length,2);for(const v of mappedCrossings)assert.ok(Math.abs(Math.abs(v.x)-100)<1e-5);const originalCircle=api.objects.find(o=>o.type==='circle');const curveCircleCrossings=api.intersections(mappedCurve,originalCircle);assert.equal(curveCircleCrossings.length,2);tool('onshape',p(0,100));const curvePoint=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(curvePoint.dependency.object,invertedEllipse.id);tool('tangent',p(0,100),p(0,100));const curveTangent=api.objects.filter(o=>o.label==='Tangent').at(-1);assert.ok(curveTangent);assert.ok(!api.objects.find(o=>o.id===curveTangent.b).invalid);
// A segment through the inversion center has an unbounded image.
api.objects=[];tool('point',p(0,0),p(0,100),p(-50,0),p(150,0));tool('circle',p(0,0),p(0,100));tool('segment',p(-50,0),p(150,0));tool('invert',p(125,0),p(0,100));const unbounded=api.objects.find(o=>o.inverseDomain);assert.ok(unbounded);assert.equal(api.lengthOf(unbounded),null);
// Polygon inversion creates one bounded image curve per edge.
api.objects=[];tool('point',p(0,0),p(100,0),p(200,0),p(300,0),p(200,100));tool('circle',p(0,0),p(100,0));tool('polygon',p(200,0),p(300,0),p(200,100),p(200,0));tool('invert',p(250,0),p(0,100));
const inverseEdges=api.objects.filter(o=>o.inverseDomain);assert.equal(inverseEdges.length,3);assert.ok(inverseEdges.every(o=>!o.hidden));const inversePolygonSnapshot=JSON.stringify({format:'DynaGeoWeb',version:1,name:'Inverted polygon',objects:api.objects});
// A normal is perpendicular to the tangent at a circle point.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));tool('normal',p(100,0),p(0,100));const normal=api.objects.find(o=>o.label==='Normal'),normalEnd=api.objects.find(o=>o.id===normal.b);assert.equal(normalEnd.y,0);assert.notEqual(normalEnd.x,100);
// A point and tangent remain attached to an affine ellipse.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(0,100));
tool('onshape',p(200,0));const ellipsePoint=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(ellipsePoint.x,200);
tool('tangent',p(200,0),p(141.42,70.71));const tangent=api.objects.find(o=>o.label==='Tangent');assert.ok(tangent);
let tangentDirection=api.objects.find(o=>o.id===tangent.b);assert.ok(Math.abs(tangentDirection.x-200)<1e-8);assert.notEqual(tangentDirection.y,0);
api.objects.find(o=>o.label==='A').x=10;api.draw();assert.ok(!ellipsePoint.invalid);assert.ok(!tangentDirection.invalid);
// Fixed-radius circles retain their radius when the center moves.
api.objects=[];tool('point',p(0,0));sandbox.prompt=()=> '1.25';tool('circlefixed',p(0,0));
const fixed=api.objects.find(o=>o.type==='circle');let fixedEdge=api.objects.find(o=>o.id===fixed.b);assert.equal(fixedEdge.x,50);
api.objects.find(o=>o.label==='A').x=20;api.draw();assert.equal(fixedEdge.x,70);
// Constrained points track a moving segment and can be released through point settings.
api.objects=[];tool('point',p(0,0),p(100,0));tool('segment',p(0,0),p(100,0));tool('onshape',p(50,0));
const constrained=api.objects.filter(o=>o.type==='point').at(-1);assert.equal(constrained.dependency.type,'onshape');
api.objects[1].x=200;api.draw();assert.equal(constrained.x,100);
api.setSelected(constrained.id);element('#pointOptions').click();assert.equal(element('#pointDialog').open,true);assert.equal(element('#pointFixed').disabled,true);assert.equal(element('#pointX').disabled,true);assert.equal(element('#pointRelease').hidden,false);element('#pointRelease').click();assert.equal(constrained.dependency,undefined);assert.equal(element('#pointX').disabled,false);element('#pointCancel').click();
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
// Parallel and perpendicular lines follow both the point and source line.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,50));tool('line',p(0,0),p(100,0));tool('parallel',p(0,50),p(50,0));tool('perpendicular',p(0,50),p(50,0));const derivedLines=api.objects.filter(o=>o.type==='line');assert.equal(derivedLines.length,3);const parallelEnd=api.objects.find(o=>o.id===derivedLines[1].b),perpendicularEnd=api.objects.find(o=>o.id===derivedLines[2].b);assert.equal(parallelEnd.y,50);assert.equal(perpendicularEnd.x,0);assert.equal(perpendicularEnd.y,150);api.objects[1].y=10;api.draw();assert.equal(parallelEnd.y,60);assert.equal(perpendicularEnd.x,-10);
// A fixed-length segment follows its direction point without changing length.
api.objects=[];tool('point',p(0,0),p(100,0));sandbox.prompt=()=> '0.75';tool('fixedsegment',p(0,0),p(100,0));const fixedSegment=api.objects.find(o=>o.label==='Fixed segment'),fixedEnd=api.objects.find(o=>o.id===fixedSegment.b);assert.equal(fixedEnd.x,30);api.objects[1].x=0;api.objects[1].y=100;api.draw();assert.equal(fixedEnd.x,0);assert.equal(fixedEnd.y,30);element('#undo').click();assert.ok(!api.objects.some(o=>o.label==='Fixed segment'));element('#redo').click();assert.ok(api.objects.some(o=>o.label==='Fixed segment'));
// Reflecting a segment tracks both its endpoints and its axis.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,50),p(100,50));tool('segment',p(0,0),p(100,0));tool('line',p(0,50),p(100,50));tool('reflect',p(50,0),p(50,50));const reflectedSegment=api.objects.find(o=>o.label.endsWith('′')&&o.type==='segment');assert.ok(reflectedSegment);const reflectedStart=api.objects.find(o=>o.id===reflectedSegment.a);assert.equal(reflectedStart.y,100);api.objects[2].y=60;api.objects[3].y=60;api.draw();assert.equal(reflectedStart.y,120);
// Dilation and repeated mapping operate on full shapes.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,100));tool('segment',p(100,0),p(0,100));sandbox.prompt=()=> '2';tool('dilate',p(50,50),p(0,0));const scaled=api.objects.find(o=>o.type==='segment'&&o.label.endsWith('′'));assert.ok(scaled);assert.equal(api.objects.find(o=>o.id===scaled.a).x,200);tool('repeatmap',p(150,50));assert.equal(api.objects.filter(o=>o.type==='segment'&&o.label.endsWith('′')).length,2);
// A straight angle has a valid perpendicular bisector.
api.objects=[];tool('point',p(-100,0),p(0,0),p(100,0));tool('anglebisector',p(-100,0),p(0,0),p(100,0));const straightBisector=api.objects.find(o=>o.label==='Angle bisector'),bisectorDirection=api.objects.find(o=>o.id===straightBisector.b);assert.ok(!bisectorDirection.invalid);assert.equal(bisectorDirection.x,0);assert.ok(Math.abs(bisectorDirection.y)>1);
// A regular polygon follows both defining vertices.
api.objects=[];tool('point',p(0,0),p(100,0));sandbox.prompt=()=> '4';tool('regular',p(0,0),p(100,0));
const square=api.objects.find(o=>o.type==='polygon');assert.equal(square.points.length,4);
const vertex=api.objects.find(o=>o.id===square.points[2]);assert.ok(Math.abs(vertex.x-100)<1e-8);assert.ok(Math.abs(vertex.y-100)<1e-8);
api.objects[1].x=200;api.draw();assert.ok(Math.abs(vertex.x-200)<1e-8);assert.ok(Math.abs(vertex.y-200)<1e-8);
// A perpendicular foot follows its point and its supporting line.
api.objects=[];tool('point',p(50,50),p(0,0),p(100,0));tool('line',p(0,0),p(100,0));tool('foot',p(50,50),p(30,0));
const perpendicular=api.objects.find(o=>o.label==='Perpendicular segment'),foot=api.objects.find(o=>o.id===perpendicular.b);assert.equal(foot.x,50);assert.equal(foot.y,0);
api.objects[1].y=10;api.objects[2].y=10;api.draw();assert.equal(foot.y,10);
// Measurements can drive expressions and update when their endpoints move.
api.objects=[];tool('point',p(0,0),p(100,0));tool('distance',p(0,0),p(100,0));
api.objects.push({id:9999,type:'expression',name:'twice',label:'twice',expression:'2*Distance1',x:0,y:0});
assert.equal(api.expressionValues().twice,5);api.objects[1].x=150;api.draw();assert.equal(api.expressionValues().twice,7.5);
// Polar and pole constructions follow the defining circle and line.
api.objects=[];tool('point',p(0,0),p(100,0),p(200,0));tool('circle',p(0,0),p(100,0));tool('polar',p(200,0),p(0,100));
const polar=api.objects.find(o=>o.label==='Polar');assert.ok(polar);assert.equal(api.objects.find(o=>o.id===polar.a).x,50);
api.objects.find(o=>o.label==='C').x=400;api.draw();assert.equal(api.objects.find(o=>o.id===polar.a).x,25);
tool('pole',p(25,30),p(0,100));const pole=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.ok(Math.abs(pole.x-400)<1e-7);
// Poles and polars also work for ellipses, including dynamic updates.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));sandbox.prompt=()=> '2,0,0,1,0,0';tool('affine',p(0,100));tool('point',p(400,0));tool('polar',p(400,0),p(141.42,70.71));const ellipsePolar=api.objects.find(o=>o.label==='Polar');assert.ok(ellipsePolar);const ellipsePolarBase=api.objects.find(o=>o.id===ellipsePolar.a);assert.ok(Math.abs(ellipsePolarBase.x-100)<1e-7);tool('pole',p(100,30),p(141.42,70.71));const ellipsePole=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.ok(Math.abs(ellipsePole.x-400)<1e-7);api.objects.find(o=>o.label==='B').x=80;api.draw();assert.ok(Math.abs(ellipsePolarBase.x-64)<1e-7);assert.ok(Math.abs(ellipsePole.x-400)<1e-7);
// The radical axis follows two circles as their centers move.
api.objects=[];tool('point',p(0,0),p(0,100),p(100,0),p(200,0));tool('circle',p(0,0),p(0,100));tool('circle',p(100,0),p(200,0));tool('radical',p(-100,0),p(200,0));const radical=api.objects.find(o=>o.label==='Radical axis');assert.ok(radical);const radicalBase=api.objects.find(o=>o.id===radical.a);assert.equal(radicalBase.x,50);api.objects[2].x=120;api.objects[3].x=220;api.draw();assert.equal(radicalBase.x,60);const radicalSnapshot=JSON.stringify({format:'DynaGeoWeb',version:1,name:'Radical axis',objects:api.objects});
// A chord is bounded by both intersections and moves with its line.
api.objects=[];tool('point',p(0,0),p(100,0),p(-150,50),p(150,50));tool('circle',p(0,0),p(100,0));tool('line',p(-150,50),p(150,50));tool('chord',p(0,100),p(0,50));
const chord=api.objects.find(o=>o.label==='Chord');assert.ok(chord);let chordEnd=api.objects.find(o=>o.id===chord.a);assert.ok(Math.abs(Math.abs(chordEnd.x)-Math.sqrt(7500))<1e-7);
api.objects[2].y=60;api.objects[3].y=60;api.draw();assert.ok(Math.abs(Math.abs(chordEnd.x)-80)<1e-7);
// Points can be bound to polygon edges and follow their vertices.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,100));tool('polygon',p(0,0),p(100,0),p(0,100),p(0,0));tool('onshape',p(50,0));const edgePoint=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(edgePoint.x,50);api.objects[1].x=200;api.draw();assert.equal(edgePoint.x,100);
// Angle measurements and marks follow all three points.
api.objects=[];tool('point',p(100,0),p(0,0),p(0,100));tool('angle',p(100,0),p(0,0),p(0,100));assert.equal(api.expressionValues().Angle1,90);api.objects[2].x=100;api.draw();assert.ok(Math.abs(api.expressionValues().Angle1-45)<1e-8);
// Areas and measured segment lengths update with their defining points.
api.objects=[];tool('point',p(0,0),p(100,0));tool('circle',p(0,0),p(100,0));tool('area',p(0,100));assert.ok(Math.abs(api.expressionValues().Area1-Math.PI*10000/1600)<1e-7);
api.objects[1].x=50;api.draw();assert.ok(Math.abs(api.expressionValues().Area1-Math.PI*2500/1600)<1e-7);
tool('segment',p(0,0),p(50,0));api.setTool('length');assert.equal(api.hoverTarget(p(25,0)).type,'segment');assert.equal(api.hoverTarget(p(0,50)).type,'circle');tool('length',p(25,0));assert.equal(api.expressionValues().Length1,1.25);tool('length',p(0,50));assert.ok(Math.abs(api.expressionValues().Length2-2.5*Math.PI)<1e-7);
// Every drag update recomputes dependent geometry, not just the first one.
api.objects=[];tool('point',p(0,0),p(100,0));tool('midpoint',p(0,0),p(100,0));api.setTool('select');element('#board').onpointerdown({pointerId:1,clientX:500,clientY:300});element('#board').onpointermove({clientX:550,clientY:300});assert.equal(api.objects[2].x,75);element('#board').onpointermove({clientX:600,clientY:300});assert.equal(api.objects[2].x,100);element('#board').onpointerup();
// Pointer input and grid snapping use the same world coordinates.
api.objects=[];api.setTool('point');element('#gridSnap').click();element('#board').onpointerdown({pointerId:1,clientX:433,clientY:348});assert.equal(element('#board').focused,true);assert.equal(api.objects[0].x,40);assert.equal(api.objects[0].y,40);assert.ok(arcs.some(p=>p.x===440&&p.y===340));api.objects=[];tool('segment',p(33,48),p(110,82));assert.equal(api.objects[0].x,40);assert.equal(api.objects[0].y,40);assert.equal(api.objects[1].x,120);assert.equal(api.objects[1].y,80);assert.ok(api.objects.some(o=>o.type==='segment'));api.setTool('select');element('#board').onpointerdown({pointerId:1,clientX:440,clientY:340});element('#board').onpointermove({clientX:473,clientY:393});element('#board').onpointerup();assert.equal(api.objects[0].x,80);assert.equal(api.objects[0].y,80);element('#gridSnap').click();api.objects=[];api.setTool('point');element('#zoomIn').click();element('#board').onpointerdown({pointerId:1,clientX:523,clientY:348});assert.ok(arcs.some(p=>Math.abs(p.x-523)<1e-8&&Math.abs(p.y-348)<1e-8));element('#fit').click();
// Coordinate entry and numeric annotations retain their values.
api.objects=[];let replies=['12.5','-4'];sandbox.prompt=()=>replies.shift();tool('coordinates',p(0,0));assert.equal(api.objects[0].x,500);assert.equal(api.objects[0].y,160);assert.equal(api.expressionValues().A_x,12.5);assert.equal(api.expressionValues().A_y,-4);api.setSelected(api.objects[0].id);element('#pointOptions').click();element('#pointY').value='5';element('#pointForm').onsubmit({preventDefault(){}});assert.equal(api.objects[0].y,-200);assert.equal(api.expressionValues().A_y,5);
replies=['n1','3'];sandbox.prompt=()=>replies.shift();tool('number',p(30,30));replies=['twice','n1*2'];tool('expression',p(40,40));assert.equal(api.expressionValues().twice,6);
sandbox.prompt=()=> 'Updated comment';tool('comment',p(50,50));assert.ok(api.objects.some(o=>o.type==='comment'&&o.text==='Updated comment'));
// Collinear objects distinguish a shared endpoint from an overlap.
api.objects=[{id:1,type:'point',label:'A',x:0,y:0},{id:2,type:'point',label:'B',x:100,y:0},{id:3,type:'point',label:'C',x:100,y:0},{id:4,type:'point',label:'D',x:200,y:0},{id:5,type:'segment',label:'s',a:1,b:2},{id:6,type:'segment',label:'t',a:3,b:4}];let collinear=api.intersections(api.objects[4],api.objects[5]);assert.equal(collinear.length,1);assert.equal(collinear[0].x,100);api.objects[2].x=50;assert.equal(api.intersections(api.objects[4],api.objects[5]).length,0);assert.equal(api.overlapStatus(api.objects[4],api.objects[5]),true);api.objects[2].x=150;assert.equal(api.overlapStatus(api.objects[4],api.objects[5]),false);
// Small but perpendicular defining vectors still intersect.
api.objects=[{id:1,type:'point',label:'A',x:0,y:0},{id:2,type:'point',label:'B',x:.00001,y:0},{id:3,type:'point',label:'C',x:.000005,y:-.00001},{id:4,type:'point',label:'D',x:.000005,y:.00001},{id:5,type:'line',label:'g',a:1,b:2},{id:6,type:'line',label:'h',a:3,b:4}];const tiny=api.intersections(api.objects[4],api.objects[5]);assert.equal(tiny.length,1);assert.ok(Math.abs(tiny[0].x-.000005)<1e-12);
// Undefined geometry propagates through later constructions and recovers.
api.objects=[{id:1,type:'point',label:'A',x:0,y:0},{id:2,type:'point',label:'B',x:5,y:0},{id:3,type:'point',label:'C',x:6,y:0},{id:4,type:'point',label:'D',x:11,y:0},{id:5,type:'circle',label:'c1',a:1,b:2},{id:6,type:'circle',label:'c2',a:3,b:4},{id:7,type:'point',label:'E',x:3,y:4,dependency:{type:'intersection',objects:[5,6],branch:0}},{id:8,type:'point',label:'F',x:0,y:10},{id:9,type:'line',label:'g',a:7,b:8},{id:10,type:'point',label:'G',x:-10,y:0},{id:11,type:'point',label:'H',x:10,y:0},{id:12,type:'line',label:'h',a:10,b:11},{id:13,type:'point',label:'I',x:0,y:0,dependency:{type:'intersection',objects:[9,12],branch:0}}];api.draw();assert.ok(!api.objects[12].invalid);api.objects[2].x=20;api.objects[3].x=25;api.draw();assert.equal(api.objects[6].invalid,true);assert.equal(api.objects[12].invalid,true);api.objects[2].x=6;api.objects[3].x=11;api.draw();assert.ok(!api.objects[6].invalid);assert.ok(!api.objects[12].invalid);
// Distinct composite curves intersect through their rational construction history.
api.objects=[{id:101,type:'point',label:'A',x:0,y:0},{id:102,type:'point',label:'B',x:2,y:0},{id:103,type:'point',label:'C',x:0,y:1},{id:104,type:'ellipse',label:'e',a:101,b:102,c:103},{id:105,type:'point',label:'D',x:1,y:0},{id:106,type:'circle',label:'c',a:101,b:105},{id:107,type:'inverseCurve',label:'inverse',inverseDomain:{source:104,circle:106}},{id:108,type:'mappedCurve',label:'shifted',mappedDomain:{source:107,spec:{kind:'translate',from:101,to:105}}}];api.draw();const composed=api.intersections(api.objects[6],api.objects[7]);assert.equal(composed.length,3);for(const p of composed){const d=p.x*p.x+p.y*p.y,dx=p.x-1,e=dx*dx+p.y*p.y;assert.ok(Math.abs((p.x/d)**2/4+(p.y/d)**2-1)<1e-5);assert.ok(Math.abs((dx/e)**2/4+(p.y/e)**2-1)<1e-5)}
// Affine-map coefficients use the same upward-positive y axis as coordinate entry.
api.objects=[];tool('point',p(20,-30));sandbox.prompt=()=> '1,2,3,7,3,4';tool('affine',p(20,-30));const affinePoint=api.objects.filter(o=>o.type==='point'&&!o.hidden).at(-1);assert.equal(affinePoint.x,200);assert.equal(affinePoint.y,-430);const beforeInvalidAffine=api.objects.length;sandbox.prompt=()=> '1,,0,1,0,0';tool('affine',p(20,-30));assert.equal(api.objects.length,beforeInvalidAffine);assert.match(element('#status').textContent,/six numbers/);
// Fixed points cannot be dragged; text and images are saved as objects.
api.objects=[];tool('point',p(0,0));api.setSelected(api.objects[0].id);element('#pointOptions').click();element('#pointFixed').checked=true;element('#pointForm').onsubmit({preventDefault(){}});api.setTool('select');element('#board').onpointerdown({pointerId:1,clientX:400,clientY:300});element('#board').onpointermove({clientX:430,clientY:340});element('#board').onpointerup();assert.equal(api.objects[0].x,0);assert.equal(api.objects[0].y,0);
sandbox.prompt=()=> 'Label';tool('text',p(20,20));assert.ok(api.objects.some(o=>o.type==='text'&&o.text==='Label'));tool('image',p(30,30));element('#imageFile').onchange({target:{files:[{}],value:'image.png'}});assert.ok(api.objects.some(o=>o.type==='image'&&o.data.startsWith('data:image/')));
// The app connects deep numerical intersections to its dynamic model.
api.objects=[{id:1,type:'point',label:'A',x:0,y:0},{id:2,type:'point',label:'B',x:2,y:0},{id:3,type:'point',label:'C',x:0,y:1},{id:4,type:'ellipse',label:'e',a:1,b:2,c:3}];let sourceId=4,known={x:2*Math.cos(.47),y:Math.sin(.47)};for(let i=0;i<7;i++){const c={id:200+i*4,type:'point',label:'C'+i,x:3*Math.cos(i*1.5+.3),y:3*Math.sin(i*1.5+.3)},edge={id:201+i*4,type:'point',label:'E'+i,x:c.x+1.5,y:c.y},circle={id:202+i*4,type:'circle',label:'c'+i,a:c.id,b:edge.id},curve={id:203+i*4,type:'inverseCurve',label:'i'+i,inverseDomain:{source:sourceId,circle:circle.id}};api.objects.push(c,edge,circle,curve);sourceId=curve.id;const dx=known.x-c.x,dy=known.y-c.y,d=dx*dx+dy*dy;known={x:c.x+2.25*dx/d,y:c.y+2.25*dy/d}}const pa={id:400,type:'point',label:'P',x:known.x-1,y:known.y-.37},pb={id:401,type:'point',label:'Q',x:known.x+1,y:known.y+.37},deepLine={id:402,type:'line',label:'g',a:pa.id,b:pb.id};api.objects.push(pa,pb,deepLine);const deepCurve=api.objects.find(o=>o.id===sourceId),deepCrossings=api.intersections(deepCurve,deepLine);const branch=deepCrossings.findIndex(p=>Math.hypot(p.x-known.x,p.y-known.y)<1e-4);assert.ok(branch>=0);const deepPoint={id:403,type:'point',label:'R',x:deepCrossings[branch].x,y:deepCrossings[branch].y,dependency:{type:'intersection',objects:[deepCurve.id,deepLine.id],branch,rawBranch:branch}};api.objects.push(deepPoint);pa.y+=1e-8;pb.y+=1e-8;api.draw();assert.ok(!deepPoint.invalid);assert.ok(Math.abs((deepPoint.y-pa.y)-.37*(deepPoint.x-pa.x))<1e-5);
// Deleting a point asks before deleting dependent geometry and expressions.
api.objects=[];tool('point',p(0,0),p(100,0));tool('line',p(0,0),p(100,0));tool('midpoint',p(0,0),p(100,0));tool('distance',p(0,0),p(100,0));replies=['f','Distance1+A_x'];sandbox.prompt=()=>replies.shift();tool('expression',p(200,200));tool('delete',p(0,0));assert.equal(api.objects.length,6);assert.match(element('#deleteDialogDescription').textContent,/4 dependent objects/);element('#deleteCancel').click();assert.equal(api.objects.length,6);tool('delete',p(0,0));element('#deleteAll').click();assert.equal(api.objects.length,1);assert.equal(api.objects[0].label,'B');element('#undo').click();assert.equal(api.objects.length,6);element('#redo').click();assert.equal(api.objects.length,1);api.setSelected(api.objects[0].id);let prevented=false;listeners.keydown({target:{matches:()=>false},key:'Delete',preventDefault(){prevented=true}});assert.ok(prevented);assert.equal(api.objects.length,0);element('#undo').click();assert.equal(api.objects.length,1);
// Keeping dependents hides only the chosen object and retains its dynamic and expression references.
api.objects=[];tool('point',p(0,0),p(80,0));tool('line',p(0,0),p(80,0));tool('midpoint',p(0,0),p(80,0));tool('distance',p(0,0),p(80,0));replies=['f','Distance1+A_x'];sandbox.prompt=()=>replies.shift();tool('expression',p(200,200));const retainedPointId=api.objects[0].id;api.deleteObject(api.objects[0]);element('#deleteOnly').click();assert.equal(api.objects.find(o=>o.id===retainedPointId).retainedForDependencies,true);assert.equal(api.objects.filter(o=>!o.hidden).length,5);assert.equal(api.expressionValues().f,2);api.objects.find(o=>o.label==='B').x=160;api.draw();assert.equal(api.objects.find(o=>o.dependency?.type==='midpoint').x,80);assert.equal(api.expressionValues().f,4);tool('point',p(240,0));assert.equal(api.objects.at(-1).label,'D');element('#undo').click();element('#undo').click();assert.equal(api.objects.find(o=>o.id===retainedPointId).hidden,undefined);element('#redo').click();assert.equal(api.objects.find(o=>o.id===retainedPointId).hidden,true);const retainedSaved=JSON.stringify({format:'DynaGeoWeb',version:1,name:'Retained',objects:api.objects});
// A deleted numeric source stays available to expressions without remaining visible.
api.objects=[{id:8101,type:'number',label:'n',name:'n',value:7,x:0,y:0},{id:8102,type:'expression',label:'f',name:'f',expression:'n*2',x:50,y:50},{id:8103,type:'point',label:'A',x:100,y:100}];api.draw();api.deleteObject(api.objects[0]);element('#deleteOnly').click();assert.equal(api.expressionValues().f,14);assert.ok(!texts.some(t=>t.text==='n = 7'));api.deleteObject(api.objects.find(o=>o.id===8103));assert.ok(api.objects.some(o=>o.id===8101));assert.equal(api.expressionValues().f,14);
// Measurement labels are selectable and deletable directly on the canvas.
api.objects=[];tool('point',p(0,0),p(100,0));tool('distance',p(0,0),p(100,0));api.setTool('delete');assert.equal(api.hoverTarget(p(75,-10)).type,'distance');api.construct(p(75,-10));assert.equal(api.objects.filter(o=>o.type==='distance').length,0);assert.equal(api.objects.filter(o=>o.type==='point').length,2);
// Scientific notation is not mistaken for a variable reference when deleting.
api.objects=[{id:900,type:'number',label:'e10',name:'e10',value:7,x:0,y:0},{id:901,type:'expression',label:'f',name:'f',expression:'1e10',x:20,y:20}];api.deleteObject(api.objects[0]);assert.equal(api.objects.length,1);assert.equal(api.objects[0].label,'f');
// Removing a transformed figure discards its unused hidden helper points.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,50),p(100,50));tool('segment',p(0,0),p(100,0));tool('line',p(0,50),p(100,50));tool('reflect',p(50,0),p(50,50));const mappedForDeletion=api.objects.find(o=>o.type==='segment'&&o.label.endsWith('′'));assert.ok(mappedForDeletion);api.deleteObject(mappedForDeletion);assert.equal(api.objects.filter(o=>o.hidden).length,0);assert.ok(api.objects.some(o=>o.type==='segment'));
// Older transformed figures without explicit ownership still follow source deletion.
api.objects=[];tool('point',p(0,0),p(100,0),p(0,50),p(100,50));tool('segment',p(0,0),p(100,0));tool('line',p(0,50),p(100,50));tool('reflect',p(50,0),p(50,50));const oldMapped=api.objects.find(o=>o.type==='segment'&&o.label.endsWith('′'));delete oldMapped.sourceObject;const originalSegment=api.objects.find(o=>o.type==='segment'&&!o.label.endsWith('′'));api.deleteObject(originalSegment);element('#deleteAll').click();assert.ok(!api.objects.some(o=>o.type==='segment'));
// Inverted polygons saved before ownership metadata do not leave orphan images.
api.objects=[];tool('point',p(0,0),p(0,100),p(200,0),p(300,0),p(200,100));tool('circle',p(0,0),p(0,100));tool('polygon',p(200,0),p(300,0),p(200,100),p(200,0));tool('invert',p(250,0),p(0,100));for(const o of api.objects)if(o.hidden&&o.owner!=null)delete o.owner;const oldPolygon=api.objects.find(o=>o.type==='polygon');api.deleteObject(oldPolygon);element('#deleteAll').click();assert.ok(!api.objects.some(o=>o.inverseDomain));assert.ok(api.objects.some(o=>o.type==='circle'));
// Editable annotations respond to their own tools and to double-click in Select.
assert.doesNotMatch(markup,/id="editObject"/);
api.objects=[{id:9001,type:'text',label:'Text',text:'Before',x:10,y:10},{id:9002,type:'number',label:'n',name:'n',value:2,x:100,y:10},{id:9003,type:'image',label:'Image',data:'data:image/png;base64,AA==',x:200,y:10,width:30,height:20}];
api.setTool('text');assert.equal(api.hoverTarget(p(15,5)).id,9001);sandbox.prompt=()=> 'After';api.construct(p(15,5));assert.equal(api.objects.length,3);assert.equal(api.objects[0].text,'After');element('#undo').click();assert.equal(api.objects[0].text,'Before');element('#redo').click();assert.equal(api.objects[0].text,'After');
api.setTool('select');sandbox.prompt=()=> 'Double click';element('#board').ondblclick({clientX:415,clientY:305});assert.equal(api.objects[0].text,'Double click');
api.setTool('number');sandbox.prompt=()=> '7';api.construct(p(105,5));assert.equal(api.objects[1].value,7);assert.equal(api.objects.length,3);
api.setTool('image');let dimensions=['40','50'];sandbox.prompt=()=>dimensions.shift();api.construct(p(205,15));assert.equal(api.objects[2].width,40);assert.equal(api.objects[2].height,50);assert.equal(api.objects.length,3);
api.setTool('text');sandbox.prompt=()=> 'New label';api.construct(p(-200,-200));assert.equal(api.objects.length,4);assert.equal(api.objects[3].text,'New label');
// Opening a saved drawing restores dynamic relationships.
(async()=>{
  api.objects=[];await element('#file').onchange({target:{files:[{text:async()=>retainedSaved}],value:'retained.json'}});assert.equal(api.objects.find(o=>o.id===retainedPointId).hidden,true);assert.equal(api.expressionValues().f,4);
  api.objects=[];await element('#file').onchange({target:{files:[{text:async()=>radicalSnapshot}],value:'radical.json'}});assert.ok(api.objects.some(o=>o.label==='Radical axis'));
  api.objects=[];await element('#file').onchange({target:{files:[{text:async()=>inversePolygonSnapshot}],value:'polygon.json'}});assert.equal(api.objects.filter(o=>o.inverseDomain).length,3);
  api.objects=[{id:101,type:'point',label:'A',x:0,y:0},{id:102,type:'point',label:'B',x:2,y:0},{id:103,type:'point',label:'C',x:0,y:1},{id:104,type:'ellipse',label:'e',a:101,b:102,c:103},{id:105,type:'point',label:'D',x:1,y:0},{id:106,type:'circle',label:'c',a:101,b:105},{id:107,type:'inverseCurve',label:'inverse',inverseDomain:{source:104,circle:106}},{id:108,type:'mappedCurve',label:'shifted',mappedDomain:{source:107,spec:{kind:'translate',from:101,to:105}}}];const composedSaved=JSON.stringify({format:'DynaGeoWeb',version:1,name:'Curves',objects:api.objects});api.objects=[];await element('#file').onchange({target:{files:[{text:async()=>composedSaved}],value:'curves.json'}});assert.equal(api.objects.length,8);assert.equal(api.intersections(api.objects[6],api.objects[7]).length,3);
  api.objects=[];tool('point',p(0,0),p(100,0));tool('midpoint',p(0,0),p(100,0));
  api.objects[0].color='#12ab34';const saved=JSON.stringify({format:'DynaGeoWeb',version:1,name:'Round trip',objects:api.objects});
  api.objects=[];const input={files:[{text:async()=>saved}],value:'drawing.json'};
  await element('#file').onchange({target:input});
  assert.equal(api.objects.length,3);assert.equal(api.objects[0].color,'#12ab34');api.objects[1].x=200;api.draw();assert.equal(api.objects[2].x,100);
  const invalid={files:[{text:async()=>JSON.stringify({format:'DynaGeoWeb',version:1,objects:[{id:1,type:'point',label:'A',x:0,y:0,dependency:{type:'midpoint',points:[2,3]}}]})}],value:'bad.json'};await element('#file').onchange({target:invalid});assert.equal(api.objects.length,3);assert.equal(api.objects[2].x,100);const cyclic={files:[{text:async()=>JSON.stringify({format:'DynaGeoWeb',version:1,objects:[{id:1,type:'point',label:'A',x:0,y:0,dependency:{type:'midpoint',points:[1,1]}}]})}],value:'cycle.json'};await element('#file').onchange({target:cyclic});assert.equal(api.objects.length,3);const OriginalImage=sandbox.Image;sandbox.Image=class{constructor(){throw Error('image decode failed')}};const brokenImage={files:[{text:async()=>JSON.stringify({format:'DynaGeoWeb',version:1,name:'Image failure',objects:[{id:1,type:'image',label:'Image',x:0,y:0,width:10,height:10,data:'data:image/png;base64,AQ=='}]})}],value:'image.json'};await element('#file').onchange({target:brokenImage});sandbox.Image=OriginalImage;assert.equal(api.objects.length,3);assert.equal(api.objects[2].x,100);
  console.log('Dynamic constructions, transformations and loading: OK');
})().catch(error=>{console.error(error);process.exitCode=1});
