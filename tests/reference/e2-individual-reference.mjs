// Frozen small independent reference campaign: exact completion transport,
// nonlinear outer containment and finite feasible witnesses.
import fs from "node:fs";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {individualGeometry,individualCompletionMaximum,individualMARMaximum} from "../../gui/src/automaticDecisions/individualMAR.js";
const rng=random(20261202),sum=a=>a.reduce((s,v)=>s+v,0);
const rows=[];
for(let i=0;i<32;i++){
 const n=1+i%2,G=individualGeometry(n),q=G.full.map(()=>.1+rng()),norm=sum(q);q.forEach((v,j)=>q[j]=v/norm);
 const gamma=i%4<2?1:3,raw=G.full.map(y=>.2+.4*rng()),response=G.full.map((y,j)=>{
  // MAR for gamma=1: uniform mask probabilities. MNAR: complete versus
  // empty only, with bounded ratio for the empty pattern.
  const a=gamma===1?.4:raw[j];
  return G.patterns.map(o=>o.every(v=>v===null)?a:o.every((v,k)=>v===y[k])?1-a:0);
 });
 const z=G.patterns.map((_,o)=>sum(q.map((v,y)=>v*response[y][o]))),N=100000,hist=z.map(v=>Math.floor(N*v));
 let rem=N-sum(hist);for(let o=0;rem>0;o=(o+1)%hist.length){hist[o]++;rem--;}
 const radius=.0001+(i%3)*.001,h=G.full.map(()=>2*rng()-1),truth=sum(q.map((v,y)=>v*h[y])),a=individualCompletionMaximum(n,hist,radius,h),b=individualMARMaximum(n,hist,radius,h,{calibrationRatio:gamma,maxNodes:5});
 if(a.upper+1e-7<truth||b.upper+1e-7<truth)throw Error("Feasible true law excluded "+i);
 rows.push({n,hist,radius,h,q,response,z,gamma,truth,completion:a,global:b});
}
fs.writeFileSync(process.argv[2]||"individual-reference.json",JSON.stringify(rows,null,2));
console.log("E2.22_REFERENCE "+JSON.stringify({cases:rows.length,witnesses:rows.filter(r=>r.global.witness).length,unresolved:rows.filter(r=>!r.global.withinTolerance).length}));
