// P1: statistics shared by MC panels. All probabilities use the target law.
import {normalizeMCRow} from "./mcResults.js";
import {lossComponents} from "./a1Analytics.js";
import {orderedInterval} from "./a1Correctness.js";
const finite=Number.isFinite, cap=k=>k[0].toUpperCase()+k.slice(1);
export const PAIR_KEYS=["coverage","loss","miss","false"];
export const makePairHist=()=>Array.from({length:2},()=>Array.from({length:3},()=>[0,0,0]));
export const lossAt=(c,x,a)=>a===2?c.c:a===0?c.b*x:x?c.d:c.f;
export const metricAt=(c,x,a,k)=>k==="coverage"?+(a!==2):k==="loss"?lossAt(c,x,a):k==="miss"?+(x===1&&a===0):+(x===0&&a===1);
export function pairedStats(c,h,n,weights=[1,1],looks=1,reps=1,exact=null){
 if(!n||!h||h.flat(2).reduce((a,b)=>a+b,0)!==n)return [];
 const L=Math.max(c.b,c.f,c.d,c.c),wmax=Math.max(...weights);
 // Separate simultaneous paired family, not a joint claim with marginal CI.
 // Difference of per-request contributions is bounded in [-wmax*s,wmax*s].
 const alpha=c.mcAlpha/(PAIR_KEYS.length*looks*reps);
 const base=PAIR_KEYS.map(metric=>{
  let s=0,ss=0;
  for(let x=0;x<2;x++)for(let a=0;a<3;a++)for(let b=0;b<3;b++){
   const d=weights[x]*(metricAt(c,x,a,metric)-metricAt(c,x,b,metric));
   s+=h[x][a][b]*d;ss+=h[x][a][b]*d*d;
  }
  const estimate=s/n,scale=metric==="loss"?L:1,half=2*wmax*scale*Math.sqrt(Math.log(2/alpha)/(2*n));
  let lower=Math.max(-scale,estimate-half),upper=Math.min(scale,estimate+half);if(lower>upper){lower=-scale;upper=scale;}
  return {metric,n,estimate,SE:n>1?Math.sqrt(Math.max(0,ss-s*s/n)/(n-1)/n):null,lower,upper,exact:finite(exact?.[6]?.[metric])&&finite(exact?.[7]?.[metric])?exact[6][metric]-exact[7][metric]:null,alpha};
 });
 return [...base,...[["miss","fn",c.prior],["false","fp",1-c.prior]].flatMap(([src,metric,p])=>{if(!(p>0))return [];const r=base.find(v=>v.metric===src);let lower=Math.max(-1,r.lower/p),upper=Math.min(1,r.upper/p);if(lower>upper){lower=-1;upper=1;}return [{...r,metric,estimate:r.estimate/p,SE:r.SE===null?null:r.SE/p,lower,upper,exact:r.exact===null?null:r.exact/p,derivedFrom:src}];})];
}
export function decisionMatrix(hist,n,weights=[1,1]){
 if(!hist||!(n>0)||hist.length!==2||hist.some(a=>a.length!==3||a.some(v=>!finite(v)||v<0)))return null;
 return hist.map((a,x)=>a.map(v=>v*weights[x]/n));
}
export function lossParts(c,matrix){
 return lossComponents(c,matrix)?.map(({name,value})=>({name:name==="Ложное реагирование"?"Ложная реакция":name==="Правильное реагирование"?"Правильная реакция":name,value}))??null;
}
export function classicTrace(result){
 if(!result)return [];
 const map=new Map();
 for(const r of result.checkpoints){const id=r.n+":"+r.method,row=map.get(id)??{n:r.n,rep:0,method:r.method};row[r.metric]=r.estimate;row[r.metric+"Low"]=r.lower;row[r.metric+"High"]=r.upper;row[r.metric+"SE"]=r.SE??null;row["exact"+cap(r.metric)]=r.exact;map.set(id,row);}
 return [...map.values()].map(r=>normalizeMCRow(r,result.config.prior,"classic"));
}
export function intervalRow(r,k){
 const estimate=r?.[k],lo=r?.[k+"Low"],hi=r?.[k+"High"],exact=r?.["exact"+cap(k)],valid=orderedInterval(lo,hi),lower=valid?lo:null,upper=valid?hi:null;
 return {estimate:finite(estimate)?estimate:null,lower:finite(lower)?lower:null,upper:finite(upper)?upper:null,exact:finite(exact)?exact:null,
 error:finite(estimate)&&finite(exact)?estimate-exact:null,
 radius:[estimate,lower,upper].every(finite)?Math.max(Math.abs(estimate-lower),Math.abs(upper-estimate)):null};
}
export function boxStats(values){
 const a=values.filter(finite).sort((a,b)=>a-b);if(a.length<5)return null;
 const q=p=>{const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j);};
 return {n:a.length,min:a[0],q1:q(.25),median:q(.5),q3:q(.75),max:a.at(-1)};
}
export function traceSeries(rows,k,label){
 const grouped=new Map();
 for(const r of rows){if(!finite(r.n))continue;const id=label(r),v=intervalRow(r,k),p=grouped.get(r.n)??{n:r.n};for(const f of ["estimate","lower","upper","exact","radius"])p[id+"_"+f]=v[f];grouped.set(r.n,p);}
 return [...grouped.values()].sort((a,b)=>a.n-b.n);
}
export function precisionRequirement(c,looks,reps,weights=[1,1]){
 // Sufficient fixed-look Hoeffding N for original four metrics, normalized loss.
 // Only used for classical MC, whose actual bounds use Hoeffding for all four.
 if(!(c?.mcTolerance>0)||!(looks>0)||!(reps>0))return null;
 return Math.ceil(Math.max(...weights)**2*Math.log(2*4*2*looks*reps/c.mcAlpha)/(2*c.mcTolerance**2));
}

// Descriptive standard error for independent weighted request contributions.
export function requestSE(c,hist,n,weights=[1,1]){
 if(!hist||!(n>1))return {};
 return Object.fromEntries(PAIR_KEYS.map(k=>{let s=0,ss=0;for(let x=0;x<2;x++)for(let a=0;a<3;a++){const v=weights[x]*metricAt(c,x,a,k);s+=hist[x][a]*v;ss+=hist[x][a]*v*v;}return [k+"SE",Math.sqrt(Math.max(0,ss-s*s/n)/(n-1)/n)];}));
}
// Check both projections of paired histogram against the saved marginal counts.
export function pairMatches(h,h6,h7){return [0,1].every(x=>[0,1,2].every(a=>h[x][a].reduce((s,v)=>s+v,0)===h6[x][a]&&h[x].reduce((s,row)=>s+row[a],0)===h7[x][a]));}
