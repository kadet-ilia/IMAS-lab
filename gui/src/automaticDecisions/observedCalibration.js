// E2.22: direct observed law, including informative missingness.
// Independent observed groups conditional on X; stable delivery law and iid calibration.
import {point} from "./extendedModel.js";
import {bernoulliBounds} from "./advancedMC.js";
const sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v));
export function observedTables(hist,alpha,method="hoeffding"){
 if(!["hoeffding","kl"].includes(method))throw Error("Неизвестный метод границ наблюдаемого закона");
 if(!Number.isFinite(alpha)||alpha<=0||alpha>=1||!Array.isArray(hist)||hist.length!==2||!hist[0]?.length||hist[1]?.length!==hist[0].length)throw Error("Некорректная калибровка наблюдаемого закона");
 const K=hist.flat().reduce((s,a)=>s+a.length,0),M=hist.map(row=>sum(row[0]));
 if(hist.some((row,x)=>row.some((a,g)=>!Array.isArray(a)||a.length!==hist[0][g].length||!a.length||a.some(v=>!Number.isSafeInteger(v)||v<0)||sum(a)!==M[x]))||M.some(n=>n<1))throw Error("Некорректные наблюдаемые частоты");
 const N=sum(M),prior=M[1]/N,r=Math.sqrt(Math.log(4/alpha)/(2*N)),priorBounds=method==="kl"?bernoulliBounds(M[1],N,alpha/2):[clip(prior-r),clip(prior+r)];
 const radii=M.map(n=>Math.sqrt(Math.log(4*K/alpha)/(2*n)));
 const hat=hist.map((row,x)=>row.map(a=>a.map(v=>v/M[x])));
 const cache=new Map(),bounds=(k,n)=>{const key=n+":"+k;if(!cache.has(key)){const [l,h]=bernoulliBounds(k,n,alpha/(2*K));cache.set(key,[clip(l-1e-12),clip(h+1e-12)]);}return cache.get(key);};
 const intervals=method==="kl"?hist.map((row,x)=>row.map(a=>a.map(k=>bounds(k,M[x])))):null;
 const low=intervals?intervals.map(row=>row.map(a=>a.map(v=>v[0]))):hat.map((row,x)=>row.map(a=>a.map(v=>clip(v-radii[x])))),
 high=intervals?intervals.map(row=>row.map(a=>a.map(v=>v[1]))):hat.map((row,x)=>row.map(a=>a.map(v=>clip(v+radii[x]))));
 // Tighten each projection by normalization (exact for the box intersect simplex).
 const lo=low.map((row,x)=>row.map((a,g)=>a.map((v,j)=>Math.max(v,1-sum(high[x][g])+high[x][g][j]))));
 const hi=high.map((row,x)=>row.map((a,g)=>a.map((v,j)=>Math.min(v,1-sum(low[x][g])+low[x][g][j]))));
 return {hat,low:lo.map(row=>row.map(a=>a.map(clip))),high:hi.map(row=>row.map(a=>a.map(clip))),priorBounds,radii:method==="hoeffding"?radii:null,M,K,method};
}
export function observedPoint(c,T,ix){
 // Bayes posterior monotone in prior; endpoints with impossible observations
 // are treated conservatively by point(). No latent missingness assumption.
 const lo=point({...c,prior:T.priorBounds[0]},T,ix)[0],hi=point({...c,prior:T.priorBounds[1]},T,ix)[1];
 return lo<=hi?[lo,hi]:[0,1];
}
