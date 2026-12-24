import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runAdaptiveRosterStudy({runs=30,seed=20270111,losses=[0,.1,.2],n=21}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||!Array.isArray(losses)||!losses.length||new Set(losses).size!==losses.length||losses.some(p=>![0,.1,.2].includes(p))||![21,50,100,160].includes(n))throw RangeError("invalid design");
 const f=Math.floor(n*.2),size=Math.floor(n*.65),horizon=160,arms=["global","fixed-hybrid","bank","adaptive-fast","adaptive-slow"],rows=[];
 for(const loss of losses)for(let run=0;run<runs;run++)for(const arm of arms){
  const config={n_agents:n,n_byzantine:f,n_steps:horizon,n_runs:1,trim_each_side:f,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_loss_probability:loss,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_enabled:true,partition_start_step:41,partition_end_step:120,partition_fraction:.5,observer_noise_sigma:.02};
  const adapt=arm.startsWith("adaptive");
  const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:adapt?size:n-1,contextProfiles:{nominal:.9},...(adapt?{contextAdaptiveRoster:{size,memory:arm==="adaptive-fast"?0:.8}}:{})};
  const r=simulateT3Run(config,"collusion",run,0,{badBound:f,policy,model:{systemRisk:.05},contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],dynamicTopology:true,freshTopology:true,...(arm==="bank"?{rosterBankSize:size}:arm==="fixed-hybrid"?{localRosterSize:size,localRosterMode:"hybrid"}:{})});
  const m=r.rows.find(x=>x.method==="m5_full");
  const trace=r.trajectory.map(x=>({tick:x.step,regime:x.topologyRegime,accepted:Number.isFinite(x.m5_full),correct:Number.isFinite(x.m5_full)&&Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance,admitted:x.admitted,honestQuarantined:x.honest_quarantined,byzantineQuarantined:x.byzantine_quarantined,adaptive:x.adaptiveRoster?{replacements:x.adaptiveRoster.replacements,telemetryObserved:x.adaptiveRoster.telemetryObserved,selectedObserved:x.adaptiveRoster.selectedObserved}:null}));
  const phases=[[1,40],[41,120],[121,160]].map(([from,to])=>{const t=trace.slice(from-1,to);return {from,to,coverage:t.filter(x=>x.accepted).length/t.length,correct:t.filter(x=>x.correct).length/t.length};});
  rows.push({n,loss,run,arm,metrics:m,phases,trace,passport:r.passport});
 }
 return {version:"t3-adaptive-study-0.15.0",seed,runs,n,losses,horizon,arms,rows,scope:"paired fresh random partitions; past verified delivery only; synthetic conditional baseline .92-.02=.9; no field authorization"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runAdaptiveRosterStudy({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270111)}),null,2));
