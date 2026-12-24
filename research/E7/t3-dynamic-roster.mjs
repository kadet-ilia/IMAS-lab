import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runDynamicRosterStudy({runs=30,seed=20270106,losses=[0,.1,.2],n=21}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||!Array.isArray(losses)||!losses.length||new Set(losses).size!==losses.length||losses.some(p=>![0,.1,.2].includes(p))||![21,50,100,160].includes(n))throw RangeError("invalid design");
 const f=Math.floor(n*.2),size=Math.floor(n*.65),horizon=160,arms=["global","global-third","fixed-hybrid","bank"],rows=[];
 for(const loss of losses)for(let run=0;run<runs;run++)for(const arm of arms){
  const config={n_agents:n,n_byzantine:f,n_steps:horizon,n_runs:1,trim_each_side:f,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_loss_probability:loss,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_enabled:true,partition_start_step:41,partition_end_step:120,partition_fraction:.5};
  const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:n-1,contextProfiles:{nominal:.9}};
  const r=simulateT3Run(config,"collusion",run,0,{badBound:f,policy,model:{systemRisk:arm==="global-third"?.05/3:.05},contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],dynamicTopology:true,...(arm==="bank"?{rosterBankSize:size}:arm==="fixed-hybrid"?{localRosterSize:size,localRosterMode:"hybrid"}:{})});
  const m=r.rows.find(x=>x.method==="m5_full");
  const phases=[[1,40],[41,120],[121,160]].map(([from,to])=>{const t=r.trajectory.slice(from-1,to),valid=t.filter(x=>Number.isFinite(x.m5_full));return {from,to,coverage:valid.length/t.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance).length/t.length};});
  const trace=r.trajectory.map(x=>({tick:x.step,regime:x.topologyRegime,accepted:Number.isFinite(x.m5_full),correct:Number.isFinite(x.m5_full)&&Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance,admitted:x.admitted,honestAdmitted:x.honest_admitted,byzantineAdmitted:x.byzantine_admitted,honestQuarantined:x.honest_quarantined,byzantineQuarantined:x.byzantine_quarantined,bank:x.rosterBank??null}));
  rows.push({n,loss,run,arm,metrics:m,phases,trace,passport:r.passport});
 }
 return {traceVersion:2,seed,runs,n,losses,horizon,arms,rows,scope:"paired dynamic partitions from three domains; third domain not included in bank library; same total risk except global-third diagnostic; no operational authorization"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runDynamicRosterStudy({runs:Number(process.argv[2]??30),n:Number(process.argv[3]??21),seed:Number(process.argv[4]??20270106)}),null,2));
