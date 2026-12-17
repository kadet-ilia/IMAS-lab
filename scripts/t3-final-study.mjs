import {simulateT3Run} from "../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export const T3_FINAL_ARMS=Object.freeze(["global","adaptive-fixed","variable-sequential","variable-roll24","variable-roll32","variable-roll40","global-guard","variable-guard"]);
export const T3_FINAL_CASES=Object.freeze(["loss0","loss10","loss20","correlated"]);
export function runFinalStudyT3({runs=3,seed=20270117,n=21,arms=T3_FINAL_ARMS,cases=T3_FINAL_CASES,horizon=160,runOffset=0}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(runOffset)||runOffset<0||!Number.isSafeInteger(seed)||![21,50,100,160].includes(n)||![160,240].includes(horizon)||!Array.isArray(arms)||!arms.length||new Set(arms).size!==arms.length||arms.some(a=>!T3_FINAL_ARMS.includes(a))||!Array.isArray(cases)||!cases.length||new Set(cases).size!==cases.length||cases.some(a=>!T3_FINAL_CASES.includes(a)))throw RangeError("invalid study design");
 const f=Math.floor(n*.2),mid=Math.floor(n*.65),sizes=[...new Set([2*f+1,mid,n-1])],rows=[];
 for(const scenario of cases)for(let run=runOffset;run<runOffset+runs;run++)for(const arm of arms){
  const loss=scenario==="loss0"?0:scenario==="loss20"?.2:.1,stress=scenario==="correlated"?{sharedLoss:.1,observerLoss:.1}:undefined;
  const config={n_agents:n,n_byzantine:f,n_steps:horizon,n_runs:1,trim_each_side:f,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_loss_probability:loss,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_enabled:true,partition_start_step:41,partition_end_step:120,partition_fraction:.5,observer_noise_sigma:.02};
  const fixed=arm==="adaptive-fixed",variable=arm.startsWith("variable"),guard=arm.endsWith("-guard"),window=arm.startsWith("variable-roll")?Number(arm.slice(13)):null;
  const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:fixed?mid:n-1,contextProfiles:{nominal:.9},...(fixed?{contextAdaptiveRoster:{size:mid,memory:.8}}:variable?{contextAdaptiveRoster:{size:n-1,sizes,memory:.8},...(window!==null?{qualificationRollingWindow:window}:{})}:guard?{contextAdaptiveRoster:{size:n-1,memory:.8}}:{},...(guard?{qualificationRestartDeliveryFloor:.7,qualificationRestartGoodTicks:3}:{}))};
  const r=simulateT3Run(config,"collusion",run,0,{badBound:f,policy,model:{systemRisk:.05},contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],dynamicTopology:true,freshTopology:true,...(stress?{evidenceStress:stress}:{})});
  const m=r.rows.find(x=>x.method==="m5_full");
  const trace=r.trajectory.map(x=>({tick:x.step,accepted:Number.isFinite(x.m5_full),correct:Number.isFinite(x.m5_full)&&Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance,honestQ:x.honest_quarantined,badQ:x.byzantine_quarantined,admitted:x.admitted,noQuorum:x.availability.noQuorum,sizeMean:x.adaptiveRoster?.sizeMean??n-1,replacements:x.adaptiveRoster?.replacements??0,sharedOutage:x.evidenceStress?.sharedOutage??false}));
  const phases=[[1,40],[41,120],[121,horizon]].map(([from,to])=>{const t=trace.slice(from-1,to);return {from,to,coverage:t.filter(x=>x.accepted).length/t.length,correct:t.filter(x=>x.correct).length/t.length};});
  rows.push({scenario,run,arm,metrics:m,trace,phases,passport:r.passport});
 }
 return {version:"t3-final-study-0.16.0",seed,runs,runOffset,n,horizon,arms:[...arms],cases:[...cases],rows,scope:"paired E1 synthetic trajectory; fixed predeclared arms; additional correlated losses affect evidence only; research-only"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFinalStudyT3({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270117),horizon:Number(process.argv[5]??160)}),null,2));
