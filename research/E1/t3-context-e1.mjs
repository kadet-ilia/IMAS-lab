import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runContextE1({runs=60,seed=20261227}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw RangeError("invalid campaign");
 const config={n_agents:21,n_byzantine:4,n_steps:160,n_runs:1,trim_each_side:4,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true};
 const rows=[];
 for(const scenario of ["degradation","attack","missing_context","optimistic_context"])for(let i=0;i<runs;i++){
  const c={...config,n_byzantine:scenario==="degradation"?0:4};
  const contextSchedule=[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"},{start:41,honestQuality:.25,byzantineQuality:.05,profile:scenario==="missing_context"?null:scenario==="optimistic_context"?"nominal":"degraded"},{start:101,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}];
  for(const method of ["fixed","cusum","eprocess"]){
   const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,...(method==="fixed"?{}:{detectorMode:"contextual",contextDetectorMethod:method,contextProfiles:{nominal:.92,degraded:.25}})};
   const result=simulateT3Run(c,"collusion",i,0,{badBound:4,policy,contextSchedule});
   const r=result.rows.find(x=>x.method==="m5_full");
   const phases=[[1,40],[41,100],[101,160]].map(([from,to])=>{const a=result.trajectory.slice(from-1,to),valid=a.filter(x=>Number.isFinite(x.m5_full));return {from,to,coverage:valid.length/a.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=c.correctness_tolerance).length/a.length,honestQuarantinedEnd:a.at(-1).honest_quarantined,byzantineQuarantinedEnd:a.at(-1).byzantine_quarantined};});
   rows.push({scenario,method,run:i,metrics:r,phases,passport:result.passport});
  }
 }
 return {config,runs,rows,scope:"paired native E1 synthetic stress, not conditional calibration; context generator quality differs from group-statistic mean"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runContextE1({runs:Number(process.argv[2]??60)}),null,2));
