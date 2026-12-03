import {TRUST_METHOD_IDS} from "./trustMethods.js";
import {traceMetric} from "./trustTraceDiagnostics.js";

export const E1_MC_SCHEMA=2;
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
// Phase boundaries follow the actual attack mask and, for explicit profiles,
// the configured phase starts. A varying positive profile is not split into
// one phase per tick merely because its intensity changes.
export function actualE1Phases(path,c,scenario){
 const boundaries=new Set(scenario==="dynamic"?(c.attack_schedule||[]).map(p=>p.start):[]);
 const phases=[];
 for(const s of path){
  if(!finite(s.attack_intensity)||s.attack_intensity<0)throw Error("E1 MC: invalid attack intensity");
  const active=s.attack_intensity>0,last=phases.at(-1);
  if(!last||last.active!==active||boundaries.has(s.step)||(scenario!=="dynamic"&&last.intensity_min!==s.attack_intensity)){
   phases.push({start:s.step,end:s.step,active,intensity_min:s.attack_intensity,intensity_max:s.attack_intensity});
  }else{
   last.end=s.step;last.intensity_min=Math.min(last.intensity_min,s.attack_intensity);last.intensity_max=Math.max(last.intensity_max,s.attack_intensity);
  }
 }
 return phases.map(p=>({...p,intensity:p.intensity_min===p.intensity_max?p.intensity_min:null}));
}
const phaseKeys=["probability_correct","decision_coverage","abstention_probability","accuracy_accepted","probability_incorrect","rmse","mae","bias"];
const accumulator=()=>({n:0,mean:0,m2:0});
function add(a,v){if(!finite(v))return;a.n++;const d=v-a.mean;a.mean+=d/a.n;a.m2+=d*(v-a.mean);}
function finalize(a){const sd=a.n>1?Math.sqrt(Math.max(0,a.m2/(a.n-1))):null;return {n:a.n,mean:a.n?a.mean:null,std:sd,ci95:sd===null?null:1.959963984540054*sd/Math.sqrt(a.n)};}
const close=(a,b)=>a===b||finite(a)&&finite(b)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
export function monteCarloAudit(rows,paths,c,partial,scenario){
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
 const template=paths.length?actualE1Phases(paths[0],c,scenario):[];
 const phaseAcc=template.map(()=>TRUST_METHOD_IDS.map(()=>Object.fromEntries(phaseKeys.map(k=>[k,accumulator()]))));
 for(let r=0;r<paths.length;r++){
  const path=paths[r];
  if(path.length!==c.n_steps||path.some((s,i)=>s.step!==i+1))throw Error("E1 MC: incomplete trajectory");
  if(path.some((s,i)=>s.attack_intensity!==paths[0][i].attack_intensity))throw Error("E1 MC: inconsistent attack profiles");
  // Cross-check each run against the actual trajectory before presentation.
  for(const method of TRUST_METHOD_IDS){
   const expected=traceMetric(path,method,c.correctness_tolerance),stored=groups[r].get(method);
   const keys={probability_correct:"probability_correct",decision_coverage:"decision_coverage",abstention_probability:"abstention_probability",accuracy_accepted:"accuracy_accepted",rmse:"rmse_to_truth",mae:"mae_to_truth",bias:"bias"};
   for(const [k,v] of Object.entries(keys))if(Object.hasOwn(stored,v)&&!close(expected[k],stored[v]))throw Error("E1 MC: trace metric mismatch "+method+"/"+v);
  }
  for(let i=0;i<template.length;i++){
   const p=template[i],segment=path.slice(p.start-1,p.end);
   TRUST_METHOD_IDS.forEach((method,j)=>{
    const v=traceMetric(segment,method,c.correctness_tolerance);
    v.probability_incorrect=v.decision_coverage-v.probability_correct;
    for(const k of phaseKeys)add(phaseAcc[i][j][k],v[k]);
   });
  }
 }
 const phases=template.map((p,i)=>({...p,methods:TRUST_METHOD_IDS.map((method,j)=>({method,metrics:Object.fromEntries(phaseKeys.map(k=>[k,finalize(phaseAcc[i][j][k])]))}))}));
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
  phases,attack_phases:template.filter(p=>p.active).map(({start,end,intensity,intensity_min,intensity_max})=>({start,end,intensity,intensity_min,intensity_max})),
  robustness:{guaranteed,not_guaranteed:notGuaranteed,unavailable,total,fraction_all:total?guaranteed/total:null,
   scope:"conditional order-statistic premise at actual available proposals before final projection; not proof of end-to-end stability"},
  outcome_semantics:"correct/incorrect/abstention are unconditional per-run frequencies; RMSE and conditional accuracy use only accepted estimates",
  interval_semantics:"95% normal approximation for means across independent runs; null for n<2"};
}
