// Homogeneous rational curves let affine maps and circle inversions be
// composed without approximating their intersections by sampled polylines.
(function (root) {
  const add=(a,b)=>Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]||0)+(b[i]||0));
  const scale=(a,k)=>a.map(x=>x*k);
  const mul=(a,b)=>{const out=Array(a.length+b.length-1).fill(0);for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)out[i+j]+=a[i]*b[j];return out};
  function normalize(h){const m=Math.max(...h.flat().map(Math.abs));return m&&Number.isFinite(m)?h.map(p=>scale(p,1/m)):null}
  function affine(h,spec,inverse,map){
    const origin=map({x:0,y:0},spec,inverse),x=map({x:1,y:0},spec,inverse),y=map({x:0,y:1},spec,inverse);
    if(!origin||!x||!y)return null;
    const [X,Y,W]=h;
    return normalize([add(add(scale(X,x.x-origin.x),scale(Y,y.x-origin.x)),scale(W,origin.x)),add(add(scale(X,x.y-origin.y),scale(Y,y.y-origin.y)),scale(W,origin.y)),W]);
  }
  function invert(h,circle,get){
    const c=get(circle?.a),edge=get(circle?.b);if(!c||!edge||c.invalid||edge.invalid)return null;
    const k=(edge.x-c.x)**2+(edge.y-c.y)**2;if(k<1e-20)return null;
    const [X,Y,W]=h,dx=add(X,scale(W,-c.x)),dy=add(Y,scale(W,-c.y)),den=add(mul(dx,dx),mul(dy,dy));
    return normalize([add(scale(den,c.x),scale(mul(dx,W),k)),add(scale(den,c.y),scale(mul(dy,W),k)),den]);
  }
  function trace(shape,get){
    const steps=[],seen=new Set();let current=shape;
    while(current&&(current.inverseDomain||current.mappedDomain)){
      if(seen.has(current.id))return null;seen.add(current.id);
      if(current.inverseDomain){const circle=current.inverseDomain.circle;if(steps.at(-1)?.kind==='inversion'&&steps.at(-1).circle===circle)steps.pop();else steps.push({kind:'inversion',circle});current=get(current.inverseDomain.source)}
      else{steps.push({kind:'mapping',spec:current.mappedDomain.spec});current=get(current.mappedDomain.source)}
    }
    if(!current||!['line','ray','segment','vector','circle','arc','ellipse','ellipsearc'].includes(current.type))return null;
    return {base:current,steps};
  }
  function descriptor(base,get){
    const a=get(base.a),b=get(base.b),c=get(base.c);if(!a||!b||a.invalid||b.invalid)return null;
    if(['line','ray','segment','vector'].includes(base.type)){const dx=b.x-a.x,dy=b.y-a.y;if(dx*dx+dy*dy<1e-20)return null;return {line:true,a,b}}
    const u={x:b.x-a.x,y:b.y-a.y},v=['ellipse','ellipsearc'].includes(base.type)?c&&{x:c.x-a.x,y:c.y-a.y}:{x:-u.y,y:u.x};
    if(!v||c?.invalid||Math.abs(u.x*v.y-u.y*v.x)<1e-20)return null;
    return {line:false,center:a,u,v};
  }
  function parameterize(d){
    if(d.line)return [[d.a.x,d.b.x-d.a.x],[d.a.y,d.b.y-d.a.y],[1]];
    const {center:c,u,v}=d;return [[c.x+u.x,2*v.x,c.x-u.x],[c.y+u.y,2*v.y,c.y-u.y],[1,0,1]];
  }
  function implicit(h,d){
    const [X,Y,W]=h;
    if(d.line)return add(scale(add(X,scale(W,-d.a.x)),d.b.y-d.a.y),scale(add(Y,scale(W,-d.a.y)),d.a.x-d.b.x));
    const {center:c,u,v}=d,det=u.x*v.y-u.y*v.x,dx=add(X,scale(W,-c.x)),dy=add(Y,scale(W,-c.y));
    const x=scale(add(scale(dx,v.y),scale(dy,-v.x)),1/det),y=scale(add(scale(dy,u.x),scale(dx,-u.y)),1/det);
    return add(add(mul(x,x),mul(y,y)),scale(mul(W,W),-1));
  }
  function canIntersect(a,b,get){
    const source=trace(a,get),target=trace(b,get);if(!source||!target)return false;
    const count=[...source.steps,...target.steps].filter(s=>s.kind==='inversion').length;
    return count<=6;
  }
  function intersect(a,b,get,map){
    const source=trace(a,get),target=trace(b,get);if(!source||!target||!canIntersect(a,b,get))return null;
    const sd=descriptor(source.base,get),td=descriptor(target.base,get);if(!sd||!td)return [];
    const apply=(h,step,inverse)=>step.kind==='inversion'?invert(h,get(step.circle),get):affine(h,step.spec,inverse,map);
    let original=normalize(parameterize(sd));if(!original)return [];
    for(const step of [...source.steps].reverse()){original=apply(original,step,false);if(!original)return []}
    let inTarget=original;for(const step of target.steps){inTarget=apply(inTarget,step,true);if(!inTarget)return []}
    const coefficients=implicit(inTarget,td),scaleValue=Math.max(...coefficients.map(Math.abs));if(!Number.isFinite(scaleValue)||scaleValue<1e-14)return [];
    const roots=root.DynaGeometry.realRoots(coefficients),points=[];
    function direct(t,infinite=false){
      let point;if(sd.line){if(infinite)return null;point={x:sd.a.x+t*(sd.b.x-sd.a.x),y:sd.a.y+t*(sd.b.y-sd.a.y)}}else{const cosine=infinite?-1:Math.cos(2*Math.atan(t)),sine=infinite?0:Math.sin(2*Math.atan(t));point={x:sd.center.x+sd.u.x*cosine+sd.v.x*sine,y:sd.center.y+sd.u.y*cosine+sd.v.y*sine}}
      function applyPoint(p,step,inverse){if(step.kind==='mapping')return map(p,step.spec,inverse);const circle=get(step.circle),c=get(circle?.a),edge=get(circle?.b);if(!c||!edge||c.invalid||edge.invalid)return null;const dx=p.x-c.x,dy=p.y-c.y,d=dx*dx+dy*dy,k=(edge.x-c.x)**2+(edge.y-c.y)**2;if(d<1e-24||k<1e-24)return null;return {x:c.x+k*dx/d,y:c.y+k*dy/d}}
      for(const step of [...source.steps].reverse()){point=applyPoint(point,step,false);if(!point)return null}let candidate=point;for(const step of target.steps){candidate=applyPoint(candidate,step,true);if(!candidate)return null}
      let signed;if(td.line){const dx=td.b.x-td.a.x,dy=td.b.y-td.a.y;signed=((candidate.x-td.a.x)*dy-(candidate.y-td.a.y)*dx)/Math.hypot(dx,dy)/Math.max(1,Math.abs(candidate.x),Math.abs(candidate.y))}else{const dx=candidate.x-td.center.x,dy=candidate.y-td.center.y,det=td.u.x*td.v.y-td.u.y*td.v.x,x=(dx*td.v.y-dy*td.v.x)/det,y=(td.u.x*dy-td.u.y*dx)/det;signed=x*x+y*y-1}return Number.isFinite(signed)&&Number.isFinite(point.x)&&Number.isFinite(point.y)?{point,signed}:null;
    }
    function push(t,infinite=false){let result=direct(t,infinite);if(!result)return;if(!infinite){for(let i=0;i<15&&Math.abs(result.signed)>1e-11;i++){const h=1e-6*Math.max(1,Math.abs(t)),left=direct(t-h),right=direct(t+h);if(!left||!right)break;const derivative=(right.signed-left.signed)/(2*h);if(Math.abs(derivative)<1e-14)break;let delta=result.signed/derivative;delta=Math.max(-.25*Math.max(1,Math.abs(t)),Math.min(.25*Math.max(1,Math.abs(t)),delta));const next=direct(t-delta);if(!next||Math.abs(next.signed)>=Math.abs(result.signed))break;t-=delta;result=next}}if(Math.abs(result.signed)>1e-7)return;const point=result.point;if(!points.some(q=>Math.hypot(q.x-point.x,q.y-point.y)<1e-7*Math.max(1,Math.abs(point.x),Math.abs(point.y))))points.push(point)}
    for(const t of roots)push(t);
    // The half-angle parameter omits the point at angle π.
    if(!sd.line&&Math.abs(coefficients.at(-1))<scaleValue*1e-10)push(0,true);
    return points;
  }
  root.DynaRational={canIntersect,intersect};
})(typeof globalThis==='object'?globalThis:this);
