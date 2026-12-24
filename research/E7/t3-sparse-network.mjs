import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runSparseNetwork({runs=60,seed=20270102,scenarios=null}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid design");
 const cases=[
  {id:"nominal_loss10",faults:0,loss:.1,partition:false},
  {id:"attack_loss0",faults:4,loss:0,partition:false},
  {id:"attack_loss05",faults:4,loss:.05,partition:false},
  {id:"attack_loss10",faults:4,loss:.1,partition:false},
  {id:"attack_loss20",faults:4,loss:.2,partition:false},
  {id:"attack_partition",faults:4,loss:0,partition:true}
 ];
 if(scenarios!==null&&(!Array.isArray(scenarios)||!scenarios.length||new Set(scenarios).size!==scenarios.length||scenarios.some(x=>!cases.some(c=>c.id===x))))throw new RangeError("invalid scenario selection");
 const config={n_agents:21,n_steps:160,n_runs:1,trim_each_side:4,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_start_step:41,partition_end_step:100};
 const arms=[{id:"median-cusum",statistic:"median",detector:"cusum",dwell:1},{id:"complete-eprocess",statistic:"boundedMean",detector:"eprocess",dwell:1},{id:"sparse-cusum",statistic:"sparseMean",detector:"cusum",dwell:1},{id:"sparse-eprocess",statistic:"sparseMean",detector:"eprocess",dwell:1},{id:"sparse-eprocess-dwell3",statistic:"sparseMean",detector:"eprocess",dwell:3}];
 const rows=[];
 for(const a of cases.filter(x=>scenarios===null||scenarios.includes(x.id)))for(let i=0;i<runs;i++)for(const arm of arms){
  const c={...config,n_byzantine:a.faults,message_loss_probability:a.loss,partition_enabled:a.partition};
  const mean=arm.statistic!=="median",policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,qualificationRestartGoodTicks:arm.dwell,detectorMode:"contextual",contextDetectorMethod:arm.detector,contextProfiles:mean?{nominal:.9,degraded:.23}:{nominal:.92,degraded:.25},...(mean?{contextStatistic:arm.statistic,contextExpectedGroups:20}:{})};
  const r=simulateT3Run(c,"collusion",i,0,{badBound:4,policy,contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],detail:true});
  const m=r.rows.find(x=>x.method==="m5_full");
  const phases=[[1,40],[41,100],[101,160]].map(([from,to])=>{
   const t=r.trajectory.slice(from-1,to),valid=t.filter(x=>Number.isFinite(x.m5_full));
   return {from,to,coverage:valid.length/t.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=c.correctness_tolerance).length/t.length,observedFraction:t.reduce((s,x)=>s+x.post.reduce((a,p)=>a+p.groups,0),0)/(t.length*21*20),firstDecision:valid[0]?.step??null,honestQuarantinedEnd:t.at(-1).honest_quarantined,byzantineQuarantinedEnd:t.at(-1).byzantine_quarantined};
  });
  rows.push({scenario:a.id,arm:arm.id,run:i,network:{loss:a.loss,partition:a.partition},metrics:a.faults?m:{...m,attack_coverage:null,attack_correct:null},phases,passport:r.passport});
 }
 return {config,runs,cases:cases.filter(x=>scenarios===null||scenarios.includes(x.id)),arms,rows,scope:"paired E1 network losses and partitions; no stale proposals; fixed nominal profiles are synthetic assumptions, not field calibration"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runSparseNetwork({runs:Number(process.argv[2]??60),scenarios:process.argv[3]?process.argv[3].split(","):null}),null,2));
