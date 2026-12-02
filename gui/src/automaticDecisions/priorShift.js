/* E2.38: finite-sample label-shift identification with optional audited prior
   and externally declared class-conditional TV / audit-lag envelopes.
   Truth is used only for synthetic sampling and post-selection evaluation. */
import {validateSafe,SAFE_DEFAULTS,oneSidedBinomial,technicalAllowed,candidateAction,finiteSpecs} from "./safeDecision.js";
import {lawsExt,calibration,tables,transform,marginal,spaceSize,seedFor,select,loss} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
export const PRIOR_DEFAULTS={priorTarget:.0033,priorSourceN:5000,priorTargetN:20000,priorAuditN:1000,priorDrift:0,priorDriftBound:0,priorAuditLag:0,priorLagBound:0};
const sum=a=>a.reduce((z,v)=>z+v,0),clip=v=>Math.max(0,Math.min(1,v)),real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
export function validatePrior(raw){
 const c=validateSafe({...PRIOR_DEFAULTS,...raw});
 if(!real(c.priorTarget,1e-8,1-1e-8)||!int(c.priorSourceN,100,100000)||!int(c.priorTargetN,100,100000)||!int(c.priorAuditN,0,100000)||!["priorDrift","priorDriftBound","priorAuditLag","priorLagBound"].every(k=>real(c[k],0,1)))throw Error("Некорректные параметры сдвига prior");
 return c;
}
export function intersectRanges(a,b){
 if(!a||!b)return null;const l=Math.max(a[0],b[0]),u=Math.min(a[1],b[1]);return l<=u?[l,u]:null;
}
// For each binary feature the attainable mixture rate at pi is an interval.
// Intersect the two affine inequalities with [0,1]; no division by a
// near-zero confusion determinant. Independent feature intervals are an outer relaxation.
export function labelShiftRange(features,delta=0){
 if(!real(delta,0,1)||!Array.isArray(features)||!features.length)throw Error("Некорректные интервалы признаков");
 let range=[0,1];
 function constrain(a,b){ // a+b*pi <= 0
  if(!range)return;
  // Tolerance widens rather than shrinks the admissible region.
  const tol=1e-12;
  if(Math.abs(b)<=tol){if(a>2*tol)range=null;return;}
  const cut=(tol-a)/b;
  range=intersectRanges(range,b>0?[0,Math.min(1,cut)]:[Math.max(0,cut),1]);
 }
 for(const f of features){
  if(![f.source0,f.source1,f.target].every(v=>Array.isArray(v)&&v.length===2&&real(v[0],0,1)&&real(v[1],v[0],1)))throw Error("Некорректный доверительный интервал признака");
  const l0=clip(f.source0[0]-delta),u0=clip(f.source0[1]+delta),l1=clip(f.source1[0]-delta),u1=clip(f.source1[1]+delta);
  constrain(l0-f.target[1],l1-l0);
  constrain(f.target[0]-u0,u0-u1);
 }
 return range;
}
export function posteriorRange(pi,low,high,delta=0){
 if(!pi)return [0,1];
 const l0=clip(low[0]-delta),l1=clip(low[1]-delta),u0=clip(high[0]+delta),u1=clip(high[1]+delta);
 const a=pi[0]*l1,b=(1-pi[0])*u0,c=pi[1]*u1,d=(1-pi[1])*l0;
 // Conservative treatment of a zero denominator, including impossible observations.
 return [a+b>0?a/(a+b):0,c+d>0?c/(c+d):1];
}
export function mixRange(pi,v){
 if(!pi)throw Error("Пустой интервал prior");const a=(1-pi[0])*v[0]+pi[0]*v[1],b=(1-pi[1])*v[0]+pi[1]*v[1];return [Math.min(a,b),Math.max(a,b)];
}
export function bbsePoint(features){
 const num=sum(features.map(f=>(f.mean1-f.mean0)*(f.meanTarget-f.mean0))),den=sum(features.map(f=>(f.mean1-f.mean0)**2));
 return den>1e-12?clip(num/den):null;
}
const rangeStatus=r=>!r?"empty":r[1]-r[0]>=1-1e-12?"unidentified":"bounded";
function normalizeCheck(v){if(v.some(p=>!Number.isFinite(p)||p<0)||Math.abs(sum(v)-1)>1e-8)throw Error("Нарушена нормировка");}
function classSummary(H,c,prior){
 const classCov=H.map(r=>clip(r[0]+r[1])),classLoss=H.map((r,x)=>sum(r.map((p,a)=>p*loss(c,a,x))));
 return {fn:clip(H[1][0]),fp:clip(H[0][1]),coverage:mixRange([prior,prior],classCov)[0],loss:mixRange([prior,prior],classLoss)[0],classCov,classLoss,escalation0:clip(H[0][2]),escalation1:clip(H[1][2]),endToEndFNWorst:clip(H[1][0]+H[1][2]),endToEndFPWorst:clip(H[0][1]+H[0][2])};
}
// Class-wise validation in the SOURCE domain, transfer by declared TV.
// Class-wise bounds are then mixed at the two prior endpoints.
export function priorCandidateBounds(c,pi,H,Q,tv,a,structural=false){
 if(structural)return {fnUpper:0,fpUpper:0,coverageLower:0,lossUpper:c.c};
 const N=c.safeValidationN,L=Math.max(c.b,c.f,c.d,c.c),delta=c.priorDriftBound,h=Math.sqrt(Math.log(1/a)/(2*N));
 const fnUpper=Math.min(clip(oneSidedBinomial(H[1][0],N,a)[1]+delta),clip(Q[1][0]+tv[1]+delta));
 const fpUpper=Math.min(clip(oneSidedBinomial(H[0][1],N,a)[1]+delta),clip(Q[0][1]+tv[0]+delta));
 const cov=[0,1].map(x=>Math.max(clip(oneSidedBinomial(H[x][0]+H[x][1],N,a)[0]-delta),clip(Q[x][0]+Q[x][1]-tv[x]-delta)));
 const risks=[0,1].map(x=>Math.min(L,sum(H[x].map((v,j)=>v*loss(c,j,x)))/N+L*(h+delta),sum(Q[x].map((v,j)=>v*loss(c,j,x)))+L*(tv[x]+delta)));
 return {fnUpper,fpUpper,coverageLower:mixRange(pi,cov)[0],lossUpper:mixRange(pi,risks)[1],classCovLower:cov,classLossUpper:risks};
}
export function priorShiftStudy(raw,rep=0){
 const c=validatePrior(raw),seeds=Array.from({length:5},(_,i)=>seedFor(c.seed,380000+rep*7+i)),[calSeed,sourceSeed,targetSeed,auditSeed,validationSeed]=seeds;
 const source=lawsExt(c).nominal,target=source.map(row=>row.map(q=>q.slice()));
 // Explicit stress: interpolate the first positive-class group toward its negative-class law.
 target[1][0]=source[1][0].map((v,j)=>(1-c.priorDrift)*v+c.priorDrift*source[0][0][j]);
 const alphaPart=c.alpha/3,cc={...c,alpha:alphaPart},counts=calibration(cc,source,calSeed),B=tables(cc,counts),T=transform(c,B.G),S=marginal(T,source),P=marginal(T,target),Q=marginal(T,B.hat),shape=B.G.map(g=>g.pairs.length),size=spaceSize(c);
 const tv=B.radii.map(row=>1-row.reduce((v,r)=>v*(1-r/2),1)),src=[[],[]],dst=[[],[]],nom=[[],[]],states=[];
 for(let i=0;i<size;i++){
  const ix=new Array(shape.length);let z=i;
  for(let g=shape.length-1;g>=0;g--){ix[g]=z%shape[g];z=Math.floor(z/shape[g]);}
  const pairs=ix.map((v,g)=>B.G[g].pairs[v]),delivered=sum(pairs.map(v=>v[0])),positives=sum(pairs.map(v=>v[1]));
  const features=[...pairs.map(([m,k])=>+(m>0&&2*k>m)),+(delivered>0&&2*positives>delivered),+(positives>0)];
  // Include known MCAR mask mass in full observation likelihood bounds.
  const factor=ix.reduce((v,k,g)=>{
   const j=B.G[g].H[k].findIndex(x=>x>0);return v*(j<0?0:T[g][k][j]/B.G[g].H[k][j]);
  },1);
  const low=[0,1].map(x=>factor*ix.reduce((v,k,g)=>v*B.low[x][g][k],1)),high=[0,1].map(x=>factor*ix.reduce((v,k,g)=>v*B.high[x][g][k],1));
  states.push({features,delivered,low,high});
  for(let x=0;x<2;x++){src[x].push(ix.reduce((v,k,g)=>v*S[x][g][k],1));dst[x].push(ix.reduce((v,k,g)=>v*P[x][g][k],1));nom[x].push(ix.reduce((v,k,g)=>v*Q[x][g][k],1));}
 }
 for(const v of [...src,...dst,...nom])normalizeCheck(v);
 const targetMix=dst[0].map((v,i)=>(1-c.priorTarget)*v+c.priorTarget*dst[1][i]);normalizeCheck(targetMix);
 const rs=random(sourceSeed),HS=src.map(p=>multinomial(c.priorSourceN,p,rs)),HT=multinomial(c.priorTargetN,targetMix,random(targetSeed));
 const piAudit=(1-c.priorAuditLag)*c.priorTarget+c.priorAuditLag*c.prior,auditK=c.priorAuditN?multinomial(c.priorAuditN,[1-piAudit,piAudit],random(auditSeed))[1]:null;
 const F=states[0].features.length,ap=alphaPart/(6*F+2),features=Array.from({length:F},(_,j)=>{
  const k0=sum(states.map((s,i)=>s.features[j]*HS[0][i])),k1=sum(states.map((s,i)=>s.features[j]*HS[1][i])),kt=sum(states.map((s,i)=>s.features[j]*HT[i]));
  return {feature:j<shape.length?"group_"+(j+1):j===shape.length?"majority":"any_positive",k0,k1,kt,mean0:k0/c.priorSourceN,mean1:k1/c.priorSourceN,meanTarget:kt/c.priorTargetN,source0:oneSidedBinomial(k0,c.priorSourceN,ap),source1:oneSidedBinomial(k1,c.priorSourceN,ap),target:oneSidedBinomial(kt,c.priorTargetN,ap)};
 });
 const auditRaw=auditK===null?[0,1]:oneSidedBinomial(auditK,c.priorAuditN,ap),audit=auditK===null?[0,1]:[clip(auditRaw[0]-c.priorLagBound),clip(auditRaw[1]+c.priorLagBound)],bbse=labelShiftRange(features,c.priorDriftBound),combined=intersectRanges(bbse,audit),pBBSE=bbsePoint(features);
 const ranges=[{method:"BBSE",range:bbse},{method:"Аудит",range:audit},{method:"Пересечение",range:combined}].map(v=>({...v,low:v.range?.[0]??null,high:v.range?.[1]??null,width:v.range?v.range[1]-v.range[0]:null,status:rangeStatus(v.range),contains:!!v.range&&v.range[0]<=c.priorTarget+1e-12&&v.range[1]>=c.priorTarget-1e-12}));
 const rv=random(validationSeed),V=src.map(p=>multinomial(c.safeValidationN,p,rv)),cap=Math.min(c.c,c.safeRiskCap),decisionConfig={...c,c:cap};
 function prepare(pi,delta){return states.map(s=>{const [lo,hi]=posteriorRange(pi,s.low,s.high,delta);return {...s,lo,hi,safe:select(decisionConfig,lo,hi)};});}
 function evaluate(prepared,act){
  const A=[[0,0,0],[0,0,0]],H=[[0,0,0],[0,0,0]],N=[[0,0,0],[0,0,0]];let violation=0,technicalViolation=0,posteriorMass=0,width=0;
  for(let i=0;i<size;i++){
   const s=prepared[i],a=act(s);for(let x=0;x<2;x++){A[x][a]+=dst[x][i];N[x][a]+=nom[x][i];H[x][a]+=V[x][i];}
   const z0=(1-c.priorTarget)*dst[0][i],z1=c.priorTarget*dst[1][i],z=z0+z1;
   if(z>0&&z1/z>=s.lo-1e-12&&z1/z<=s.hi+1e-12)posteriorMass+=z;
   width+=z*(s.hi-s.lo);
   if(a!==2&&z>0&&(z0*loss(c,a,0)+z1*loss(c,a,1))/z>cap+1e-10)violation+=z;
   if(!technicalAllowed(c,a,s.delivered))technicalViolation+=z;
  }
  return {actual:classSummary(A,c,c.priorTarget),validation:H,nominal:N,violation:clip(violation),technicalViolation:clip(technicalViolation),posteriorMass:clip(posteriorMass),width:clip(width)};
 }
 const gate=s=>candidateAction(c,s,{t0:1,t1:0});
 function row(policy,e,extra={}){return {policy,rep,...e.actual,violation:e.violation,technicalViolation:e.technicalViolation,posteriorMass:e.posteriorMass,width:e.width,...extra};}
 function ordinary(policy,pi,delta){
  if(!pi)return {policy,rep,status:"no_prior_interval",fn:null,fp:null,coverage:null,loss:null};
  return row(policy,evaluate(prepare(pi,delta),gate),{priorLow:pi[0],priorHigh:pi[1]});
 }
 const summary=[ordinary("Фиксированный prior",[c.prior,c.prior],0),ordinary("BBSE точечный",pBBSE===null?null:[pBBSE,pBBSE],0),ordinary("Аудит: интервал",audit,c.priorDriftBound),ordinary("BBSE: интервал",bbse,c.priorDriftBound),ordinary("Пересечение: интервал",combined,c.priorDriftBound),ordinary("Известный тестовый prior",[c.priorTarget,c.priorTarget],c.priorDriftBound)];
 const specs=finiteSpecs(c),a=alphaPart/(6*specs.length),prepared=combined?prepare(combined,c.priorDriftBound):null;
 const candidates=prepared?specs.map(spec=>{
  const e=evaluate(prepared,s=>candidateAction(c,s,spec)),b=priorCandidateBounds(c,combined,e.validation,e.nominal,tv,a,!!spec.escalate);
  return {...spec,...b,validationCounts:e.validation,nominalCounts:e.nominal,feasible:b.fnUpper<=c.safeFN&&b.fpUpper<=c.safeFP&&b.coverageLower>=c.safeCoverage};
 }):[];
 const best=candidates.filter(v=>v.feasible).sort((a,b)=>a.lossUpper-b.lossUpper||b.coverageLower-a.coverageLower||a.id-b.id)[0]||null;
 summary.push(best?row("M14-P: интервальный prior",evaluate(prepared,s=>candidateAction(c,s,best)),{status:"certified_candidate_conditional",candidate:best.id,fnUpper:best.fnUpper,fpUpper:best.fpUpper,coverageLower:best.coverageLower,lossUpper:best.lossUpper,priorLow:combined[0],priorHigh:combined[1]}):{policy:"M14-P: интервальный prior",rep,status:combined?"no_certified_candidate":"no_prior_interval",fn:null,fp:null,coverage:null,loss:null});
 const actualTV=[0,1].map(x=>.5*sum(src[x].map((v,i)=>Math.abs(v-dst[x][i])))),actualLag=Math.abs(piAudit-c.priorTarget),conditionsByDesign=Math.max(...actualTV)<=c.priorDriftBound+1e-12&&(auditK===null||actualLag<=c.priorLagBound+1e-12);
 const calibrationIncluded=source.every((row,x)=>row.every((q,g)=>sum(q.map((v,j)=>Math.abs(v-B.hat[x][g][j])))<=B.radii[x][g]+1e-12));
 const separationLower=Math.max(0,...features.map(f=>Math.max(f.source1[0]-f.source0[1],f.source0[0]-f.source1[1])-2*c.priorDriftBound));
 // The synthetic control may discover an invalid envelope. Never use truth to
 // select a policy, but report that the resulting candidate has no guarantee.
 if(best&&!conditionsByDesign)summary.at(-1).status="candidate_unvalidated_stress";
 return {appliedModel:{family:"l1",priorSource:c.prior,priorTarget:c.priorTarget,priorDrift:c.priorDrift,priorDriftBound:c.priorDriftBound,priorAuditLag:c.priorAuditLag,priorLagBound:c.priorLagBound,groups:c.groups,u:c.u,rho:c.rho,rhoScale:c.rhoScale,drop:c.drop,m:c.m,alpha:c.alpha,b:c.b,f:c.f,d:c.d,c:c.c,seed:c.seed,sourceN:c.priorSourceN,targetN:c.priorTargetN,auditN:c.priorAuditN,validationN:c.safeValidationN},summary,trace:ranges.map(({range,...v})=>({...v,rep})),ranges,features,auditK,auditRaw,bbsePoint:pBBSE,piAudit,actualTV,actualLag,conditionsByDesign,calibrationIncluded,separationLower,pointEstimateWeak:separationLower<=1e-12,certificateApplicable:conditionsByDesign?"conditional_on_joint_event":"not_claimed",diagnosticStatus:combined?"not_rejected":"inconsistent_intervals",selected:best?.id??null,candidates,counts,seeds,tv,priorAlpha:ap,validationAlpha:a,alphaPart,sourceHist:HS.map(v=>v.map((n,i)=>[i,n]).filter(a=>a[1]>0)),targetHist:HT.map((n,i)=>[i,n]).filter(a=>a[1]>0),validationHist:V.map(v=>v.map((n,i)=>[i,n]).filter(a=>a[1]>0)),warning:"Гарантия условна: независимые выборки, ограничение TV каждого рабочего условного закона и ограничение сдвига частоты между аудитом и рабочим окном заданы извне. При нарушении этих границ сертификат не заявляется. Непустое пересечение не доказывает стационарность. M14-P — конечное семейство, не глобальная оптимизация. Истинные prior/TV используются только генератором и контрольной оценкой."};
}
