// E2.5 P0: finite synthetic laws, fixed-policy TV certificates and paired grid diagnostics.
import {METHOD_CATALOG} from "./methodCatalog.js";
import {conditionalRatio as ratio,binaryConditionalMetrics,correctAutomation} from "./metricCatalog.js";
import {sensitivityStats,pairedContrast} from "./sensitivityResults.js";
export const ROBUSTNESS_SCHEMA="robustness-p0-1";
import {ROBUST_DEFAULTS,criterionStatus,assertPlannedRecords,aggregateCertificateScope,ROBUST_METHODOLOGY_SCHEMA} from "./robustnessMethodology.js";
export {ROBUST_DEFAULTS};
const finite=Number.isFinite, sum=a=>a.reduce((s,v)=>s+v,0);
export const tv=(a,b)=>sum(a.map((v,i)=>Math.abs(v-b[i])))/2;
export const marginThresholds=L=>[1e-6,1e-4,.001,.005,.01,.025,.05,.1,.2,.4,.8,1].map(v=>v*L);
export function initRobust(L){return {posteriorMass:0,width:0,unsafePreference:0,minPrefMargin:null,minRiskMargin:null,riskMarginSum:0,prefMarginSum:0,slackMass:marginThresholds(L).map(()=>0)};}
export function accumulateRobust(r,c,a,lo,hi,z0,z1,thresholds){
 const z=z0+z1;if(!z)return;
 const p=z1/z,theta=c.f/(c.b+c.f-c.d);
 if(p>=lo-1e-12&&p<=hi+1e-12)r.posteriorMass+=z;
 r.width+=z*(hi-lo);
 if(a===2)return;
 const actual=a===0?c.b*p:c.f+(c.d-c.f)*p;
 if(actual>Math.min(c.b*p,c.f+(c.d-c.f)*p)+1e-10)r.unsafePreference+=z;
 const pref=a===0?theta-hi:lo-theta,risk=a===0?c.c-c.b*hi:c.c-c.f-(c.d-c.f)*lo;
 r.minPrefMargin=r.minPrefMargin===null?pref:Math.min(r.minPrefMargin,pref);
 r.minRiskMargin=r.minRiskMargin===null?risk:Math.min(r.minRiskMargin,risk);
 r.riskMarginSum+=z*risk;r.prefMarginSum+=z*pref;
 thresholds.forEach((t,i)=>{if(c.c-actual<t+1e-12)r.slackMass[i]+=z;});
}
export function lawDistance(family,p,q){
 const n=p.length-1;
 if(family==="l1")return 2*tv(p,q);
 if(family==="box")return Math.max(...p.map((v,i)=>Math.abs(v-q[i])));
 if(family==="kl")return p.some((v,i)=>v>0&&q[i]===0)?Infinity:sum(p.map((v,i)=>v>0?v*Math.log(v/q[i]):0));
 if(family==="wasserstein"){let d=0,s=0;for(let i=0;i<n;i++){s+=p[i]-q[i];d+=Math.abs(s)/n;}return d;}
 if(family==="moments")return Math.max(...[1,2].map(k=>Math.abs(sum(p.map((v,i)=>(v-q[i])*(i/n)**k)))));
 throw Error("Unknown uncertainty family");
}
export function validateRobustCriteria(c){
 for(const [k,v] of Object.entries(ROBUST_DEFAULTS)){const x=c[k]??v;if(!finite(x)||x<0||x>(k==="robustRiskMax"?1000:1))throw Error("Некорректный критерий робастности: "+k);}
}
export function metricsFor(r,c){
 const m=METHOD_CATALOG.find(x=>x.id===r.method);
 const {fn,fp,autoError}=binaryConditionalMetrics(r,c.prior);
 return {...r,ordinal:m?.ordinal??null,methodScope:m?.scope??null,fn,fp,violationGivenAuto:ratio(r.violation,r.coverage),correctAuto:correctAutomation(r,"rawResidual"),autoError,meanRiskMargin:ratio(r.riskMarginSum,r.coverage),meanPrefMargin:ratio(r.prefMarginSum,r.coverage)};
}
export function criteria(c,r){
 return criterionStatus(c,r);
}
// P0 is a known synthetic joint law, class prior fixed. For any event E of
// auto decisions violating conditional risk under P, E_P[(c-L)1_E]<=0.
// E_P0[(c-L)1_E] may include negative slack: use E intersect {slack>=tau}
// (still a violating event under P). Oscillation of (c-L)1_E <= Lmax.
// Thus P(E)<=P0(auto,slack<tau)+(1+Lmax/tau)*TV. Handles zero support.
export function tvBounds(c,r,e){
 const L=Math.max(c.b,c.f,c.d,c.c),ts=marginThresholds(L);
 const v=e===0?r.violation:Math.min(1,r.coverage+e,...ts.map((t,i)=>(r.slackMass?.[i]??1)+(1+L/t)*e));
 return {loss:finite(r.loss)?Math.min(L,r.loss+L*e):null,coverage:finite(r.coverage)?Math.max(0,r.coverage-e):null,fn:finite(r.fn)&&c.prior>0?Math.min(1,r.fn+e/c.prior):null,fp:finite(r.fp)&&c.prior<1?Math.min(1,r.fp+e/(1-c.prior)):null,violation:finite(r.violation)&&finite(r.coverage)?v:null};
}
export function fixedRadius(c,r){
 if(r.method===10)return {radiusLower:null,status:"oracle_excluded"};
 const base=criteria(c,r);if(base.status!=="admissible")return {radiusLower:null,status:base.status==="violated"?"nominal_infeasible":"unknown",limiting:base.failed};
 if(!Array.isArray(r.slackMass)||r.slackMass.length!==marginThresholds(Math.max(c.b,c.f,c.d,c.c)).length||!r.slackMass.every(v=>finite(v)&&v>=0&&v<=1+1e-12))return {radiusLower:null,status:"unknown"};
 let lo=0,hi=1;
 if(criteria(c,tvBounds(c,r,1)).status==="admissible")lo=1;
 else for(let i=0;i<50;i++){const m=(lo+hi)/2;if(criteria(c,tvBounds(c,r,m)).status==="admissible")lo=m;else hi=m;}
 // Conservative numerical lower bound, no claim of an exact extremum.
 lo=Math.max(0,lo-1e-10);
 return {radiusLower:lo,status:"synthetic_fixed_policy_tv_lower",limiting:lo>=1-1e-9?[]:criteria(c,tvBounds(c,r,Math.min(1,hi+1e-8))).failed,bounds:tvBounds(c,r,lo)};
}
export function decorateRobust(model,unit,c,policyMode){
 const diag=model.robustness;
 const comparison=model.comparison.map(v=>{
  const r=metricsFor(v,c),cleanFixed=unit.stress==="contamination"&&policyMode==="fixed",scope=v.method===6?(cleanFixed&&diag.included?"conditional_pointwise":diag.certificateScope):"not_claimed";
  return {...r,policyMode,policyScope:v.method===10?"oracle_recomputed":policyMode,fitCalibrationTVMax:cleanFixed?0:diag.calibrationTVMax,certificateScope:scope,actualTVSpace:"joint_class_observed_counts",nominalLower:v.method===6?model.lower:null,lower:v.method===6&&diag.included?model.lower:null,nominalTight:v.method===6?model.tight:null,nominalUpperRisk:v.method===6?model.upperRisk:null,tight:v.method===6&&diag.included?model.tight:null,upperRisk:v.method===6&&diag.included?model.upperRisk:null,actualTV:diag.actualTV,calibrationTVMax:diag.calibrationTVMax,status:criteria(c,r).status};
 });
 return comparison;
}
export const ROBUST_METRICS=["coverage","loss","miss","false","fn","fp","correctAuto","autoError","violation","violationGivenAuto","unsafePreference","posteriorMass","width","minPrefMargin","minRiskMargin","meanPrefMargin","meanRiskMargin","actualTV","calibrationTVMax","fitCalibrationTVMax","actualTVMax","lower","tight","upperRisk","nominalLower","nominalTight","nominalUpperRisk"];
const key=(s,x)=>JSON.stringify([s,x]);
const group=(arr,fn)=>{const m=new Map();for(const r of arr){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
function aggregates(a,c,expected){
 const r={reps:a.length,plannedReps:expected,complete:a.length===expected};
 for(const k of ROBUST_METRICS){const s=sensitivityStats(a.map(v=>v[k]),c.alpha);const completeBound=!["lower","tight","upperRisk"].includes(k)||(s.n===expected&&a.length===expected);Object.assign(r,{[k]:completeBound?s.mean:null,[k+"SD"]:completeBound?s.sd:null,[k+"Low"]:completeBound?s.lo:null,[k+"High"]:completeBound?s.hi:null,[k+"N"]:s.n});}
 return r;
}
export function robustnessSummary(c,records,planned){
 assertPlannedRecords(records,planned);
 const by=group(records,r=>key(r.unit.stress,r.unit.x)),comparison=[],contrasts=[],radii=[],rows=[];
 const stresses=[...new Set(planned.map(u=>u.stress))],ids=METHOD_CATALOG.filter(m=>m.scope!=="extended").map(m=>m.id);
 const get=(r,id,mode)=>r?.robustComparison?.find(v=>v.method===id&&v.policyMode===mode);
 for(const stress of stresses){
  const xs=[...new Set(planned.filter(u=>u.stress===stress).map(u=>u.x))].sort((a,b)=>a-b),baseline=by.get(key(stress,0))??[],base=new Map(baseline.map(r=>[r.unit.rep,r]));
  const modes=stress==="contamination"?["recalibrated","fixed"]:["fixed"];
  for(const mode of modes)for(const id of ids){
   const series=[];
   for(const x of xs){
    const a=by.get(key(stress,x))??[],vals=a.map(r=>get(r,id,mode)).filter(Boolean);if(!vals.length)continue;
    const checks=vals.map(v=>criteria(c,v)),failed=[...new Set(checks.flatMap(v=>v.failed))];
    const status=failed.length?"violated":vals.length!==c.reps||checks.some(v=>v.status!=="admissible")?"unknown":"admissible";
    const row={stress,x,method:id,ordinal:vals[0].ordinal,methodScope:vals[0].methodScope,policyMode:mode,policyScope:vals[0].policyScope,actualTVSpace:vals[0].actualTVSpace,aggregateBoundScope:"descriptive_mean_not_joint_certificate",...aggregates(vals,c,c.reps),status,limiting:failed.join(", "),assumptionsValid:id===6?vals.length===c.reps&&vals.every(v=>v.certificateScope!=="not_applicable"):null,certificateScope:aggregateCertificateScope(vals,c.reps,id===6)};
    comparison.push(row);series.push(row);
    if(id===6&&mode===modes[0])rows.push(row);
    const relative=pairedContrast(a.map(r=>{const v=get(r,id,mode)?.loss,b=get(base.get(r.unit.rep),id,mode)?.loss;return finite(v)&&finite(b)&&b>0?(v-b)/b:null;}),c.alpha);
    if(relative.n)contrasts.push({stress,x,method:id,policyMode:mode,metric:"lossRelative",kind:"point_minus_baseline_relative",...relative,complete:relative.n===c.reps});
    if(stress==="contamination"&&mode==="recalibrated")for(const metric of ["loss","coverage","violation"]){const t=pairedContrast(a.map(r=>{const v=get(r,id,mode)?.[metric],b=get(r,id,"fixed")?.[metric];return finite(v)&&finite(b)?v-b:null;}),c.alpha);if(t.n)contrasts.push({stress,x,method:id,policyMode:mode,metric,kind:"contaminated_minus_clean",...t,complete:t.n===c.reps});}
    for(const metric of ROBUST_METRICS){
     const ds=a.map(r=>{const v=get(r,id,mode)?.[metric],b=get(base.get(r.unit.rep),id,mode)?.[metric];return finite(v)&&finite(b)?v-b:null;});
     const s=pairedContrast(ds,c.alpha);if(s.n)contrasts.push({stress,x,method:id,policyMode:mode,metric,kind:"point_minus_baseline",...s,complete:s.n===c.reps});
     if(id!==6){const dm=a.map(r=>{const v=get(r,id,mode)?.[metric],b=get(r,6,mode)?.[metric];return finite(v)&&finite(b)?v-b:null;});const t=pairedContrast(dm,c.alpha);if(t.n)contrasts.push({stress,x,method:id,policyMode:mode,metric,kind:"method_minus_M6",...t,complete:t.n===c.reps});}
    }
   }
   let last=null,first=null,unknown=null;
   for(const x of xs){const v=series.find(r=>r.x===x);if(!v||v.status==="unknown"){unknown=x;break;}if(v.status==="violated"){first=v;break;}last=x;}
   const b=baseline.map(r=>get(r,id,mode)).filter(Boolean),certs=mode==="fixed"?b.map(v=>fixedRadius(c,v)):[];
   const certComplete=certs.length===c.reps&&certs.every(v=>finite(v.radiusLower));
   radii.push({stress,method:id,policyMode:mode,policyScope:id===10?"oracle_recomputed":mode,certificateDetails:baseline.flatMap(r=>{const v=get(r,id,mode);return mode==="fixed"&&v?[{rep:r.unit.rep,...fixedRadius(c,v)}]:[];}),empiricalPrefix:id===10?null:last,firstViolation:id===10?null:first?.x??null,firstObservedViolation:id===10?null:series.find(v=>v.status==="violated")?.x??null,firstUnknown:id===10?null:unknown,limiting:id===10?null:first?.limiting??null,empiricalStatus:id===10?"oracle_excluded":first?.x===0?"nominal_infeasible":unknown!==null?"incomplete":first?"grid_violation":"grid_complete",certifiedTVLower:certComplete?Math.min(...certs.map(v=>v.radiusLower)):null,certificateStatus:id===10?"oracle_excluded":certComplete?"all_observed_calibrations_synthetic_fixed_policy":mode!=="fixed"?"policy_changes":certs.some(v=>v.status==="nominal_infeasible")?"nominal_infeasible":"unknown",certifiedN:certs.filter(v=>finite(v.radiusLower)).length,plannedN:c.reps});
  }
 }
 return {rows,aux:[],comparison,contrasts,radii,robustnessSchema:ROBUSTNESS_SCHEMA,methodologySchema:ROBUST_METHODOLOGY_SCHEMA,intervalScope:"pointwise_student_approx_not_simultaneous"};
}
export function dependenceVariant(algorithm,policy){
 if(/независимость/i.test(policy))return "M6-R1";
 if(/LP пересечения/i.test(policy))return "M6-R5";
 if(/пересечение TV/i.test(policy))return "M6-R4";
 if(/глобальная/i.test(policy))return "M6-R7";
 if(/дерев|граф/i.test(policy)||/tree|graph/.test(algorithm))return /аудит|audit/i.test(policy+" "+algorithm)?"M6-R6-audit":"M6-R6";
 if(/совместная/i.test(policy))return "M6-R3";
 if(/TV зависимости/i.test(policy))return "M6-R2";
 return "M6-"+algorithm;
}
export function decorateDependence(c,r){
 const policies=r.summary.length;
 return {...r,summary:r.summary.map(v=>{
  const m=metricsFor({...v,method:6},c),check=criteria(c,m),L=Math.max(c.b,c.f,c.d,c.c);
  const h=v.evaluation==="mc"&&v.N>0?Math.sqrt(Math.log(2*policies*5/c.alpha)/(2*v.N)):0;
  const bounded=(k,v)=>finite(m[k])&&finite(v)?v:null;
  const upper={loss:bounded("loss",Math.min(L,m.loss+L*h)),coverage:bounded("coverage",Math.max(0,m.coverage-h)),fn:bounded("fn",Math.min(1,m.fn+h/c.prior)),fp:bounded("fp",Math.min(1,m.fp+h/(1-c.prior))),violation:bounded("violation",Math.min(1,m.violation+h))};
  const optimistic={loss:bounded("loss",Math.max(0,m.loss-L*h)),coverage:bounded("coverage",Math.min(1,m.coverage+h)),fn:bounded("fn",Math.max(0,m.fn-h/c.prior)),fp:bounded("fp",Math.max(0,m.fp-h/(1-c.prior))),violation:bounded("violation",Math.max(0,m.violation-h))};
  const status=v.evaluation==="exact"?check.status:criteria(c,upper).status==="admissible"?"admissible":criteria(c,optimistic).status==="violated"?"violated":"unknown";
  const variantId=dependenceVariant(v.algorithm,v.policy),scope=v.syntheticMembership===false?"not_applicable":v.assumptionsValid?"conditional_pointwise":v.syntheticMembership===true?"synthetic_membership_only":"not_applicable";
  return {...m,variantId,policyScope:v.policyMode??"unknown",certificateScope:scope,status,empiricalPointStatus:check.status,criteriaInterval:v.evaluation==="exact"?"exact":"pointwise_hoeffding_5_metrics_all_policies",criteriaBounds:upper,criteriaOptimistic:optimistic,actualTVUpper:r.scope?.actualTVUpper??null,actualTV:r.scope?.actualTV??null,actualTVMax:r.scope?.actualTVMax??null,actualTVSpace:r.scope?.actualTVSpace??null};
 })};
}
export function dependenceRobustnessSummary(c,records,planned){
 assertPlannedRecords(records,planned);
 const rows=records.flatMap(r=>r.summary),aux=records.map(r=>({...r.scope,x:r.unit.x,rep:r.unit.rep})),comparison=[],contrasts=[],radii=[];
 const xs=[...new Set(planned.map(u=>u.x))].sort((a,b)=>a-b),ids=[...new Set(rows.map(r=>r.variantId))];
 for(const id of ids){
  const points=[],base=new Map(rows.filter(r=>r.variantId===id&&r.x===0).map(r=>[r.rep,r]));
  for(const x of xs){
   const a=rows.filter(r=>r.variantId===id&&r.x===x);if(!a.length)continue;
   const status=a.some(v=>v.status==="violated")?"violated":a.length===c.reps&&a.every(v=>v.status==="admissible")?"admissible":"unknown";
   const row={stress:"dependenceRobust",variantId:id,method:6,policy:a[0].policy,policyMode:a[0].policyScope,actualTVSpace:a[0].actualTVSpace,x,status,...aggregates(a,c,c.reps),certificateScope:aggregateCertificateScope(a,c.reps),evaluation:a.every(v=>v.evaluation==="exact")?"exact":"mc",limiting:[...new Set(a.flatMap(v=>criteria(c,v.criteriaOptimistic??v).failed))].join(", ")};
   points.push(row);comparison.push(row);
   for(const metric of ROBUST_METRICS){const s=pairedContrast(a.map(v=>finite(v[metric])&&finite(base.get(v.rep)?.[metric])?v[metric]-base.get(v.rep)[metric]:null),c.alpha);if(s.n)contrasts.push({stress:"dependenceRobust",x,variantId:id,metric,kind:"point_minus_baseline",...s,complete:s.n===c.reps});}
  }
  let last=null,first=null,unknown=null;for(const x of xs){const v=points.find(p=>p.x===x);if(!v||v.status==="unknown"){unknown=x;break;}if(v.status==="violated"){first=v;break;}last=x;}
  const certs=[...base.values()].map(v=>({rep:v.rep,...(v.policyScope==="fixed"&&v.evaluation==="exact"?fixedRadius(c,v):{radiusLower:null,status:"not_fixed_or_not_exact"})}));
  const full=certs.length===c.reps&&certs.every(v=>finite(v.radiusLower));
  radii.push({stress:"dependenceRobust",variantId:id,method:6,policyMode:points[0]?.policyMode,empiricalPrefix:last,firstViolation:first?.x??null,firstObservedViolation:points.find(v=>v.status==="violated")?.x??null,firstUnknown:unknown,limiting:first?.limiting??null,empiricalStatus:first?.x===0?"nominal_infeasible":unknown!==null?"incomplete_or_uncertain":first?"grid_violation":"grid_complete",certifiedTVLower:full?Math.min(...certs.map(v=>v.radiusLower)):null,certificateStatus:full?"all_observed_calibrations_synthetic_fixed_policy":certs.some(v=>v.status==="nominal_infeasible")?"nominal_infeasible":"not_fixed_or_not_exact_or_incomplete",certificateDetails:certs,certifiedN:certs.filter(v=>finite(v.radiusLower)).length,plannedN:c.reps});
 }
 return {rows,aux,comparison,contrasts,radii,robustnessSchema:ROBUSTNESS_SCHEMA,methodologySchema:ROBUST_METHODOLOGY_SCHEMA,intervalScope:"pointwise_not_simultaneous"};
}
