// E1 T2: article trust recurrence (9), reputation (11), integration (12),
// median admission (13), reflected one-sided cumulative deficit (14).
// q is a synthetic scalar witness in E1, not a validated implementation of (8).
export const T2_DEFAULTS=Object.freeze({
 trust_model:"T1",t2_lambda:.95,t2_alpha:.7,t2_epsilon:.001,
 t2_admission_enabled:true,t2_admission_threshold:.4,
 t2_cusum_enabled:true,t2_quality_floor:.75,t2_cusum_limit:2
});
const seq=n=>Array.from({length:n},(_,i)=>i);
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
const median=a=>{const x=[...a].sort((a,b)=>a-b),i=(x.length-1)/2;return x[Math.floor(i)]+(x[Math.ceil(i)]-x[Math.floor(i)])*(i%1);};
export function createT2(n,initial){
 return {direct:seq(n).map(()=>Array(n).fill(initial)),local:Array(n).fill(initial),
 reputation:Array(n).fill(initial),tau:Array(n).fill(initial),cusum:Array(n).fill(0)};
}
export function updateT2(state,evidence,components,c){
 const n=state.tau.length,idx=seq(n);
 const direct=state.direct.map((row,i)=>row.map((d,j)=>Number.isFinite(evidence[i][j])?
   c.t2_lambda*d+(1-c.t2_lambda)*evidence[i][j]:d));
 const local=[...state.local],reputation=[...state.reputation],tau=[...state.tau],cusum=[...state.cusum];
 const hasEvidence=Array(n).fill(false),quality=Array(n).fill(null);
 for(const comp of components){
  const weights=comp.map(i=>state.tau[i]+c.t2_epsilon),den=weights.reduce((a,b)=>a+b,0);
  for(const j of comp){
   // Restrict to the current connected, active component; preserve estimates
   // if no delivered evidence about this target. Self observations retain
   // the same E1 semantics as T1; synthetic q is not a calibrated detector.
   const observed=comp.map(i=>evidence[i][j]).filter(Number.isFinite);
   if(!observed.length)continue;
   hasEvidence[j]=true;quality[j]=median(observed);
   local[j]=median(comp.map(i=>direct[i][j]));
   reputation[j]=comp.reduce((s,i,k)=>s+weights[k]*direct[i][j],0)/den;
   tau[j]=median(comp.map(i=>c.t2_alpha*direct[i][j]+(1-c.t2_alpha)*reputation[j]));
   cusum[j]=Math.max(0,cusum[j]+c.t2_quality_floor-quality[j]);
  }
 }
 return {direct,local,reputation,tau,cusum,hasEvidence,quality};
}
export function t2Admission(available,tau,c){
 return available.map((a,i)=>Boolean(a)&&(!c.t2_admission_enabled||tau[i]>=c.t2_admission_threshold));
}
// Strict threshold crossing (not <=). No finite crossing for q>=threshold
// from above or lambda=1. Verify the closed-form estimate at the boundary.
export function strictCrossingSteps(initial,q,threshold,lambda){
 if(initial<threshold)return 0;
 if(q>=threshold||lambda===1)return null;
 if(lambda===0)return 1;
 const r=(threshold-q)/(initial-q);
 let k=Math.max(1,Math.floor(Math.log(r)/Math.log(lambda))+1);
 if(!Number.isSafeInteger(k))return null;
 const value=t=>q+(initial-q)*lambda**t;
 while(k>1&&value(k-1)<threshold)k--;
 while(value(k)>=threshold){if(++k>Number.MAX_SAFE_INTEGER)return null;}
 return k;
}
