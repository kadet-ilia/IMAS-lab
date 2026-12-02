// E2.37 pilot: fixed finite deterministic policies, independent class-stratified
// validation, and an external technical predicate based only on the observation.
import {validateExt,lawsExt,calibration,tables,point,select,transform,marginal,spaceSize,seedFor,loss} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
import {betaQuantileBracket} from "./statistics.js";
export const SAFE_DEFAULTS={safeFN:.01,safeFP:.05,safeCoverage:.85,safeLevels:7,safeValidationN:5000,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true};
const sum=a=>a.reduce((s,v)=>s+v,0),clip=v=>Math.max(0,Math.min(1,v)),real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h,int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h;
export function validateSafe(raw){
 const c=validateExt({...SAFE_DEFAULTS,...raw,stress:"none",eta:0,family:"l1"});
 if(!real(c.safeFN,0,1)||!real(c.safeFP,0,1)||!real(c.safeCoverage,0,1)||!int(c.safeLevels,2,11)||!int(c.safeValidationN,100,100000)||!real(c.safeRiskCap,0,1000)||!int(c.safeMinDelivered,0,sum(c.groups))||typeof c.safeAction0!=="boolean"||typeof c.safeAction1!=="boolean"||spaceSize(c)>100000)throw Error("Некорректные требования безопасного допуска или размер пространства >100 000");
 return c;
}
export function oneSidedBinomial(k,n,alpha){
 if(!int(n,1,100000)||!int(k,0,n)||!real(alpha,1e-14,.5)||alpha===0)throw Error("Некорректная биномиальная граница");
 const lower=k===0?0:k===n?alpha**(1/n):betaQuantileBracket(k,n-k+1,alpha)[0];
 const upper=k===n?1:k===0?-Math.expm1(Math.log(alpha)/n):betaQuantileBracket(k+1,n-k,1-alpha)[1];
 return [clip(lower-1e-9),clip(upper+1e-9)];
}
export function technicalAllowed(c,a,delivered){return a===2||(a===0?c.safeAction0:c.safeAction1&&delivered>=c.safeMinDelivered);}
export function candidateAction(c,state,spec){
 if(spec.escalate)return 2;
 const a=state.safe;
 if(a===2||!technicalAllowed(c,a,state.delivered))return 2;
 return a===0&&state.hi<=spec.t0||a===1&&state.lo>=spec.t1?a:2;
}
export function finiteSpecs(c){
 const th=c.f/(c.b+c.f-c.d),L=c.safeLevels,grid=[];
 for(let i=0;i<L;i++)for(let j=0;j<L;j++)grid.push({id:i*L+j,t0:th*i/(L-1),t1:th+(1-th)*j/(L-1)});
 return [...grid,{id:L*L,escalate:true,t0:null,t1:null}];
}
function metrics(c,H){
 const a=H.map(r=>sum(r));if(H.some(r=>r.some(v=>!Number.isFinite(v)||v<0))||a.some(n=>Math.abs(n-1)>1e-8))throw Error("Нарушена нормировка условных результатов");
 const fn=H[1][0],fp=H[0][1],coverage=clip((1-c.prior)*(H[0][0]+H[0][1])+c.prior*(H[1][0]+H[1][1])),classLoss=H.map((r,x)=>sum(r.map((v,a)=>v*loss(c,a,x))));
 return {fn,fp,coverage,loss:(1-c.prior)*classLoss[0]+c.prior*classLoss[1],classLoss,escalation0:H[0][2],escalation1:H[1][2],endToEndFNWorst:clip(fn+H[1][2]),endToEndFPWorst:clip(fp+H[0][2])};
}
// The ambiguity set is the intersection of product-L1 constraints and validation
// inequalities for all fixed candidates. Min/max combination is simultaneous on
// the joint calibration event. Pointwise M6 uses only the product-L1 envelope.
export function candidateBounds(c,nominal,H,tv,alpha,structural=false){
 const N=c.safeValidationN,Lmax=Math.max(c.b,c.f,c.d,c.c);
 if(structural)return {fnUpper:0,fpUpper:0,coverageLower:0,lossUpper:c.c,validationFN:0,validationFP:0,validationCoverage:0,validationLoss:c.c,productFN:0,productFP:0,productCoverage:0,productLoss:c.c};
 const fn=oneSidedBinomial(H[1][0],N,alpha)[1],fp=oneSidedBinomial(H[0][1],N,alpha)[1];
 const q=[0,1].map(x=>oneSidedBinomial(H[x][0]+H[x][1],N,alpha)[0]);
 const h=Math.sqrt(Math.log(1/alpha)/(2*N));
 const vl=H.map((r,x)=>Math.min(Lmax,sum(r.map((v,a)=>v*loss(c,a,x)))/N+Lmax*h));
 const n=metrics(c,nominal),pc=[0,1].map(x=>clip(1-nominal[x][2]-tv[x])),pl=[0,1].map(x=>Math.min(Lmax,n.classLoss[x]+Lmax*tv[x]));
 const validationCoverage=(1-c.prior)*q[0]+c.prior*q[1],validationLoss=(1-c.prior)*vl[0]+c.prior*vl[1];
 const productFN=clip(n.fn+tv[1]),productFP=clip(n.fp+tv[0]),productCoverage=(1-c.prior)*pc[0]+c.prior*pc[1],productLoss=(1-c.prior)*pl[0]+c.prior*pl[1];
 return {fnUpper:Math.min(fn,productFN),fpUpper:Math.min(fp,productFP),coverageLower:(1-c.prior)*Math.max(q[0],pc[0])+c.prior*Math.max(q[1],pc[1]),lossUpper:(1-c.prior)*Math.min(vl[0],pl[0])+c.prior*Math.min(vl[1],pl[1]),validationFN:fn,validationFP:fp,validationCoverage,validationLoss,productFN,productFP,productCoverage,productLoss};
}
const feasible=(c,b,coverage)=>b.fnUpper<=c.safeFN&&b.fpUpper<=c.safeFP&&(!coverage||b.coverageLower>=c.safeCoverage);
export function safeDecisionStudy(raw,rep=0){
 const c=validateSafe(raw),calSeed=seedFor(c.seed,360000+3*rep),validationSeed=seedFor(c.seed,360001+3*rep),q=lawsExt(c).nominal;
 const cc={...c,alpha:c.alpha/2},counts=calibration(cc,q,calSeed),B=tables(cc,counts),T=transform(c,B.G),nominal=marginal(T,B.hat),truth=marginal(T,q),shape=B.G.map(g=>g.pairs.length),size=spaceSize(c),specs=finiteSpecs(c);
 const tv=B.radii.map(row=>1-row.reduce((v,r)=>v*(1-r/2),1)),perBoundAlpha=c.alpha/(2*6*specs.length),states=[],P=[[],[]],Q=[[],[]];
 const cap=Math.min(c.c,c.safeRiskCap),decisionConfig={...c,c:cap};
 for(let i=0;i<size;i++){
  const ix=new Array(shape.length);let z=i;
  for(let g=shape.length-1;g>=0;g--){ix[g]=z%shape[g];z=Math.floor(z/shape[g]);}
  const [lo,hi]=point(c,B,ix),delivered=sum(ix.map((v,g)=>B.G[g].pairs[v][0]));
  const safe=select(decisionConfig,lo,hi),m6=select(c,lo,hi),m7=select(c,lo,hi,7);
  states.push({lo,hi,delivered,safe,m6,m7});
  for(let x=0;x<2;x++){P[x].push(ix.reduce((v,k,g)=>v*truth[x][g][k],1));Q[x].push(ix.reduce((v,k,g)=>v*nominal[x][g][k],1));}
 }
 for(const v of [...P,...Q])if(v.some(p=>!Number.isFinite(p)||p<0)||Math.abs(sum(v)-1)>1e-8)throw Error("Нарушена нормировка");
 const rng=random(validationSeed),V=P.map(p=>multinomial(c.safeValidationN,p,rng));
 function evaluate(action){
  const A=[[0,0,0],[0,0,0]],H=[[0,0,0],[0,0,0]],N=[[0,0,0],[0,0,0]];
  let violation=0,technicalViolation=0;
  for(let i=0;i<size;i++){
   const a=action(states[i]);for(let x=0;x<2;x++){A[x][a]+=P[x][i];N[x][a]+=Q[x][i];H[x][a]+=V[x][i];}
   const z0=(1-c.prior)*P[0][i],z1=c.prior*P[1][i],z=z0+z1;
   if(a!==2&&z>0&&(z0*loss(c,a,0)+z1*loss(c,a,1))/z>cap+1e-10)violation+=z;
   if(!technicalAllowed(c,a,states[i].delivered))technicalViolation+=z;
  }
  return {nominal:N,validation:H,actual:metrics(c,A),violation,technicalViolation};
 }
 const candidates=specs.map(spec=>{
  const e=evaluate(s=>candidateAction(c,s,spec)),bounds=candidateBounds(c,e.nominal,e.validation,tv,perBoundAlpha,!!spec.escalate);
  return {...spec,...bounds,validationCounts:e.validation,nominalCounts:e.nominal,feasible:feasible(c,bounds,true),errorFeasible:feasible(c,bounds,false)};
 });
 const order=(a,b)=>a.lossUpper-b.lossUpper||b.coverageLower-a.coverageLower||a.id-b.id;
 const selected=candidates.filter(v=>v.feasible).sort(order)[0]||null,errorOnly=candidates.filter(v=>v.errorFeasible).sort(order)[0]||null;
 const policyRow=(name,e,extra={})=>({policy:name,rep,...e.actual,violation:e.violation,technicalViolation:e.technicalViolation,...extra});
 const baseline6=evaluate(s=>s.m6),baseline7=evaluate(s=>s.m7),technical=evaluate(s=>candidateAction(c,s,{t0:1,t1:0}));
 const summary=[policyRow("M6",baseline6),policyRow("M7",baseline7),policyRow("M12 — технический допуск",technical)];
 for(const [name,v] of [["M13 — условные ошибки",errorOnly],["M14 — совместные ограничения",selected]]){
  if(v){const e=evaluate(s=>candidateAction(c,s,v));if(e.technicalViolation>1e-12)throw Error("Нарушен технический допуск");summary.push(policyRow(name,e,{status:"certified_candidate",candidate:v.id,fnUpper:v.fnUpper,fpUpper:v.fpUpper,coverageLower:v.coverageLower,lossUpper:v.lossUpper}));}
  else summary.push({policy:name,rep,status:"no_certified_candidate",candidate:null,fn:null,fp:null,coverage:null,loss:null});
 }
 return {appliedModel:{family:"l1",stress:"none",eta:0,groups:c.groups,u:c.u,rho:c.rho,rhoScale:c.rhoScale,prior:c.prior,drop:c.drop,m:c.m,alpha:c.alpha,b:c.b,f:c.f,d:c.d,c:c.c,seed:c.seed,validationPerClass:c.safeValidationN},summary,candidates,trace:candidates.map(({validationCounts,nominalCounts,...v})=>v),selected:selected?.id??null,errorOnly:errorOnly?.id??null,counts,calSeed,validationSeed,perBoundAlpha,calibrationAlpha:cc.alpha,validationAlpha:c.alpha/2,tv,requirements:{fn:c.safeFN,fp:c.safeFP,coverage:c.safeCoverage,riskCap:cap,minDelivered:c.safeMinDelivered,allow:[c.safeAction0,c.safeAction1]},validationHist:V.map(v=>v.map((n,i)=>[i,n]).filter(a=>a[1]>0)),scope:"finite_family_intersection",warning:"Синтетическая стационарная модель независимых групп, MCAR, известный prior. Одновременная гарантия 1−α по калибровке полных счётчиков и независимой стратифицированной валидации. Ограничения относятся к автоматическим ошибкам внутри класса, не к конечному результату оператора; худшая граница с учётом эскалации выводится отдельно. M14 оптимизирует верхнюю границу среди конечного семейства, не глобальный минимум. Отсутствие кандидата означает отсутствие подтверждения в этом семействе, не доказательство недостижимости задачи."};
}
