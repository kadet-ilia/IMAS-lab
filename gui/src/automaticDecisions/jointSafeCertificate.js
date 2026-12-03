// E2.37–42 integrated finite observed-law certificate, no independence
// assumptions within a request. Prespecified independent time blocks.
// Audited target prior + target class-stratified observed validation.
// Sources can have label contamination and arbitrary joint dependence.
import {validateSafe,SAFE_DEFAULTS,finiteSpecs,candidateAction,technicalAllowed,oneSidedBinomial} from "./safeDecision.js";
import {sourceFit,SOURCE_DEFAULTS} from "./robustSources.js";
import {simplexMax} from "./probabilityBounds.js";
import {empiricalUpper} from "./eventCertificates.js";
import {seedFor,spaceSize,groupGeometry,mixLaw,transform,marginal,select,loss} from "./extendedModel.js";
import {jointState} from "./jointCalibration.js";
import {random,multinomial} from "./kernel.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),clip=v=>Math.max(0,Math.min(1,v)),int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
export const JC_DEFAULTS={jcEpochs:3,jcAudit:4000,jcDrift:.04,jcActualDrift:.03,jcPriorChange:.15,jcActualPriorChange:.12,jcHidden:.25,jcMask:.15,jcOperatorFN:.04,jcOperatorFP:.04,jcOperatorFailure:.02,jcOperatorCost:.1,jcEndFN:.1,jcEndFP:.1,jcFail:.1,jcRisk:2};
export function validateJointSafe(raw){
 const c=validateSafe({...SAFE_DEFAULTS,...SOURCE_DEFAULTS,...JC_DEFAULTS,...raw});
 if(!int(c.jcEpochs,1,6)||!int(c.jcAudit,100,100000)||!int(c.sourceCount,3,9)||!int(c.sourceBadBudget,0,Math.floor((c.sourceCount-1)/2))||!int(c.sourceBadActual,0,c.sourceCount)||!real(c.sourceLabelBound,0,.49)||!real(c.sourceHuberBound,0,.95)||!real(c.sourceSeverity,0,1)||!["jcDrift","jcActualDrift","jcPriorChange","jcActualPriorChange","jcHidden","jcMask","jcOperatorFN","jcOperatorFP","jcOperatorFailure","jcEndFN","jcEndFP","jcFail"].every(k=>real(c[k],0,1))||!real(c.jcOperatorCost,0,1000)||!real(c.jcRisk,0,1000)||c.m<100||spaceSize(c)>512||c.jcEpochs*c.reps*spaceSize(c)*(c.safeLevels**2+1)>2000000||c.jcEpochs*c.reps*c.sourceCount*c.m>2e7)throw Error("E2.37–42: 1–6 предзаданных эпох, до 512 совместных наблюдений, корректные бюджеты источников/переноса и внешние ограничения экспертной обработки");
 return c;
}
function normalized(a){const s=sum(a);if(Math.abs(s-1)>1e-8||a.some(v=>!Number.isFinite(v)||v<0))throw Error("Joint law");return a.map(v=>v/s);}
function mix(a,b,t){return a.map((v,i)=>(1-t)*v+t*b[i]);}
function joint(row,shape){return normalized(seq(shape.reduce((a,b)=>a*b,1)).map(i=>jointState(shape,i).reduce((p,j,g)=>p*row[g][j],1)));}
function coupled(row,shape){
 const F=row.map(a=>{let s=0;return a.map(v=>Math.min(1,s+=v));}),cuts=[...new Set([0,1,...F.flat()])].sort((a,b)=>a-b),out=seq(shape.reduce((a,b)=>a*b,1)).map(()=>0);
 for(let i=1;i<cuts.length;i++){const u=(cuts[i]+cuts[i-1])/2,j=F.reduce((s,a,g)=>{const k=a.findIndex(v=>u<v);return s*shape[g]+(k<0?a.length-1:k);},0);out[j]+=cuts[i]-cuts[i-1];}
 return normalized(out);
}
export function jointSafeLaws(c){
 const G=c.groups.map(groupGeometry),shape=G.map(v=>v.pairs.length),S=spaceSize(c),T=transform(c,G),T1=transform({...c,stress:"mnar",eta:.6},G,true);
 const full=c.u.map(row=>row.map((u,g)=>mixLaw(c.groups[g],u,c.rho[g]*c.rhoScale))),alt=c.u.map((row,x)=>row.map((u,g)=>mixLaw(c.groups[g],.5*u+.5*(x?.7:.3),c.rho[g]*c.rhoScale)));
 const A=marginal(T,full),B=marginal(T1,alt),C=marginal(T1,full),jointMask=(x)=>{const v=seq(S).map(()=>0);v[0]=1;return mix(joint(C[x],shape),v,.35);};
 const source=A.map((row,x)=>normalized(mix(mix(joint(row,shape),coupled(B[x],shape),c.jcHidden),jointMask(x),c.jcMask)));
 const contrary=source.map((_,x)=>{const v=seq(S).map(()=>0);v[x?0:S-1]=1;return v;});
 const states=seq(S).map(i=>({i,delivered:sum(jointState(shape,i).map((j,g)=>G[g].pairs[j][0]))}));
 return {source,contrary,states,shape};
}
export function expandBoxes(box,delta){
 const l=box.map(v=>clip(v[0]-delta)),u=box.map(v=>clip(v[1]+delta));
 if(l.some((v,i)=>v>u[i])||sum(l)>1+1e-10||sum(u)<1-1e-10)return null;
 const sl=sum(l),su=sum(u);return l.map((v,i)=>[clip(Math.max(v,1-su+u[i])-1e-12),clip(Math.min(u[i],1-sl+v)+1e-12)]);
}
function posterior(boxes,i,P){
 const [l0,u0]=boxes[0][i],[l1,u1]=boxes[1][i],a=P[0]*l1,b=(1-P[0])*u0,d=P[1]*u1,e=(1-P[1])*l0;
 // Conservative even at pi=0 or 1 and impossible cells.
 return [a+b>0?a/(a+b):0,d+e>0?d/(d+e):1];
}
function extrema(box,v){
 const lo=box.map(a=>a[0]),hi=box.map(a=>a[1]),a=Math.min(...v),b=Math.max(...v),pad=1e-11*Math.max(1,Math.abs(a),Math.abs(b));
 if(a===b)return [a,b];
 return [Math.max(a,-simplexMax(v.map(t=>-t),lo,hi)-pad),Math.min(b,simplexMax(v,lo,hi)+pad)];
}
const endpoints=(p,v)=>p.map(t=>(1-t)*v[0]+t*v[1]);
function classVectors(c,A,x){
 // auto errors are conditional on ALL requests of that class; a2 is
 // escalation. Adversarial external bounds for successful operator outcome.
 const h=x?c.jcOperatorFN:c.jcOperatorFP,fail=c.jcOperatorFailure;
 // Failed threat = miss. Failed normal = no false reaction. Upper bounds
 // assume unknown failure and conditional error up to declared values.
 const end=x?fail+(1-fail)*h:h;
 return [A.map(a=>+(a===(x?0:1))),A.map(a=>+(a!==2)),A.map(a=>a===2?c.c:loss(c,a,x)),A.map(a=>a===2?end:+(a===(x?0:1))),A.map(a=>a===2?fail:0),A.map(a=>a===2?c.jcOperatorCost+(x?c.b*end+c.d*(1-end):c.f*end):loss(c,a,x))];
}
function combine(c,A,boxes,validation,alpha,P){
 const B=[0,1].map(x=>{
  const V=classVectors(c,A,x),N=sum(validation[x]);
  return V.map((v,j)=>{
   const model=extrema(boxes[x],v);
   if(v.every(z=>z===v[0]))return {model,validation:model,combined:model};
   const support=[...new Set(v)],counts=support.map(z=>sum(validation[x].filter((_,i)=>v[i]===z)));
   let val;
   if(support.length===2&&support.includes(0)&&support.includes(1)){
    val=oneSidedBinomial(counts[support.indexOf(1)],N,alpha);
   }else{
    const up=empiricalUpper(counts,support,alpha).upper,down=-empiricalUpper(counts,support.map(z=>-z),alpha).upper;
    val=[down,up];
   }
   const z=[Math.max(model[0],val[0]),Math.min(model[1],val[1])];
   // Incompatibility is flagged separately: never shrink to an empty set
   // and continue with a certificate.
   return {model,validation:val,combined:z};
  });
 });
 const compatible=B.every(row=>row.every(v=>v.combined[0]<=v.combined[1]+1e-12));
 const low=(x,j)=>B[x][j].combined[0],high=(x,j)=>B[x][j].combined[1],L=j=>Math.min(...endpoints(P,[low(0,j),low(1,j)])),U=j=>Math.max(...endpoints(P,[high(0,j),high(1,j)]));
 const bounds={fnUpper:high(1,0),fpUpper:high(0,0),coverageLower:L(1),lossUpper:U(2),endFNUpper:high(1,3),endFPUpper:high(0,3),failureUpper:U(4),totalUpper:U(5)};
 const gates={fn:bounds.fnUpper<=c.safeFN,fp:bounds.fpUpper<=c.safeFP,coverage:bounds.coverageLower>=c.safeCoverage,endFN:bounds.endFNUpper<=c.jcEndFN,endFP:bounds.endFPUpper<=c.jcEndFP,failed:bounds.failureUpper<=c.jcFail,loss:bounds.totalUpper<=c.jcRisk};
 return {B,compatible,bounds,gates,feasible:compatible&&Object.values(gates).every(Boolean)};
}
export function jointSafeFit(c,input,states,alpha){
 const K=states.length,{counts,declared,audit,validation}=input;
 if(!int(audit.n,1,100000)||!int(audit.k,0,audit.n)||counts.length!==c.sourceCount||declared.length!==c.sourceCount||validation.length!==2||validation.some(v=>v.length!==K||v.some(x=>!int(x,0,100000))||sum(v)!==c.safeValidationN)||counts.some(row=>row.length!==2||row.some(v=>v.length!==K||v.some(x=>!int(x,0,100000))||sum(v)<1))||declared.some(v=>!real(v.e,0,.49)||!real(v.h,0,.95)))throw Error("Invalid evidence");
 // sourceFit operates on one alphabet containing entire joint observation.
 // Bounds are simultaneous over cells/classes/sources, no factorization.
 const fit=sourceFit(counts.map(row=>row.map(a=>[a])),declared,alpha/3,c.sourceBadBudget),source=fit.intersection.map(row=>row[0]),boxes=source.map(a=>expandBoxes(a,c.jcDrift));
 const P0=oneSidedBinomial(audit.k,audit.n,alpha/6),P=[clip(P0[0]-c.jcPriorChange),clip(P0[1]+c.jcPriorChange)];
 const compatible=fit.compatible&&boxes.every(Boolean);
 const decision=states.map(({i,delivered})=>{
  const [lo,hi]=compatible?posterior(boxes,i,P):[0,1],a=select({...c,c:Math.min(c.c,c.safeRiskCap)},lo,hi);
  return {lo,hi,delivered,safe:technicalAllowed(c,a,delivered)?a:2};
 });
 const specs=finiteSpecs(c),level=alpha/(3*2*2*6*specs.length);
 const candidates=specs.map(spec=>{
  const A=decision.map(s=>candidateAction(c,s,spec)),b=combine(c,A,compatible?boxes:[0,1].map(()=>seq(K).map(()=>[0,1])),validation,level,P);
  return {...spec,actions:A,...b,feasible:compatible&&b.feasible};
 });
 const consistent=compatible&&candidates.every(v=>v.compatible);
 if(!consistent)candidates.forEach(v=>{v.feasible=false;});
 const eligible=candidates.filter(v=>v.feasible).sort((a,b)=>a.bounds.totalUpper-b.bounds.totalUpper||b.bounds.coverageLower-a.bounds.coverageLower||a.id-b.id);
 return {alpha,sourceAlpha:alpha/3,priorAlpha:alpha/6,level,fit,source,boxes,P0,P,compatible:consistent,sourceCompatible:compatible,decision,candidates,selected:eligible[0]?.id??null};
}
export function jointSafeActual(c,A,law,p){
 const V=[0,1].map(x=>classVectors(c,A,x).map(v=>sum(v.map((z,i)=>z*law[x][i])))),s=j=>(1-p)*V[0][j]+p*V[1][j];
 // Actual operator metrics here use declared worst-case functional, not
 // measured operator performance.
 return {fn:V[1][0],fp:V[0][0],coverage:s(1),loss:s(2),endFN:V[1][3],endFP:V[0][3],failed:s(4),total:s(5)};
}
export function jointSafeStudy(raw,rep=0){
 const c=validateJointSafe(raw),M=jointSafeLaws(c),N=c.safeValidationN,alpha=c.alpha/(c.jcEpochs*c.reps),epochs=[],summary=[],trace=[];
 for(let epoch=0;epoch<c.jcEpochs;epoch++){
  const seed=seedFor(c.seed,1110000+rep*100+epoch*3),r=random(seed),v=random(seedFor(seed,1)),a=random(seedFor(seed,2)),progress=c.jcEpochs===1?1:epoch/(c.jcEpochs-1);
  // Hidden regime and common-mask law are fixed within each time block.
  // Reference and target differ by bounded class-law drift. No future target
  // samples are used except designated independent target validation.
  const source=M.source.map((q,x)=>mix(q,M.contrary[x],progress*c.jcActualDrift/2));
  const target=source.map((q,x)=>mix(q,M.contrary[x],c.jcActualDrift*(.5+.5*progress)));
  const pi0=clip(c.prior+progress*c.jcActualPriorChange/2),pi=clip(pi0+(epoch%2?1:-1)*c.jcActualPriorChange*(.5+.5*progress));
  const declared=seq(c.sourceCount).map(s=>({e:c.sourceLabelBound*(s+1)/c.sourceCount,h:c.sourceHuberBound*(s+1)/c.sourceCount})),actual=declared.map((z,s)=>({e:s<c.sourceBadActual?.5*c.sourceSeverity:z.e*c.sourceSeverity,h:s<c.sourceBadActual?c.sourceSeverity:z.h*c.sourceSeverity}));
  const counts=actual.map(z=>[0,1].map(x=>multinomial(c.m,mix(mix(source[x],source[1-x],z.e),M.contrary[x],z.h),r)));
  const audit={n:c.jcAudit,k:multinomial(c.jcAudit,[1-pi0,pi0],a)[1]},validation=target.map(q=>multinomial(N,q,v));
  const tv=target.map((q,x)=>sum(q.map((z,i)=>Math.abs(z-source[x][i])))/2),invalid=actual.filter((z,s)=>z.e>declared[s].e+1e-12||z.h>declared[s].h+1e-12).length,scope=invalid<=c.sourceBadBudget&&Math.max(...tv)<=c.jcDrift+1e-12&&Math.abs(pi-pi0)<=c.jcPriorChange+1e-12;
  const input={counts,declared,audit,validation},fit=jointSafeFit(c,input,M.states,alpha),chosen=fit.candidates.find(v=>v.id===fit.selected),all=fit.candidates.map(v=>({id:v.id,...jointSafeActual(c,v.actions,target,pi)}));
  const actualChosen=chosen?all.find(v=>v.id===chosen.id):null;
  const covered=fit.compatible&&target.every((q,x)=>q.every((z,i)=>z>=fit.boxes[x][i][0]-1e-9&&z<=fit.boxes[x][i][1]+1e-9))&&pi>=fit.P[0]-1e-9&&pi<=fit.P[1]+1e-9;
  const eligible=fit.candidates.filter(v=>v.feasible).length,violation=chosen?Math.max(actualChosen.fn-chosen.bounds.fnUpper,actualChosen.fp-chosen.bounds.fpUpper,chosen.bounds.coverageLower-actualChosen.coverage,actualChosen.endFN-chosen.bounds.endFNUpper,actualChosen.endFP-chosen.bounds.endFPUpper,actualChosen.failed-chosen.bounds.failureUpper,actualChosen.total-chosen.bounds.totalUpper,actualChosen.loss-chosen.bounds.lossUpper):null;
  const row={policy:"Совместный M14–M15 (эпоха "+(epoch+1)+")",rep,epoch,scope,compatible:fit.compatible,covered,selected:fit.selected,eligible,priorLower:fit.P[0],priorUpper:fit.P[1],invalid,tv:Math.max(...tv),violation,...(chosen?{...chosen.bounds,...actualChosen}:{fn:null,fp:null,coverage:null,loss:null}),status:chosen?scope?"candidate_conditional":"candidate_outside_scope":"no_certified_candidate"};
  summary.push(row);trace.push(...fit.candidates.map(z=>({epoch,id:z.id,feasible:z.feasible,...z.bounds})));
  epochs.push({epoch,seed,source,target,pi0,pi,actual,invalid,tv,scope,input,fit,all,covered,violation});
 }
 return {appliedModel:c,shape:M.shape,states:M.states,epochs,summary,trace,warning:"Полный совместный наблюдаемый закон: скрытые режимы и связанные маски маргинализованы, а не идентифицированы. Предзаданные стационарные эпохи с независимыми калибровкой, аудитом prior и целевой валидацией. Перенос TV и prior задаётся извне; нет сертификата при нарушении предпосылок. Операторские пределы внешние, без очереди/дедлайна (см. E2.48). Нет гарантии по произвольной траектории внутри эпохи. Непустая область не доказывает адекватность. Все отказы в допуске сохраняются."};
}
