// E2.5 P0: finite synthetic laws, fixed-policy TV certificates and paired grid diagnostics.
import {METHOD_CATALOG} from "./generalResults.js";
import {sensitivityStats,pairedContrast} from "./sensitivityResults.js";
export const ROBUSTNESS_SCHEMA="robustness-p0-1";
export const ROBUST_DEFAULTS={robustRiskMax:.8,robustCoverageMin:.3,robustFNMax:.1,robustFPMax:.1,robustViolationMax:.01};
const finite=Number.isFinite, sum=a=>a.reduce((s,v)=>s+v,0), ratio=(a,b)=>finite(a)&&finite(b)&&b>0?a/b:null;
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
 return {...r,ordinal:m?.ordinal??null,methodScope:m?.scope??null,fn:ratio(r.miss,c.prior),fp:ratio(r.false,1-c.prior),violationGivenAuto:ratio(r.violation,r.coverage),correctAuto:finite(r.coverage)&&finite(r.miss)&&finite(r.false)?r.coverage-r.miss-r.false:null,autoError:ratio(finite(r.miss)&&finite(r.false)?r.miss+r.false:null,r.coverage),meanRiskMargin:ratio(r.riskMarginSum,r.coverage),meanPrefMargin:ratio(r.prefMarginSum,r.coverage)};
}
export function criteria(c,r){
 const tests=[["loss",r.loss,c.robustRiskMax,"max"],["coverage",r.coverage,c.robustCoverageMin,"min"],["fn",r.fn,c.robustFNMax,"max"],["fp",r.fp,c.robustFPMax,"max"],["violation",r.violation,c.robustViolationMax,"max"]];
 const failed=tests.filter(([,v,t,d])=>finite(v)&&(d==="max"?v>t+1e-12:v<t-1e-12)).map(([k])=>k);
 const missing=tests.filter(([,v])=>!finite(v)).map(([k])=>k);
 return {status:failed.length?"violated":missing.length?"unknown":"admissible",failed,missing};
}
// P0 is a known synthetic joint law, class prior fixed. For any event E of
// auto decisions violating conditional risk under P, E_P[(c-L)1_E]<=0.
// E_P0[(c-L)1_E] may include negative slack: use E intersect {slack>=tau}
// (still a violating event under P). Oscillation of (c-L)1_E <= Lmax.
// Thus P(E)<=P0(auto,slack<tau)+(1+Lmax/tau)*TV. Handles zero support.
export function tvBounds(c,r,e){
 const L=Math.max(c.b,c.f,c.d,c.c),ts=marginThresholds(L);
 const v=e===0?r.violation:Math.min(1,r.coverage+e,...ts.map((t,i)=>(r.slackMass?.[i]??1)+(1+L/t)*e));
 return {loss:Math.min(L,r.loss+L*e),coverage:Math.max(0,r.coverage-e),fn:Math.min(1,r.fn+e/c.prior),fp:Math.min(1,r.fp+e/(1-c.prior)),violation:v};
}
export function fixedRadius(c,r){
 if(r.method===10)return {radiusLower:null,status:"oracle_excluded"};
 const base=criteria(c,r);if(base.status!=="admissible")return {radiusLower:null,status:base.status==="violated"?"nominal_infeasible":"unknown",limiting:base.failed};
 if(!Array.isArray(r.slackMass))return {radiusLower:null,status:"unknown"};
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
  const r=metricsFor(v,c),scope=v.method===6?diag.certificateScope:"not_claimed";
  return {...r,policyMode,certificateScope:scope,nominalTight:v.method===6?model.tight:null,nominalUpperRisk:v.method===6?model.upperRisk:null,tight:v.method===6&&diag.included?model.tight:null,upperRisk:v.method===6&&diag.included?model.upperRisk:null,actualTV:diag.actualTV,calibrationTVMax:diag.calibrationTVMax,status:criteria(c,r).status};
 });
 return comparison;
}
export const ROBUST_METRICS=["coverage","loss","miss","false","fn","fp","correctAuto","autoError","violation","violationGivenAuto","unsafePreference","posteriorMass","width","minPrefMargin","minRiskMargin","meanPrefMargin","meanRiskMargin","actualTV","calibrationTVMax","tight","upperRisk","nominalTight","nominalUpperRisk"];
const key=(s,x)=>JSON.stringify([s,x]);
const group=(arr,fn)=>{const m=new Map();for(const r of arr){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
function aggregates(a,c,expected){
 const r={reps:a.length,plannedReps:expected,complete:a.length===expected};
 for(const k of ROBUST_METRICS){const s=sensitivityStats(a.map(v=>v[k]),c.alpha);Object.assign(r,{[k]:s.mean,[k+"SD"]:s.sd,[k+"Low"]:s.lo,[k+"High"]:s.hi,[k+"N"]:s.n});}
 return r;
}
export function robustnessSummary(c,records,planned){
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
    const row={stress,x,method:id,ordinal:vals[0].ordinal,methodScope:vals[0].methodScope,policyMode:mode,...aggregates(vals,c,c.reps),status,limiting:failed.join(", "),assumptionsValid:a.every(r=>r.robustness?.included),certificateScope:id!==6?"not_claimed":vals.every(v=>v.certificateScope==="conditional_pointwise")?"conditional_pointwise":vals.every(v=>v.certificateScope!=="not_applicable")?"synthetic_membership_only":"not_applicable"};
    comparison.push(row);series.push(row);
    if(id===6&&mode===modes[0])rows.push(row);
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
   radii.push({stress,method:id,policyMode:mode,empiricalPrefix:last,firstViolation:first?.x??null,firstUnknown:unknown,limiting:first?.limiting??null,empiricalStatus:first?.x===0?"nominal_infeasible":unknown!==null?"incomplete":first?"grid_violation":"grid_complete",certifiedTVLower:certComplete?Math.min(...certs.map(v=>v.radiusLower)):null,certificateStatus:certComplete?"all_observed_calibrations_synthetic_fixed_policy":mode!=="fixed"?"policy_changes":id===10?"oracle_excluded":certs.some(v=>v.status==="nominal_infeasible")?"nominal_infeasible":"unknown",certifiedN:certs.filter(v=>finite(v.radiusLower)).length,plannedN:c.reps});
  }
 }
 return {rows,aux:[],comparison,contrasts,radii,robustnessSchema:ROBUSTNESS_SCHEMA,intervalScope:"pointwise_student_approx_not_simultaneous"};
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
 return {...r,summary:r.summary.map(v=>{const m=metricsFor(v,c),check=criteria(c,m);return {...m,variantId:dependenceVariant(v.algorithm,v.policy),policyMode:r.joint||r.graph?"see_variant_calibration":"fixed",certificateScope:v.assumptionsValid?"conditional_pointwise":"not_applicable",status:v.evaluation==="exact"?check.status:"unknown",empiricalPointStatus:check.status,actualTVUpper:r.scope?.actualTVUpper??null,actualTV:r.scope?.actualTV??null};})};
}
