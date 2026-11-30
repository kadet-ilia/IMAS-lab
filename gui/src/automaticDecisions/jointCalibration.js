// E2.21: confidence region for an audited joint count law.
// Complete independent class-conditional audits, fixed support, stationary law.
import {extrem} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1);
export function jointIndex(shape,ix){return ix.reduce((s,v,g)=>s*shape[g]+v,0);}
export function jointState(shape,i){const a=shape.map(()=>0);for(let g=shape.length-1;g>=0;g--){a[g]=i%shape[g];i=Math.floor(i/shape[g]);}return a;}
export function jointCalibration(shape,counts,alpha){
 const K=prod(shape);
 if(!shape.length||shape.some(n=>!Number.isInteger(n)||n<2)||K>5000||!Number.isFinite(alpha)||alpha<=0||alpha>=1||!Array.isArray(counts)||counts.length!==2)throw Error("Некорректная совместная калибровка");
 return counts.map(row=>{
  if(!Array.isArray(row)||row.length!==K||row.some(v=>!Number.isSafeInteger(v)||v<0)||!Number.isSafeInteger(sum(row))||sum(row)<1)throw Error("Некорректные совместные частоты");
  const N=sum(row),hat=row.map(v=>v/N),marginals=shape.map(n=>Array(n).fill(0));
  for(let i=0;i<K;i++){const ix=jointState(shape,i);ix.forEach((v,g)=>marginals[g][v]+=hat[i]);}
  const empiricalTV=sum(hat.map((v,i)=>Math.abs(v-prod(jointState(shape,i).map((j,g)=>marginals[g][j])))))/2;
  const radius=Math.min(1,Math.sqrt((K*Math.LN2+Math.log(2/alpha))/(2*N)));
  const residualUpper=shape.length===1?0:Math.min(1,empiricalTV+radius+1-(1-radius)**shape.length+1e-12);
  return {N,hat,marginals,radius,empiricalTV:shape.length===1?0:empiricalTV,residualUpper};
 });
}
export function jointLikelihood(h,law){
 if(h.length!==law.hat.length||h.some(v=>!Number.isFinite(v)||v<0||v>1+1e-12))throw Error("Некорректное ядро наблюдения");
 const a=Math.min(...h),b=Math.max(...h);
 if(a===b)return [a,b];
 return [Math.max(a,-extrem(h.map(v=>-v),law.hat,2*law.radius)-1e-13*(b-a)),Math.min(b,extrem(h,law.hat,2*law.radius)+1e-13*(b-a))];
}
