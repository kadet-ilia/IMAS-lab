// E2.41: heterogeneous labelled sources; inverse label mixture and Huber
// contamination; tolerate at most k invalid sources (not arbitrary agents).
import {validateExt,spaceSize,groupGeometry,lawsExt,transform,marginal,seedFor,select,loss,point} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
import {simplexMax} from "./probabilityBounds.js";
import {jointState} from "./jointCalibration.js";
export const SOURCE_DEFAULTS={sourceCount:5,sourceBadBudget:1,sourceBadActual:1,sourceLabelBound:.08,sourceHuberBound:.06,sourceSeverity:.8};
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.max(0,Math.min(1,v)),seq=n=>Array.from({length:n},(_,i)=>i),real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
export function validateSources(raw){
 const c=validateExt({...SOURCE_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"});
 if(!int(c.sourceCount,3,9)||!int(c.sourceBadBudget,0,Math.floor((c.sourceCount-1)/2))||!int(c.sourceBadActual,0,c.sourceCount)||!real(c.sourceLabelBound,0,.49)||!real(c.sourceHuberBound,0,.95)||!real(c.sourceSeverity,0,1)||c.m<100||spaceSize(c)>100000)throw Error("Источники: 3–9, бюджет недостоверных менее половины, M≥100, до 100000 наблюдений");
 return c;
}
export function huberInverse(l,u,h){return [clip((l-h)/(1-h)),clip(u/(1-h))];}
// e_x=P(true other class | recorded class x) in the pre-contamination
// component; e0+e1<1. Fractional linear extrema occur at rectangle vertices.
export function inverseLabelPair(R,e0,e1){
 const bounds=[[],[]];
 for(const a of [0,e0])for(const b of [0,e1])for(const r of R[0])for(const s of R[1]){
  const d=1-a-b;bounds[0].push(((1-b)*r-a*s)/d);bounds[1].push(((1-a)*s-b*r)/d);
 }
 return bounds.map(v=>[clip(Math.min(...v)-1e-12),clip(Math.max(...v)+1e-12)]);
}
export function rankEnvelope(boxes,k){
 if(!int(k,0,Math.floor((boxes.length-1)/2)))throw Error("Недопустимый бюджет источников");
 return [boxes.map(a=>a[0]).sort((a,b)=>b-a)[k],boxes.map(a=>a[1]).sort((a,b)=>a-b)[k]];
}
function feasible(B){return B.every(a=>a[0]<=a[1])&&sum(B.map(a=>a[0]))<=1+1e-12&&sum(B.map(a=>a[1]))>=1-1e-12;}
function tighten(B){if(!feasible(B))return B.map(()=>[0,1]);const l=sum(B.map(a=>a[0])),u=sum(B.map(a=>a[1]));return B.map(([a,b])=>[clip(Math.max(a,1-u+b)-1e-12),clip(Math.min(b,1-l+a)+1e-12)]);}
export function sourceFit(counts,declared,alpha,k){
 const S=counts.length,B=counts[0][0].length,E=2*S*sum(counts[0][0].map(a=>a.length));
 const radii=counts.map(row=>row.map(a=>a.map(v=>Math.sqrt(Math.log(2*E/alpha)/(2*sum(v))))));
 const hat=counts.map(row=>row.map(a=>a.map(v=>v.map(t=>t/sum(v)))));
 const perSource=hat.map((row,s)=>row[0].map((a,g)=>a.map((_,j)=>{
  const R=[0,1].map(x=>huberInverse(clip(row[x][g][j]-radii[s][x][g]),clip(row[x][g][j]+radii[s][x][g]),declared[s].h));
  return inverseLabelPair(R,declared[s].e,declared[s].e);
 })));
 const pooled=[0,1].map(x=>seq(B).map(g=>{
  const N=sum(counts.map(row=>sum(row[x][g]))),w=counts.map(row=>sum(row[x][g])/N);
  const contamination=declared.map(v=>1-(1-v.e)*(1-v.h));
  // arbitrary invalid source replaces its ordinary bound with 1.
  const penalty=sum(w.map((v,s)=>v*contamination[s]))+sum(w.map((v,s)=>v*(1-contamination[s])).sort((a,b)=>b-a).slice(0,k));
  const radius=penalty+sum(w.map((v,s)=>v*radii[s][x][g]));
  return hat[0][x][g].map((_,j)=>{const p=sum(w.map((v,s)=>v*hat[s][x][g][j]));return [clip(p-radius),clip(p+radius)];});
 }));
 const naive=[0,1].map(x=>seq(B).map(g=>{const N=sum(counts.map(row=>sum(row[x][g]))),h=Math.sqrt(Math.log(2*E/alpha)/(2*N));return hat[0][x][g].map((_,j)=>{const p=sum(counts.map(row=>row[x][g][j]))/N;return [clip(p-h),clip(p+h)];});}));
 const rank=[0,1].map(x=>seq(B).map(g=>hat[0][x][g].map((_,j)=>rankEnvelope(perSource.map(row=>row[g][j][x]),k))));
 const intersection=rank.map((row,x)=>row.map((a,g)=>a.map(([l,u],j)=>[Math.max(l,pooled[x][g][j][0]),Math.min(u,pooled[x][g][j][1])])));
 const compatible=intersection.every(row=>row.every(feasible));
 return {E,radii,perSource,naive:naive.map(row=>row.map(tighten)),pooled:pooled.map(row=>row.map(tighten)),rank:rank.map(row=>row.map(tighten)),intersection:intersection.map(row=>row.map(tighten)),compatible};
}
function likelihood(T,boxes){
 return {low:boxes.map((row,x)=>row.map((a,g)=>T[g].map(h=>clip(-simplexMax(h.map(v=>-v),a.map(v=>v[0]),a.map(v=>v[1]))-1e-12)))),high:boxes.map((row,x)=>row.map((a,g)=>T[g].map(h=>clip(simplexMax(h,a.map(v=>v[0]),a.map(v=>v[1]))+1e-12))))};
}
export function robustSourceStudy(raw,rep=0){
 const c=validateSources(raw),q=lawsExt(c).nominal,G=c.groups.map(groupGeometry),T=transform(c,G),target=marginal(T,q),shape=G.map(g=>g.pairs.length),S=c.sourceCount;
 const declared=seq(S).map(s=>({e:c.sourceLabelBound*(s+1)/S,h:c.sourceHuberBound*(s+1)/S,N:c.m*(1+(s%2))}));
 if(declared.some(a=>a.N>200000))throw Error("Слишком большой объём источника");
 const actual=declared.map((v,s)=>({...v,e:s<c.sourceBadActual?.5*c.sourceSeverity:v.e*c.sourceSeverity,h:s<c.sourceBadActual?c.sourceSeverity:v.h*c.sourceSeverity}));
 const seed=seedFor(c.seed,410001+rep),r=random(seed),counts=actual.map(v=>[0,1].map(x=>q[x].map((a,g)=>multinomial(v.N,a.map((p,j)=>(1-v.h)*((1-v.e)*p+v.e*q[1-x][g][j])+v.h*+(j===(x===0?c.groups[g]:0))),r))));
 const F=sourceFit(counts,declared,c.alpha,c.sourceBadBudget);
 const invalid=actual.filter((v,s)=>v.e>declared[s].e+1e-12||v.h>declared[s].h+1e-12).length,scope=invalid<=c.sourceBadBudget;
 const names=["Объединение без поправки","Объединение + бюджет TV","Ранговая область источников","Пересечение областей","Байес: известный закон"],keys=["naive","pooled","rank","intersection"],tables=keys.map(k=>likelihood(T,F[k]));
 const rows=names.map(policy=>({policy,rep,coverage:0,loss:0,fn:0,fp:0,posteriorMass:0,width:0,violation:0,unsafePreference:0}));
 let total=0;
 for(let i=0;i<spaceSize(c);i++){
  const ix=jointState(shape,i),p=target.map(row=>prod(ix.map((v,g)=>row[g][v]))),w=(1-c.prior)*p[0]+c.prior*p[1];if(!w)continue;total+=w;
  const exact=c.prior*p[1]/w,intervals=[...tables.map(A=>point(c,A,ix)),[exact,exact]];
  intervals.forEach(([l,u],j)=>{
   const risk=[c.b*exact,c.f+(c.d-c.f)*exact,c.c],a=j===4?risk.indexOf(Math.min(...risk)):j===3&&!F.compatible?2:select(c,l,u),m=rows[j];
   m.loss+=w*risk[a];m.width+=w*(u-l);if(exact>=l-1e-10&&exact<=u+1e-10)m.posteriorMass+=w;
   if(a!==2){m.coverage+=w;if(a===0)m.fn+=w*exact/c.prior;else m.fp+=w*(1-exact)/(1-c.prior);if(risk[a]>c.c+1e-10)m.violation+=w;if(risk[a]>Math.min(risk[0],risk[1])+1e-10)m.unsafePreference+=w;}
  });
 }
 if(Math.abs(total-1)>1e-8)throw Error("Нарушена нормировка");
 const included=keys.slice(1).map(k=>F[k].every((row,x)=>row.every((a,g)=>a.every(([l,u],j)=>q[x][g][j]>=l-1e-10&&q[x][g][j]<=u+1e-10))));
 if(scope&&included.every(Boolean)&&F.compatible&&(rows.slice(1,4).some(v=>v.posteriorMass<1-1e-8||v.violation>1e-8||v.unsafePreference>1e-8)||rows[3].coverage+1e-8<Math.max(rows[1].coverage,rows[2].coverage)||rows[3].loss>Math.min(rows[1].loss,rows[2].loss)+1e-8))throw Error("Нарушено неухудшение");
 const summary=rows.map((v,i)=>({...v,certificateApplicable:i===0?"not_claimed":i===4?"oracle_control":scope&&(i!==3||F.compatible)?"conditional_on_joint_event":"not_claimed"}));
 return {summary,trace:declared.map((v,s)=>({rep,source:s+1,N:v.N,labelBound:v.e,huberBound:v.h,actualLabel:actual[s].e,actualHuber:actual[s].h,invalid:actual[s].e>v.e+1e-12||actual[s].h>v.h+1e-12})),counts,declared,actual,invalid,scope,included,compatible:F.compatible,fit:F,seed,appliedModel:{...Object.fromEntries(Object.keys(SOURCE_DEFAULTS).map(k=>[k,c[k]])),groups:c.groups,u:c.u,rho:c.rho,rhoScale:c.rhoScale,prior:c.prior,drop:c.drop,m:c.m,alpha:c.alpha,b:c.b,f:c.f,d:c.d,c:c.c,seed:c.seed},warning:"Стационарные чистые законы, известный prior, MCAR, независимые группы. Объёмы заданы по зарегистрированному классу. e — доля противоположного истинного класса среди записей данного класса ДО произвольного загрязнения; h — верхняя доля произвольной примеси. Не более k источников нарушают свои внешние ограничения. Истинные значения используются только генератором и контрольной оценкой. Непустая область не доказывает предпосылки. M14 не включена."};
}
