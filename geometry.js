(function (root) {
  // Real roots are isolated between derivative roots, including repeated roots.
  function realRoots(coefficients) {
    const c=coefficients.slice();
    const scale=Math.max(...c.map(Math.abs));
    if(!scale)return [];
    while(c.length>1&&Math.abs(c.at(-1))<scale*1e-14)c.pop();
    const degree=c.length-1;
    if(!degree)return [];
    if(degree===1)return [-c[0]/c[1]];
    const evalAt=x=>c.reduceRight((v,a)=>v*x+a,0);
    const errorAt=x=>Math.max(scale*1e-12,c.reduceRight((v,a)=>v*Math.abs(x)+Math.abs(a),0)*1e-10);
    const bound=1+Math.max(...c.slice(0,-1).map(v=>Math.abs(v/c.at(-1))));
    const critical=realRoots(c.slice(1).map((v,i)=>v*(i+1))).filter(x=>x>-bound&&x<bound).sort((a,b)=>a-b);
    const cuts=[-bound,...critical,bound],roots=[];
    for(const x of critical)if(Math.abs(evalAt(x))<=errorAt(x))roots.push(x);
    for(let i=0;i<cuts.length-1;i++){
      let a=cuts[i],b=cuts[i+1],fa=evalAt(a),fb=evalAt(b);
      if(fa===0)roots.push(a);
      if(fa*fb>=0)continue;
      for(let j=0;j<100;j++){const m=(a+b)/2,fm=evalAt(m);if(fa*fm<=0){b=m;fb=fm}else{a=m;fa=fm}}
      roots.push((a+b)/2);
    }
    return roots.sort((a,b)=>a-b).filter((x,i,arr)=>!i||Math.abs(x-arr[i-1])>1e-7*Math.max(1,Math.abs(x)));
  }
  // Ellipses are center + u*cos(t) + v*sin(t); circles use orthogonal u,v.
  function intersectConics(first,second) {
    const {center:c,u,v}=first,{center:d,u:w,v:z}=second,det=w.x*z.y-w.y*z.x;
    if(Math.abs(det)<1e-12)return [];
    function inverse(q){return {x:(q.x*z.y-q.y*z.x)/det,y:(w.x*q.y-w.y*q.x)/det}}
    const k=inverse({x:c.x-d.x,y:c.y-d.y}),a=inverse(u),b=inverse(v),dot=(p,q)=>p.x*q.x+p.y*q.y;
    const A=dot(a,a),B=dot(b,b),C=2*dot(a,b),D=2*dot(k,a),E=2*dot(k,b),F=dot(k,k)-1;
    const poly=[A+D+F,2*C+2*E,-2*A+4*B+2*F,-2*C+2*E,A-D+F];
    if(Math.max(...poly.map(Math.abs))<1e-12)return [];
    const angles=realRoots(poly).map(t=>2*Math.atan(t));
    if(Math.abs(A-D+F)<1e-9*Math.max(1,A,B,Math.abs(F)))angles.push(Math.PI);
    const points=angles.map(t=>({x:c.x+u.x*Math.cos(t)+v.x*Math.sin(t),y:c.y+u.y*Math.cos(t)+v.y*Math.sin(t)}));
    return points.filter((p,i)=>points.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)<1e-7*Math.max(1,Math.hypot(u.x,u.y),Math.hypot(v.x,v.y)))===i);
  }
  function intersectConicLine(conic,p,q){
    const {center:c,u,v}=conic,det=u.x*v.y-u.y*v.x;if(Math.abs(det)<1e-12)return [];
    const x=p.x-c.x,y=p.y-c.y,dx=q.x-p.x,dy=q.y-p.y,px=(x*v.y-y*v.x)/det,py=(u.x*y-u.y*x)/det,vx=(dx*v.y-dy*v.x)/det,vy=(u.x*dy-u.y*dx)/det;
    const a=vx*vx+vy*vy,b=2*(px*vx+py*vy),d=px*px+py*py-1,disc=b*b-4*a*d;if(a<1e-20||disc< -1e-9)return [];
    const root=Math.sqrt(Math.max(0,disc)),ts=disc<1e-9?[-b/(2*a)]:[(-b-root)/(2*a),(-b+root)/(2*a)];return ts.map(t=>({x:p.x+t*dx,y:p.y+t*dy}));
  }
  root.DynaGeometry={realRoots,intersectConics,intersectConicLine};
})(typeof globalThis==='object'?globalThis:this);
