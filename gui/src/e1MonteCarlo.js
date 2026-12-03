import {TRUST_METHOD_IDS} from "./trustMethods.js";
import {phaseMetrics} from "./trustAnalytics.js";

export const E1_MC_SCHEMA=1;
export const E1_SHARED_METRICS=Object.freeze(["detection_rate","attack_eligible_count","detected_count","right_censored_count","false_honest_count","false_honest_rate","premature_byzantine_isolations","mean_detection_delay_steps","preserved_functionality","delivery_ratio"]);
const finite=Number.isFinite;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
export function summarizeSample(values){
 const v=values.filter(finite),n=v.length,m=mean(v);
 const sd=n>1?Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0)/(n-1)):null;
 return {mean:m,std:sd,ci95:n>1?1.959963984540054*sd/Math.sqrt(n):null,n};
}
export function formatE1Effect(value){
 return !finite(value)?"—":value===0?"0":Math.abs(value)<.001?value.toExponential(3):Number(value.toPrecision(5)).toString();
}
export function monteCarloAudit(rows,paths,c,partial){
 if(paths.length*TRUST_METHOD_IDS.length!==rows.length)throw Error("E1 MC: inconsistent number of rows");
 const grouped=new Map();
 for(const row of rows){
  if(!Number.isInteger(row.run)||row.run<0||row.run>=c.n_runs||!TRUST_METHOD_IDS.includes(row.method))throw Error("E1 MC: invalid run or method");
  const group=grouped.get(row.run)||new Map();
  if(group.has(row.method))throw Error("E1 MC: duplicate method/run");
  group.set(row.method,row);grouped.set(row.run,group);
  const p=row.probability_correct,a=row.abstention_probability,k=row.decision_coverage;
  if(![p,a,k].every(x=>finite(x)&&x>=-1e-10&&x<=1+1e-10)||p>k+1e-10||Math.abs(a+k-1)>1e-10)throw Error("E1 MC: inconsistent outcome rates");
  if(k===0?row.accuracy_accepted!==null:(!finite(row.accuracy_accepted)||Math.abs(k*row.accuracy_accepted-p)>1e-10))throw Error("E1 MC: inconsistent conditional accuracy");
 }
 const groups=[...grouped.values()];
 const sharedRows=groups.map(g=>{
  if(g.size!==TRUST_METHOD_IDS.length)throw Error("E1 MC: incomplete paired run");
  const first=g.get(TRUST_METHOD_IDS[0]);
  for(const v of g.values())for(const k of E1_SHARED_METRICS)if(v[k]!==first[k])throw Error("E1 MC: shared controller mismatch "+k);
  return Object.fromEntries([["run",first.run],...E1_SHARED_METRICS.map(k=>[k,first[k]])]);
 });
 const phases=[],phaseRuns=paths.map(path=>{
  if(path.length!==c.n_steps)throw Error("E1 MC: incomplete trajectory");
  return phaseMetrics(path,c.correctness_tolerance);
 });
 const template=phaseRuns[0]||[];
 for(const p of phaseRuns)if(p.length!==template.length||p.some((v,i)=>v.start!==template[i].start||v.end!==template[i].end||v.intensity!==template[i].intensity))throw Error("E1 MC: inconsistent attack profiles");
 for(let i=0;i<template.length;i++){
  const p=template[i],methods=TRUST_METHOD_IDS.map(method=>{
   const values=phaseRuns.map(r=>r[i].methods.find(v=>v.method===method));
   const metrics={};
   for(const k of ["probability_correct","decision_coverage","abstention_probability","accuracy_accepted","rmse","mae","bias"]){
    metrics[k]=summarizeSample(values.map(v=>v[k]));
   }
   metrics.probability_incorrect=summarizeSample(values.map(v=>v.decision_coverage-v.probability_correct));
   return {method,metrics};
  });
  phases.push({start:p.start,end:p.end,intensity:p.intensity,methods});
 }
 let guaranteed=0,notGuaranteed=0,unavailable=0;
 for(const path of paths)for(const step of path){
  const flag=step.robustness?.conditional_trim_guarantee;
  if(flag===true)guaranteed++;else if(flag===false)notGuaranteed++;else unavailable++;
 }
 const total=guaranteed+notGuaranteed+unavailable;
 return {schemaVersion:E1_MC_SCHEMA,completed_runs:groups.length,requested_runs:c.n_runs,partial,
  inference_scope:"exploratory_fixed_sample; no external validation; partial series not confirmatory",
  controller_scope:"shared_by_M1_M2_M3_M4",trust_model:c.trust_model,
  shared_runs:sharedRows,shared_summary:Object.fromEntries(E1_SHARED_METRICS.map(k=>[k,summarizeSample(sharedRows.map(r=>r[k]))])),
  phases,attack_phases:phases.filter(p=>p.intensity>0).map(({start,end,intensity})=>({start,end,intensity})),
  robustness:{guaranteed,not_guaranteed:notGuaranteed,unavailable,total,fraction_all:total?guaranteed/total:null,
   scope:"conditional order-statistic premise at actual available proposals before final projection; not proof of end-to-end stability"},
  outcome_semantics:"correct/incorrect/abstention are unconditional per-run frequencies; RMSE and conditional accuracy use only accepted estimates",
  interval_semantics:"95% normal approximation for means across independent runs; null for n<2"};
}
