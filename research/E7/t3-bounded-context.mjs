import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {syntheticHonestLowerT3} from "../../gui/src/trustT3/boundedMean.js";
import {pathToFileURL} from "node:url";
export function runBoundedContext({runs=60,seed=20261230,factorial=false,scenarios=null}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||typeof factorial!=="boolean")throw RangeError("invalid design");
 const config={n_agents:21,n_steps:160,n_runs:1,trim_each_side:4,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,observer_noise_sigma:.02};
 const rows=[];
 const allScenarios=["degradation","attack","missing_context","optimistic_context","early_degradation","bound_underestimate","bound_overestimate"];
 if(scenarios!==null&&(!Array.isArray(scenarios)||!scenarios.length||new Set(scenarios).size!==scenarios.length||scenarios.some(x=>!allScenarios.includes(x))))throw RangeError("invalid scenario selection");
 const selected=scenarios??allScenarios;
 const baseArms=["median-cusum","median-eprocess","mean-cusum","mean-eprocess"];
 const arms=baseArms.flatMap(arm=>factorial?[{arm,reset:false},{arm,reset:true}]:[{arm,reset:arm.startsWith("mean")}]);
 for(const scenario of selected)for(let i=0;i<runs;i++){
  const c={...config,n_byzantine:scenario==="degradation"||scenario==="early_degradation"?0:4};
  const f=scenario==="bound_underestimate"?2:scenario==="bound_overestimate"?6:4;
  const phase={start:scenario==="early_degradation"?1:41,honestQuality:.25,byzantineQuality:.05,profile:scenario==="missing_context"?null:scenario==="optimistic_context"?"nominal":"degraded"};
  const nominal={start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"};
  const contextSchedule=[...(phase.start===1?[]:[nominal]),phase,{...nominal,start:101}];
  for(const {arm,reset} of arms){
   const bounded=arm.startsWith("mean"),detector=arm.endsWith("eprocess")?"eprocess":"cusum";
   const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:reset,
    detectorMode:"contextual",contextDetectorMethod:detector,contextProfiles:bounded?{nominal:syntheticHonestLowerT3(.92,.02),degraded:syntheticHonestLowerT3(.25,.02)}:{nominal:.92,degraded:.25},
    ...(bounded?{contextStatistic:"boundedMean",contextExpectedGroups:20}:{})};
   const r=simulateT3Run(c,"collusion",i,0,{badBound:f,policy,contextSchedule});
   const m=r.rows.find(x=>x.method==="m5_full");
   const phases=[[1,40],[41,100],[101,160]].map(([from,to])=>{const a=r.trajectory.slice(from-1,to),valid=a.filter(x=>Number.isFinite(x.m5_full));return {from,to,coverage:valid.length/a.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=c.correctness_tolerance).length/a.length,honestQuarantinedEnd:a.at(-1).honest_quarantined,byzantineQuarantinedEnd:a.at(-1).byzantine_quarantined};});
   rows.push({scenario,arm:factorial?arm+(reset?"-restart":"-no-restart"):arm,detectorStatistic:bounded?"boundedMean":"median",restartUnqualified:reset,run:i,designBound:f,actualFaults:c.n_byzantine,metrics:c.n_byzantine===0?{...m,attack_coverage:null,attack_correct:null}:m,phases,passport:r.passport});
  }
 }
 return {config,runs,factorial,scenarios:selected,rows,scope:factorial?"paired full factorial of statistic, detector and unqualified restart; synthetic fixed complete groups, bound underestimate violates design contract":"paired synthetic E1 stress. Mean arms also enable unqualified restart; not a pure detector ablation. Complete groups assumed for mean calibration. Bound underestimate violates design contract."};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runBoundedContext({runs:Number(process.argv[2]??60),factorial:process.argv[3]==="factorial",scenarios:process.argv[4]?process.argv[4].split(","):null}),null,2));
