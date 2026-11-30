// Joint TV ball intersected with class-conditional marginal TV balls.
// Every nonnegative dual multiplier yields an upper bound. Iteration limits
// affect tightness, not the mathematical validity of the dual bound.
import {jointCalibration,jointState} from "./jointCalibration.js";
import {boundedLP} from "./boundedLP.js";
const sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i]));
const prod=a=>a.reduce((s,v)=>s*v,1);
export function intersectionLaw(shape,counts,alpha){
 const laws=jointCalibration(shape,counts,alpha/2),B=shape.length,K=prod(shape);
 return laws.map(q=>({...q,shape,states:Array.from({length:K},(_,i)=>jointState(shape,i)),
  marginalRadii:shape.map(n=>Math.min(q.radius,Math.sqrt((n*Math.LN2+Math.log(4*B/alpha))/(2*q.N))))}));
}
// Greedy TV support: transport at most r from the lowest to highest
// objective cells. The objective, rather than a candidate primal point,
// certifies the bound. Equal-cost cells need not exchange mass.
export function tvSupport(h,p,r){
 const q=p.slice(),ix=h.map((_,i)=>i).sort((a,b)=>h[a]-h[b]||a-b);let i=0,j=ix.length-1,left=r;
 while(i<j&&left>1e-15){
  const a=ix[i],b=ix[j];if(h[b]<=h[a])break;
  const d=Math.min(left,q[a],1-q[b]);q[a]-=d;q[b]+=d;left-=d;
  if(q[a]<=1e-15)i++;if(q[b]>=1-1e-15)j--;
 }
 return {q,value:dot(h,q)};
}
function marginal(q,L,g){
 const out=Array(L.shape[g]).fill(0);q.forEach((v,i)=>out[L.states[i][g]]+=v);return out;
}
function violations(q,L){
 return L.shape.map((_,g)=>{
  const m=marginal(q,L,g),mask=m.map((v,j)=>+(v>L.marginals[g][j])),tv=sum(m.map((v,j)=>Math.abs(v-L.marginals[g][j])))/2;
  return {g,mask,tv,excess:tv-L.marginalRadii[g]};
 }).sort((a,b)=>b.excess-a.excess);
}
export function intersectionUpper(h,L,iterations=12){
 const min=Math.min(...h),max=Math.max(...h),osc=max-min;
 if(h.length!==L.hat.length||h.some(v=>!Number.isFinite(v))||!Number.isInteger(iterations)||iterations<0||iterations>50)throw Error("Некорректная задача совместных ограничений");
 if(osc===0)return {upper:max,lower:max,gap:0,iterations:0};
 // Scale objective to [0,1] before the finite dual search.
 let adjusted=h.map(v=>(v-min)/osc),constant=0,lower=dot(adjusted,L.hat),best=tvSupport(adjusted,L.hat,L.radius),upper=best.value,used=0;
 const primal=q=>{
  // The segment from the feasible center to q is feasible after shrinking
  // by every marginal radius. This gives an inspectable primal bound.
  const v=violations(q,L),s=Math.min(1,...v.map(a=>a.tv>0?L.marginalRadii[a.g]/a.tv:1));
  const z=q.map((a,i)=>L.hat[i]+Math.max(0,s-1e-13)*(a-L.hat[i]));
  lower=Math.max(lower,dot(h.map(a=>(a-min)/osc),z));
 };
 primal(best.q);
 for(let t=0;t<iterations&&upper-lower>1e-8;t++){
  const a=violations(best.q,L)[0];if(!a||a.excess<=1e-12)break;
  const indicator=L.states.map(ix=>a.mask[ix[a.g]]),rhs=dot(indicator,L.hat)+L.marginalRadii[a.g];
  const evaluate=lambda=>{const z=adjusted.map((v,i)=>v-lambda*indicator[i]),s=tvSupport(z,L.hat,L.radius);return {z,q:s.q,value:s.value+constant+lambda*rhs,lambda};};
  // Convex one-dimensional dual objective, bounded search. Retain the
  // best evaluated multiplier, including zero; no convergence assertion.
  let lo=0,hi=2,w=evaluate(0);
  for(let k=0;k<16;k++){
   const x=evaluate(lo+(hi-lo)/3),y=evaluate(hi-(hi-lo)/3);
   if(x.value<w.value)w=x;if(y.value<w.value)w=y;
   if(x.value<=y.value)hi=y.lambda;else lo=x.lambda;
  }
  for(const lambda of [lo,hi,2]){const v=evaluate(lambda);if(v.value<w.value)w=v;}
  primal(w.q);used++;
  if(w.value>=upper-1e-12)break;
  adjusted=w.z;constant+=w.lambda*rhs;best=w;upper=w.value;
 }
 // Round outwards; nonnegative multipliers give weak duality, not
 // a claim of exact optimization. The returned gap measures residual.
 const U=Math.min(max,min+osc*(upper+1e-10)),D=Math.max(min,Math.min(U,min+osc*(lower-1e-10)));
 return {upper:U,lower:D,gap:U-D,iterations:used};
}
export function intersectionLikelihood(h,L,iterations=12){
 const a=intersectionUpper(h.map(v=>-v),L,iterations),b=intersectionUpper(h,L,iterations);
 return {bounds:[-a.upper,b.upper],gap:Math.max(a.gap,b.gap),lowerGap:a.gap,upperGap:b.gap,iterations:a.iterations+b.iterations};
}


// Direct LP of the actual intersection, not an intersection of separate
// likelihood intervals. Absolute deviations have explicit auxiliary variables.
export function intersectionLPModel(L){
 const K=L.hat.length,B=L.shape.length,n=2*K+sum(L.shape),A=[],b=[],row=()=>Array(n).fill(0);
 const add=(a,v)=>{A.push(a);b.push(v);};
 let a=row();for(let j=0;j<K;j++)a[j]=1;add(a,1);add(a.map(v=>-v),-1);
 for(let j=0;j<K;j++){
  a=row();a[j]=1;a[K+j]=-1;add(a,L.hat[j]);
  a=row();a[j]=-1;a[K+j]=-1;add(a,-L.hat[j]);
 }
 a=row();for(let j=0;j<K;j++)a[K+j]=1;add(a,2*L.radius);
 let offset=2*K;
 for(let g=0;g<B;g++){
  const m=L.shape[g];
  for(let z=0;z<m;z++){
   a=row();for(let j=0;j<K;j++)if(L.states[j][g]===z)a[j]=1;a[offset+z]=-1;add(a,L.marginals[g][z]);
   a=row();for(let j=0;j<K;j++)if(L.states[j][g]===z)a[j]=-1;a[offset+z]=-1;add(a,-L.marginals[g][z]);
  }
  a=row();for(let z=0;z<m;z++)a[offset+z]=1;add(a,2*L.marginalRadii[g]);offset+=m;
 }
 return {A,b,n,K};
}
export function intersectionLPUpper(h,L,model=intersectionLPModel(L),tolerance=1e-7){
 const min=Math.min(...h),max=Math.max(...h),osc=max-min;
 if(osc===0)return {upper:max,lower:max,gap:0,pivots:0,status:"constant",withinTolerance:true};
 const normalized=h.map(v=>(v-min)/osc),c=normalized.concat(Array(model.n-model.K).fill(0));
 const v=boundedLP(model.A,model.b,c,{tolerance:tolerance/osc});
 const outer=tvSupport(normalized,L.hat,L.radius);
 let upper=outer.value+1e-12,lower=dot(normalized,L.hat),status=v.status;
 if(Number.isFinite(v.upper))upper=Math.min(upper,v.upper);
 if(v.x){
  // Normalize then retract toward the empirical joint center to restore
  // both joint and marginal TV feasibility, including when a radius is zero.
  const q=v.x.slice(0,model.K).map(z=>Math.max(0,z)),norm=sum(q);
  if(norm>0&&Number.isFinite(norm)){
   const z=q.map(a=>a/norm),tv=sum(z.map((a,i)=>Math.abs(a-L.hat[i])))/2;
   const f=Math.min(1,tv>0?L.radius/tv:1,...violations(z,L).map(a=>a.tv>0?L.marginalRadii[a.g]/a.tv:1));
   const feasible=z.map((a,i)=>L.hat[i]+Math.max(0,f-1e-12)*(a-L.hat[i]));
   lower=Math.max(lower,dot(normalized,feasible)-1e-12);
  }
 }
 // Numerical anomalies never tighten the original valid outer TV ball.
 if(!Number.isFinite(upper)||upper<lower-1e-9){upper=outer.value+1e-12;status="fallback_tv";}
 const U=Math.min(max,min+osc*Math.max(lower,upper)),D=Math.max(min,Math.min(U,min+osc*lower));
 return {upper:U,lower:D,gap:U-D,pivots:v.pivots,status,withinTolerance:U-D<=tolerance,violation:v.violation??null,dualCorrection:v.dualCorrection??null};
}
export function intersectionLPLikelihood(h,L,model,tolerance){
 const a=intersectionLPUpper(h.map(v=>-v),L,model,tolerance),b=intersectionLPUpper(h,L,model,tolerance);
 return {bounds:[-a.upper,b.upper],gap:Math.max(a.gap,b.gap),lowerGap:a.gap,upperGap:b.gap,iterations:a.pivots+b.pivots,withinTolerance:a.withinTolerance&&b.withinTolerance,status:[a.status,b.status]};
}
