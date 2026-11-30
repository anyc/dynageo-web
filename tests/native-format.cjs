const assert = require('node:assert/strict');
const fs = require('node:fs');
const zlib = require('node:zlib');

const TestDOMParser = require('./xml-dom-adapter.cjs');
globalThis.DOMParser = TestDOMParser;
const native = require('../native-format.js');
const original = fs.readFileSync('tests/fixtures/dynageo-example.geo','utf8');
const imported = native.parseXML(original,'example.geo');
assert.equal(imported.format,'DynaGeoWeb');
const points=imported.objects.filter(o=>o.type==='point'&&!o.hidden), midpoint=points.find(o=>o.label==='M');
assert.equal(points.length,3);assert.equal(midpoint.dependency.type,'midpoint');assert.equal(midpoint.dependency.points.length,2);
const originalRoundTrip=native.parseXML(native.writeXML(imported,()=> '#000000'),'again.geo');assert.equal(originalRoundTrip.objects.filter(o=>o.type==='point'&&!o.hidden).length,3);assert.equal(originalRoundTrip.objects.find(o=>o.label==='M').dependency.type,'midpoint');assert.ok(imported.objects.some(o=>o.type==='segment'));assert.ok(imported.objects.some(o=>o.type==='circle'));
assert.ok(Math.abs(points[0].x/40-(-6.29708333333333))<1e-12);assert.ok(Math.abs(-points[0].y/40-.502708333333333)<1e-12);
assert.throws(()=>native.parseXML(original.replace('<Segment ', '<Graph ').replace('</Segment>', '</Graph>')),/Unsupported original object: Graph/);
assert.throws(()=>native.parseXML('<!DOCTYPE x><x/>'),/document type declaration/);
const realFixed=native.parseXML(fs.readFileSync('tests/fixtures/dynageo-fixed-circle.geo','utf8'),'fixed.geo');const realCircle=realFixed.objects.find(o=>o.type==='circle');assert.equal(realFixed.objects.find(o=>o.id===realCircle.b).dependency.radius,100);const realFixedRound=native.parseXML(native.writeXML(realFixed,()=> '#000000'),'fixed-again.geo');assert.equal(realFixedRound.objects.find(o=>o.id===realFixedRound.objects.find(x=>x.type==='circle').b).dependency.radius,100);
const drawing={format:'DynaGeoWeb',version:1,name:'Round trip',objects:[{id:100,type:'point',label:'A',x:40,y:-80,color:'#123456'},{id:101,type:'point',label:'',x:120,y:0},{id:102,type:'segment',label:'s1',lineName:'s',a:100,b:101,color:'#aa3300',lineStyle:'dashed',lineWidth:3},{id:103,type:'point',label:'M',x:80,y:-40,dependency:{type:'midpoint',points:[100,101]}},{id:104,type:'circle',label:'c1',a:103,b:101,userHidden:true}]};
const xml=native.writeXML(drawing,()=> '#597c82');
assert.match(xml,/<Segment /);assert.match(xml,/pen_style="1"/);assert.match(xml,/line_width="3"/);assert.match(xml,/color="\$00563412"/);
const round=native.parseXML(xml,'round.geo');const segment=round.objects.find(o=>o.type==='segment');const middle=round.objects.find(o=>o.label==='M');assert.equal(segment.lineName,'s');assert.equal(segment.lineStyle,'dashed');assert.equal(segment.lineWidth,3);assert.equal(middle.dependency.type,'midpoint');assert.equal(round.objects.find(o=>o.type==='circle').userHidden,true);
const fixed={format:'DynaGeoWeb',version:1,objects:[{id:201,type:'point',label:'A',x:0,y:0},{id:202,type:'point',label:'',hidden:true,x:100,y:0,dependency:{type:'offset',center:201,radius:100}},{id:203,type:'circle',label:'k1',a:201,b:202},{id:204,type:'point',label:'B',x:80,y:0},{id:205,type:'point',label:'C',x:0,y:80},{id:206,type:'point',label:'',hidden:true,x:40,y:40,dependency:{type:'circumcenter',points:[201,204,205]}},{id:207,type:'circle',label:'k2',a:206,b:201}]};const fixedXML=native.writeXML(fixed,()=> '#000000');assert.match(fixedXML,/<CircleWDR /);assert.match(fixedXML,/r_term="2.5"/);assert.match(fixedXML,/<Circle3P /);const fixedRound=native.parseXML(fixedXML,'fixed.geox');assert.ok(fixedRound.objects.some(o=>o.dependency?.type==='offset'&&o.dependency.radius===100));assert.ok(fixedRound.objects.some(o=>o.dependency?.type==='circumcenter'));
assert.throws(()=>native.writeXML({...drawing,objects:[{id:1,type:'text',label:'Text',text:'x',x:0,y:0}]},()=> '#000000'),/unsupported text/);

const derived={format:'DynaGeoWeb',version:1,objects:[
 {id:1,type:'point',label:'A',x:0,y:0}, {id:2,type:'point',label:'B',x:80,y:0},
 {id:3,type:'line',label:'g',a:1,b:2}, {id:4,type:'point',label:'C',x:40,y:40},
 {id:5,type:'point',label:'',hidden:true,x:80,y:40,dependency:{type:'direction',point:4,line:3,perpendicular:false}},
 {id:6,type:'line',label:'h',a:4,b:5},
 {id:7,type:'point',label:'',hidden:true,x:40,y:80,dependency:{type:'direction',point:4,line:3,perpendicular:true}},
 {id:8,type:'line',label:'i',a:4,b:7},
 {id:9,type:'point',label:'',hidden:true,x:40,y:0,dependency:{type:'bisector',points:[1,2],direction:false}},
 {id:10,type:'point',label:'',hidden:true,x:40,y:80,dependency:{type:'bisector',points:[1,2],direction:true}},
 {id:11,type:'line',label:'j',a:9,b:10}
]};
const derivedXML=native.writeXML(derived,()=> '#000000');
for(const tag of ['ParallelLine','Perpendicular','PerpBisector']) assert.match(derivedXML,new RegExp('<'+tag+' '));
const derivedRound=native.parseXML(derivedXML,'derived.geo');
assert.equal(derivedRound.objects.filter(o=>o.dependency?.type==='direction').length,2);
assert.equal(derivedRound.objects.filter(o=>o.dependency?.type==='bisector').length,2);
assert.equal(native.parseXML(original.replace('http://www.dynageo.com/xml/dg12','http://www.dynageo.com'),'old-xml.geo').objects.length,imported.objects.length);
assert.throws(()=>native.parseXML(original.replace('<objlist', '<objlist ani_source="1"')),/animation/);

(async()=>{
 const raw=Buffer.from(original);const header=Buffer.alloc(20);header.writeUInt16LE(10,0);header.write('EUKLID 2.7',2,'ascii');header.writeBigUInt64LE(BigInt(raw.length),12);const compressed=Buffer.concat([header,zlib.deflateSync(raw)]);
 const file={name:'example.geox',arrayBuffer:async()=>compressed.buffer.slice(compressed.byteOffset,compressed.byteOffset+compressed.byteLength)};
 const loaded=await native.readFile(file);assert.equal(loaded.objects.filter(o=>o.type==='point'&&!o.hidden).length,3);
 const old=Buffer.concat([Buffer.from([10,0]),Buffer.from('EUKLID 2.5')]);await assert.rejects(()=>native.readFile({name:'old.geox',arrayBuffer:async()=>old.buffer.slice(old.byteOffset,old.byteOffset+old.byteLength)}),/old binary format/);
 console.log('Original XML compatibility: OK');
})().catch(e=>{console.error(e);process.exitCode=1});
