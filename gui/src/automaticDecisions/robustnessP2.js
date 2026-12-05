// P2: finite factorial stress and exact linear support over fixed-prior joint TV.
import {exactExt,calibration,lawsExt,spaceSize,seedFor,loss} from "./extendedModel.js";
import {metricsFor,criteria,tvBounds,fixedRadius} from "./robustnessResults.js";
import {pairedContrast} from "./sensitivityResults.js";
import {assertPlannedRecords,criterionEvidence,summarizeCriterionEvidence,cubeBoundary,validMetric,aggregateCertificateScope,ROBUST_METHODOLOGY_SCHEMA} from "./robustnessMethodology.js";
import {validateRobustMonitor,robustMonitorStudy,MONITOR_EPOCHS} from "./robustnessMonitorP2.js";
export const RP2_SCHEMA="robustness-p2-1";
export const RP2_FACTORS=["drift","cross","mnar","biasedMask","contamination"];
export const RP2_FAMILIES=["l1","box","wasserstein","kl","moments"];
export const RP2_DEFAULTS={rpFactorA:"drift",rpFactorB:"mnar",rpFactorC:"none",rpLevels:3,rpFamilyMode:"selected",rpTV:.1,rpAlpha:.05,rpMonitor:false,rpAuditN:20000};
export const RP2_METRICS=["loss","coverage","fn","fp","violation"];
const finite=Number.isFinite,sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null,seq=n=>Array.from({length:n},(_,i)=>i);
const limits={loss:"robustRiskMax",coverage:"robustCoverageMin",fn:"robustFNMax",fp:"robustFPMax",violation:"robustViolationMax"};
const ids=[3,4,6,7,8,9,10,11],fixedIds=ids.filter(i=>i!==10);
export const factors=c=>[c.rpFactorA,c.rpFactorB,...(c.rpFactorC==="none"?[]:[c.rpFactorC])];
export const families=c=>c.rpFamilyMode==="all"?RP2_FAMILIES:[c.family];
export const modes=c=>factors(c).includes("contamination")?["fixed","recalibrated"]:["fixed"];
export function validateRobustP2(c){
 const f=factors(c),work=c.rpLevels**f.length*c.reps*families(c).length*modes(c).length;
 if(f.length<2||new Set(f).size!==f.length||f.some(v=>!RP2_FACTORS.includes(v))||!Number.isInteger(c.rpLevels)||c.rpLevels<2||c.rpLevels>5||!["selected","all"].includes(c.rpFamilyMode)||!finite(c.rpTV)||c.rpTV<0||c.rpTV>1||!finite(c.rpAlpha)||c.rpAlpha<=0||c.rpAlpha>=1||work>450||spaceSize(c)>12000||work*spaceSize(c)>2000000)throw Error("P2: 2–3 различных фактора, 2–5 уровней, до 450 расчётов политик/режимов и 2 млн состояний в плане (12000 на точку)");
 validateRobustMonitor(c);return c;
}
export function robustP2Plan(c){
 validateRobustP2(c);const f=factors(c),L=c.rpLevels,units=[];
 for(let i=0;i<L**f.length;i++){let k=i;const values=f.map(()=>{const v=k%L;k=Math.floor(k/L);return v/(L-1);});for(const family of families(c))for(let rep=0;rep<c.reps;rep++)units.push({kind:"robustP2",case:i,values,compound:Object.fromEntries(f.map((v,j)=>[v,values[j]])),family,rep});}
 if(c.rpMonitor)for(let rep=0;rep<c.reps;rep++)units.push({kind:"robustP2Monitor",rep});
 return units;
}
// Compression by action preserves every linear objective and the fixed-prior
// joint TV support. Any class-action mass change lifts to an observation law
// by proportional removal and addition at one attainable representative.
export function linearTV(e,h,epsilon){
 if(!finite(epsilon)||epsilon<0||epsilon>1||e.classAction.length!==2||e.attainable.length!==3||!e.attainable.some(Boolean)||h.length!==2||h.some(row=>row.length!==3||row.some(v=>!finite(v)))||e.classAction.some(row=>row.length!==3||row.some(v=>!finite(v)||v<0)||row.some((v,i)=>!e.attainable[i]&&v>1e-12))||Math.abs(sum(e.classAction.flat())-1)>1e-8)throw Error("P2: invalid TV support input");
 const q=e.classAction.map(row=>row.slice()),segments=[];
 for(let x=0;x<2;x++){const target=[0,1,2].filter(a=>e.attainable[a]).sort((a,b)=>h[x][b]-h[x][a]||a-b)[0];for(let a=0;a<3;a++)if(e.attainable[a]&&a!==target&&h[x][target]>h[x][a])segments.push({x,from:a,to:target,gain:h[x][target]-h[x][a],capacity:q[x][a]});}
 segments.sort((a,b)=>b.gain-a.gain||a.x-b.x||a.from-b.from);
 let remaining=epsilon;const transfers=[];for(const s of segments){const v=Math.min(remaining,s.capacity);if(v<=0)continue;q[s.x][s.from]-=v;q[s.x][s.to]+=v;remaining-=v;transfers.push({...s,mass:v});}
 const value=sum(q.flatMap((row,x)=>row.map((v,a)=>v*h[x][a]))),used=sum(q.flatMap((row,x)=>row.map((v,a)=>Math.abs(v-e.classAction[x][a]))))/2;
 return {value,witness:q,usedTV:used,transfers};
}
const objectives=c=>({loss:[0,1].map(x=>[0,1,2].map(a=>loss(c,a,x))),coverage:[[-1,-1,0],[-1,-1,0]],fn:[[0,0,0],[1/c.prior,0,0]],fp:[[0,1/(1-c.prior),0],[0,0,0]]});
export function exactLinearBounds(c,e,epsilon){
 if(Math.abs(sum(e.classAction[1])-c.prior)>1e-8||Math.abs(sum(e.classAction[0])-(1-c.prior))>1e-8)throw Error("P2: class mass mismatch");
 const result={};for(const [k,h] of Object.entries(objectives(c))){const s=linearTV(e,h,epsilon);result[k]={...s,value:k==="coverage"?-s.value:s.value};}return result;
}
const scalar=b=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v.value]));
const linearOK=(c,b)=>Object.entries(b).every(([k,v])=>k==="coverage"?v.value>=c[limits[k]]:v.value<=c[limits[k]]);
const fullOK=(c,b)=>RP2_METRICS.every(k=>k==="coverage"?b[k]>=c[limits[k]]:b[k]<=c[limits[k]]);
export function radiusBracket(c,r,e){
 if(r.method===10)return {lower:null,upper:null,status:"oracle_excluded"};
 const nominal=criteria(c,r).status;if(nominal!=="admissible")return {lower:null,upper:null,status:nominal==="violated"?"nominal_infeasible":"unknown"};
 const ok=t=>fullOK(c,{...scalar(exactLinearBounds(c,e,t)),violation:tvBounds(c,r,t).violation}),lin=t=>linearOK(c,exactLinearBounds(c,e,t));
 function bisect(fn){if(fn(1))return [1,1];let a=0,b=1;for(let i=0;i<42;i++){const m=(a+b)/2;if(fn(m))a=m;else b=m;}return [a,b];}
 const [lo]=bisect(ok),[,hi]=bisect(lin),lower=Math.max(0,lo-1e-10),upper=Math.min(1,hi+1e-10),old=fixedRadius(c,r);
 return {lower,upper,gap:upper-lower,p0Lower:old.radiusLower,status:"numerical_bracket_fixed_policy_known_law",bounds:{...scalar(exactLinearBounds(c,e,lower)),violation:tvBounds(c,r,lower).violation},upperLimiting:Object.entries(exactLinearBounds(c,e,Math.min(1,upper+1e-7))).filter(([k,v])=>k==="coverage"?v.value<c[limits[k]]:v.value>c[limits[k]]).map(([k])=>k)};
}
export function evaluateRobustP2(c,unit){
 if(unit.kind==="robustP2Monitor")return robustMonitorStudy(c,unit,factors(c));
 const conf={...c,stress:"none",eta:0,family:unit.family,seed:seedFor(c.seed,unit.rep)},q=lawsExt(conf).nominal,counts=calibration(conf,q),nominal=unit.case===0,summary=[],matched=[],worst=[],fitCounts={};
 for(const policyMode of modes(c)){
  const r=exactExt(conf,policyMode==="fixed"?counts:null,false,true,{robustness:true,p2:true,compound:unit.compound});
  for(const v of r.comparison){
   const m=metricsFor(v,c),row={...m,method:v.method,policyMode,policyScope:v.method===10?"oracle_recomputed":policyMode,actualTV:r.robustness.actualTV,calibrationTVMax:r.robustness.calibrationTVMax,fitCalibrationTVMax:policyMode==="fixed"?0:r.robustness.calibrationTVMax,certificateScope:v.method===6?(nominal&&r.robustness.included?"conditional_pointwise":"not_claimed"):"not_claimed",status:criteria(c,m).status};
   summary.push(row);
   if(nominal&&policyMode==="fixed"&&v.method!==10){const e=r.p2Evidence.actions[v.method],bounds=exactLinearBounds(c,e,c.rpTV);worst.push({method:v.method,epsilon:c.rpTV,evidence:e,bounds,violationUpper:tvBounds(c,m,c.rpTV).violation,radius:radiusBracket(c,m,e)});}
  }
  for(const v of r.p2Evidence.matched)matched.push({...metricsFor(v,c),policyMode,target:r.p2Evidence.target,scope:r.p2Evidence.matchedScope});
  fitCounts[policyMode]=r.counts;
 }
 return {unit,seed:conf.seed,counts,fitCounts,summary,matched,worst,informationBudget:{classGroupSamples:c.m,groups:c.groups.length,sharedWithinMode:true,oracleExcluded:true},scope:"synthetic_exact_enumeration"};
}
// Fixed sample size, finite family declared before observation. The random
// variable is exact test risk of a policy fitted to an independent calibration.
export function simultaneous(c,rows,plannedCells){
 const K=plannedCells*RP2_METRICS.length,complete=rows.length===c.reps;
 return RP2_METRICS.map(metric=>{const values=rows.map(v=>v[metric]);const range=metric==="loss"?Math.max(c.b,c.f,c.d,c.c):1;
  if(!complete||!values.every(v=>validMetric(metric,v)&&v<=range+1e-12))return {metric,mean:null,low:null,high:null,n:rows.length,K,status:"incomplete"};
  const m=mean(values),h=range*Math.sqrt(Math.log(2*K/c.rpAlpha)/(2*c.reps)),low=Math.max(0,m-h),high=Math.min(range,m+h),limit=c[limits[metric]];
  return {metric,mean:m,low,high,n:rows.length,K,limit,status:metric==="coverage"?low>=limit?"admissible":high<limit?"violated":"unknown":high<=limit?"admissible":low>limit?"violated":"unknown"};
 });
}
export function summarizeRobustP2(c,records,plan=robustP2Plan(c)){
 assertPlannedRecords(records,plan);
 const monitor=records.filter(r=>r.unit.kind==="robustP2Monitor"),staticRecords=records.filter(r=>r.unit.kind==="robustP2");
 const by=new Map(staticRecords.map(r=>[JSON.stringify([r.unit.case,r.unit.family,r.unit.rep]),r])),cells=[],interactions=[],matched=[],worst=[],empiricalRadii=[],F=factors(c),L=c.rpLevels,nCells=L**F.length*families(c).length*modes(c).length*fixedIds.length;
 const get=(i,f,rep,method,mode)=>by.get(JSON.stringify([i,f,rep]))?.summary.find(v=>v.method===method&&v.policyMode===mode);
 for(const family of families(c))for(const policyMode of modes(c))for(const method of ids){
  const first=cells.length;
  for(let i=0;i<L**F.length;i++){
   const a=seq(c.reps).map(rep=>get(i,family,rep,method,policyMode)).filter(Boolean);if(!a.length)continue;
   const values=plan.find(u=>u.case===i).values,bounds=method===10?[]:simultaneous(c,a,nCells),status=a.some(v=>v.status==="violated")?"violated":a.length===c.reps&&a.every(v=>v.status==="admissible")?"admissible":"unknown",simultaneousStatus=!bounds.length?"oracle_excluded":bounds.some(v=>v.status==="violated")?"violated":bounds.every(v=>v.status==="admissible")?"admissible":"unknown";
   const evidence=bounds.map(b=>criterionEvidence(c,b.metric,b.mean,b.metric==="coverage"?b.low:b.high,b.metric==="coverage"?b.high:b.low,b.status!=="incomplete"));
   const criterionSummary=method===10?null:summarizeCriterionEvidence(evidence);
   cells.push({case:i,values,family,policyMode,method,policyScope:method===10?"oracle_recomputed":policyMode,reps:a.length,complete:a.length===c.reps,status,simultaneousStatus,bounds,criterionEvidence:evidence,criterionSummary,certificateScope:aggregateCertificateScope(a,c.reps,method===6),...Object.fromEntries([...RP2_METRICS,"actualTV","calibrationTVMax","fitCalibrationTVMax"].map(k=>[k,mean(a.map(v=>v[k]).filter(finite))]))});
  }
  // All nodes in the nested cube [0,h]^d, not just its diagonal.
  const part=cells.slice(first),empirical=method===10?null:cubeBoundary(part,L,F.length,"status"),statistical=method===10?null:cubeBoundary(part,L,F.length,"simultaneousStatus");
  empiricalRadii.push({family,policyMode,method,cubePrefix:empirical?.prefix??null,simultaneousCubePrefix:statistical?.prefix??null,empirical,statistical,status:method===10?"oracle_excluded":"discrete_grid",complete:part.length===L**F.length&&part.every(v=>v.complete)});
  // Full corner contrasts for every subset of >=2 factors, other factors zero.
  for(let mask=1;mask<(1<<F.length);mask++){
   const axes=seq(F.length).filter(j=>mask&(1<<j));if(axes.length<2)continue;
   for(const metric of RP2_METRICS){const samples=seq(c.reps).map(rep=>{let v=0;for(let k=0;k<(1<<axes.length);k++){let i=0,n=0;axes.forEach((j,b)=>{if(k&(1<<b)){i+=(L-1)*L**j;n++;}});const z=get(i,family,rep,method,policyMode)?.[metric];if(!finite(z))return null;v+=(-1)**(axes.length-n)*z;}return v;});const s=pairedContrast(samples,c.rpAlpha);if(s.n)interactions.push({family,policyMode,method,metric,factors:axes.map(j=>F[j]),order:axes.length,...s,complete:s.n===c.reps,scope:"paired_corner_contrast_pointwise_not_simultaneous"});}
  }
 }
 for(const r of staticRecords){for(const v of r.matched)matched.push({case:r.unit.case,family:r.unit.family,rep:r.unit.rep,...v});for(const v of r.worst)worst.push({family:r.unit.family,rep:r.unit.rep,...v});}
 const radiusSummary=[];for(const family of families(c))for(const method of fixedIds){const a=worst.filter(v=>v.family===family&&v.method===method),valid=a.length===c.reps&&a.every(v=>finite(v.radius.lower)&&finite(v.radius.upper));radiusSummary.push({family,method,reps:a.length,lower:valid?Math.min(...a.map(v=>v.radius.lower)):null,upper:valid?Math.min(...a.map(v=>v.radius.upper)):null,gap:valid?Math.max(0,Math.min(...a.map(v=>v.radius.upper))-Math.min(...a.map(v=>v.radius.lower))):null,scope:"fixed_policy_known_law_min_observed_calibrations",status:valid?"bracket_min_observed_calibrations":a.some(v=>v.radius.status==="nominal_infeasible")?"nominal_infeasible":"incomplete"});}
 return {rows:cells,aux:interactions,rp2:{schema:RP2_SCHEMA,methodologySchema:ROBUST_METHODOLOGY_SCHEMA,factors:F,complete:records.length===plan.length,plannedUnits:plan.length,completedUnits:records.length,plannedCells:nCells,simultaneousFamily:nCells*RP2_METRICS.length,alpha:c.rpAlpha,cells,interactions,matched,worst,radiusSummary,empiricalRadii,monitor:{enabled:c.rpMonitor,planned:c.rpMonitor?c.reps:0,completed:monitor.length,epochs:MONITOR_EPOCHS,records:monitor},scope:"mean_over_iid_calibrations_fixed_plan_not_per_policy_certificate",budget:"shared class-group counts within mode; not equal CPU; matched coverage uses known test mass"}};
}
