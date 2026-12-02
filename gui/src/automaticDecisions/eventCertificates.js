// E2.42: event-specific rectangular relaxation, independent validation,
// unequal predeclared alpha allocation, empirical Bernstein, source M14.
import {validateSources,robustSourceStudy,SOURCE_DEFAULTS} from "./robustSources.js";
import {validateSafe,SAFE_DEFAULTS,finiteSpecs,candidateAction,technicalAllowed,oneSidedBinomial} from "./safeDecision.js";
import {spaceSize,groupGeometry,lawsExt,transform,marginal,seedFor,select,loss,point} from "./extendedModel.js";
import {simplexMax} from "./probabilityBounds.js";
import {jointState} from "./jointCalibration.js";
import {random,multinomial} from "./kernel.js";
export const EVENT_DEFAULTS={eventFNWeight:.35};
const sum=a=>a.reduce((s,v)=>s+v,0),prod=a=>a.reduce((s,v)=>s*v,1),clip=v=>Math.max(0,Math.min(1,v));
export function validateEvent(raw){
 const c=validateSources(validateSafe({...SOURCE_DEFAULTS,...SAFE_DEFAULTS,...EVENT_DEFAULTS,...raw}));
 if(!Number.isFinite(c.eventFNWeight)||c.eventFNWeight<.05||c.eventFNWeight>.8||spaceSize(c)*(c.safeLevels**2+1)>2000000)throw Error("Событийные сертификаты: вес FN 0,05–0,8; до 2 млн пар наблюдение/политика");
 return c;
}
export function eventWeights(w){return [w,...Array(5).fill((1-w)/5)];}
export function empiricalUpper(H,values,a){
 const n=sum(H),L=Math.max(...values)-Math.min(...values),mean=sum(H.map((v,i)=>v*values[i]))/n;
 if(n<2||!(a>0&&a<1))throw Error("Некорректная граница Бернштейна");
 const variance=sum(H.map((v,i)=>v*(values[i]-mean)**2))/(n-1),t=Math.log(2/a);
 return {mean,variance,upper:Math.min(Math.max(...values),mean+Math.sqrt(2*variance*t/n)+7*L*t/(3*(n-1))+1e-12)};
}
export function observedBoxes(T,boxes){
 return boxes.map(row=>row.map((box,g)=>{
  const l=box.map(v=>v[0]),u=box.map(v=>v[1]);
  return T[g].map(h=>[clip(-simplexMax(h.map(v=>-v),l,u)-1e-12),clip(simplexMax(h,l,u)+1e-12)]);
 }));
}
// Backward elimination relaxes common marginal into prefix-dependent choices.
// Valid upper expectation for every product law in the box simplex.
export function rectangularUpper(values,boxes){
 if(values.length!==prod(boxes.map(v=>v.length)))throw Error("Размер функционала");
 let a=Array.from(values);
 for(let g=boxes.length-1;g>=0;g--){
  const b=boxes[g],l=b.map(v=>v[0]),u=b.map(v=>v[1]),n=b.length,out=[];
  for(let i=0;i<a.length;i+=n){const h=a.slice(i,i+n);out.push(Math.min(Math.max(...h),simplexMax(h,l,u)+1e-12*Math.max(1,...h.map(Math.abs))));}
  a=out;
 }
 return a[0];
}
function mix(c,v){return (1-c.prior)*v[0]+c.prior*v[1];}
function upperEvent(A,box,event){return clip(rectangularUpper(A.map(a=>+event(a)),box));}
export function modelBounds(c,A,boxes){
 const fn=upperEvent(A,boxes[1],a=>a===0),fp=upperEvent(A,boxes[0],a=>a===1);
 const cov=boxes.map(b=>clip(1-upperEvent(A,b,a=>a===2)));
 const risk=boxes.map((b,x)=>rectangularUpper(A.map(a=>loss(c,a,x)),b));
 return {fn,fp,cov,risk};
}
// Six scalar bounds, with metric-specific allocated levels. Baseline uses
// Hoeffding, refined uses empirical Bernstein. Structural zero is exact.
export function validationBounds(c,H,levels,bernstein=false){
 const N=c.safeValidationN;
 const fn=oneSidedBinomial(H[1][0],N,levels[0])[1],fp=oneSidedBinomial(H[0][1],N,levels[1])[1];
 const cov=H.map((r,x)=>oneSidedBinomial(r[0]+r[1],N,levels[2+x])[0]);
 const risk=H.map((r,x)=>{
  const v=[0,1,2].map(a=>loss(c,a,x)),m=sum(r.map((n,a)=>n*v[a]))/N;
  return bernstein?empiricalUpper(r,v,levels[4+x]).upper:Math.min(Math.max(...v),m+(Math.max(...v)-Math.min(...v))*Math.sqrt(Math.log(1/levels[4+x])/(2*N))+1e-12);
 });
 return {fn,fp,cov,risk};
}
export function combineBounds(c,...B){
 return {fnUpper:Math.min(...B.map(b=>b.fn)),fpUpper:Math.min(...B.map(b=>b.fp)),coverageLower:mix(c,[0,1].map(x=>Math.max(...B.map(b=>b.cov[x])))),lossUpper:mix(c,[0,1].map(x=>Math.min(...B.map(b=>b.risk[x]))))};
}
function actualMetrics(c,P,A,states){
 const H=[[0,0,0],[0,0,0]];let violation=0,technicalViolation=0;
 for(let i=0;i<A.length;i++){
  const a=A[i];for(let x=0;x<2;x++)H[x][a]+=P[x][i];
  const w=(1-c.prior)*P[0][i]+c.prior*P[1][i],r=(1-c.prior)*P[0][i]*loss(c,a,0)+c.prior*P[1][i]*loss(c,a,1);
  if(a!==2&&w>0&&r/w>Math.min(c.c,c.safeRiskCap)+1e-10)violation+=w;
  if(!technicalAllowed(c,a,states[i].delivered))technicalViolation+=w;
 }
 return {fn:clip(H[1][0]),fp:clip(H[0][1]),coverage:clip(mix(c,H.map(r=>r[0]+r[1]))),loss:mix(c,H.map((r,x)=>sum(r.map((v,a)=>v*loss(c,a,x))))),violation,technicalViolation,endToEndFNWorst:clip(H[1][0]+H[1][2]),endToEndFPWorst:clip(H[0][1]+H[0][2])};
}
const feasible=(c,b)=>b.fnUpper<=c.safeFN&&b.fpUpper<=c.safeFP&&b.coverageLower>=c.safeCoverage;
export function eventCertificateStudy(raw,rep=0){
 const c=validateEvent(raw),source=robustSourceStudy({...c,alpha:c.alpha/2},rep),G=c.groups.map(groupGeometry),T=transform(c,G),shape=G.map(g=>g.pairs.length),size=spaceSize(c),boxes=observedBoxes(T,source.fit.intersection),P0=marginal(T,lawsExt(c).nominal),P=[[],[]],states=[];
 const low=boxes.map(row=>row.map(a=>a.map(v=>v[0]))),high=boxes.map(row=>row.map(a=>a.map(v=>v[1]))),cap={...c,c:Math.min(c.c,c.safeRiskCap)};
 for(let i=0;i<size;i++){
  const ix=jointState(shape,i),[lo,hi]=point(c,{low,high},ix);
  states.push({lo,hi,safe:source.compatible?select(cap,lo,hi):2,delivered:sum(ix.map((v,g)=>G[g].pairs[v][0]))});
  for(let x=0;x<2;x++)P[x].push(prod(ix.map((v,g)=>P0[x][g][v])));
 }
 if(P.some(a=>a.some(v=>!Number.isFinite(v)||v<0)||Math.abs(sum(a)-1)>1e-8))throw Error("Нарушена нормировка");
 const seed=seedFor(c.seed,420002+rep),rng=random(seed),V=P.map(p=>multinomial(c.safeValidationN,p,rng)),specs=finiteSpecs(c),K=specs.length;
 const equal=Array(6).fill(c.alpha/(4*6*K)),weighted=eventWeights(c.eventFNWeight).map(v=>c.alpha*v/(4*K));
 const candidates=specs.map(spec=>{
  const A=states.map(s=>candidateAction(c,s,spec)),H=[[0,0,0],[0,0,0]];
  A.forEach((a,i)=>{for(let x=0;x<2;x++)H[x][a]+=V[x][i];});
  let b0,b1,b2,model,base,extra;
  const structural=A.every(a=>a===2);
  if(structural){model=base=extra={fn:0,fp:0,cov:[0,0],risk:[c.c,c.c]};b0=b1=b2=combineBounds(c,model);}
  else{
   base=validationBounds(c,H,equal);extra=validationBounds(c,H,weighted,true);model=modelBounds(c,A,boxes);
   b0=combineBounds(c,base);b1=combineBounds(c,base,model);b2=combineBounds(c,base,model,extra);
  }
  return {...spec,structural,H,model,base,extra,bounds:[b0,b1,b2],feasible:[b0,b1,b2].map(b=>source.compatible&&feasible(c,b)),actual:actualMetrics(c,P,A,states)};
 });
 const summary=[{policy:"M12-S: технический допуск",rep,...actualMetrics(c,P,states.map(s=>candidateAction(c,s,{t0:1,t1:0})),states)}];
 const choices=[],feasibleCounts=[];
 for(let j=0;j<3;j++){
  const eligible=candidates.filter(v=>v.feasible[j]).sort((a,b)=>a.bounds[j].lossUpper-b.bounds[j].lossUpper||b.bounds[j].coverageLower-a.bounds[j].coverageLower||a.id-b.id),best=eligible[0];
  const policy=["M14-V: валидация","M14-E: событийные границы","M14-W: взвешенный бюджет и Бернштейн"][j];
  choices.push(best?.id??null);feasibleCounts.push(eligible.length);
  summary.push(best?{policy,rep,status:source.scope?"certified_candidate_conditional":"candidate_unvalidated_stress",candidate:best.id,...best.bounds[j],...best.actual}:{policy,rep,status:"no_certified_candidate",candidate:null,fn:null,fp:null,coverage:null,loss:null});
 }
 if(feasibleCounts[0]>feasibleCounts[1]||feasibleCounts[1]>feasibleCounts[2])throw Error("Нарушена вложенность допустимых семейств");
 const mismatches=candidates.flatMap(v=>v.bounds.map((b,j)=>({id:v.id,method:j,violation:Math.max(v.actual.fn-b.fnUpper,v.actual.fp-b.fpUpper,b.coverageLower-v.actual.coverage,v.actual.loss-b.lossUpper)}))).filter(v=>v.violation>1e-8);
 return {summary,candidates,trace:candidates.map(v=>({rep,id:v.id,t0:v.t0,t1:v.t1,fnUpper:v.bounds[2].fnUpper,fpUpper:v.bounds[2].fpUpper,coverageLower:v.bounds[2].coverageLower,lossUpper:v.bounds[2].lossUpper,feasible:v.feasible[2]})),choices,feasibleCounts,mismatches,boxes,scope:source.scope,compatible:source.compatible,calibrationIncluded:source.included[2],counts:source.counts,declared:source.declared,calibrationSeed:source.seed,validationSeed:seed,validationHist:V.map(v=>v.map((n,i)=>[i,n]).filter(a=>a[1]>0)),equal,weighted,calibrationAlpha:c.alpha/2,validationAlpha:c.alpha/2,probes:candidates.filter((v,i)=>i===Math.floor(K/2)||i===K-2).map(v=>({id:v.id,actions:states.map(s=>candidateAction(c,s,v)),model:v.model})),appliedModel:c,warning:"E2.41 + M14: известный prior, независимые группы, MCAR, внешние пределы загрязнения; отдельная чистая стратифицированная валидация. Бюджет alpha/2 для калибровки и alpha/4 для каждого из двух семейств валидационных границ. Вес FN задан до валидации. Событийная рекурсия — внешняя релаксация, а не точный глобальный максимум. Отсутствие кандидата не доказывает недостижимость; сквозной результат эскалации неизвестен."};
}
