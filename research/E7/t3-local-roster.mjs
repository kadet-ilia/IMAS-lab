import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runLocalRosterStudy({runs=60,seed=20270103,sizes=[21],losses=[0,.1,.2]}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||!Array.isArray(sizes)||!sizes.length||new Set(sizes).size!==sizes.length||sizes.some(n=>![21,50,100,160].includes(n))||!Array.isArray(losses)||!losses.length||new Set(losses).size!==losses.length||losses.some(p=>![0,.1,.2].includes(p)))throw RangeError("invalid design");
 const rows=[];
 for(const n of sizes)for(const loss of losses)for(let i=0;i<runs;i++){
  const f=Math.floor(n*.2),size=Math.floor(n/2)-1;
  const config={n_agents:n,n_byzantine:f,n_steps:160,n_runs:1,trim_each_side:f,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_loss_probability:loss,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_enabled:true,partition_start_step:41,partition_end_step:100,partition_fraction:.5};
  for(const arm of ["global","local"]){
   const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:n-1,contextProfiles:{nominal:.9}};
   const r=simulateT3Run(config,"collusion",i,0,{badBound:f,policy,contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],...(arm==="local"?{localRosterSize:size}: {})});
   const m=r.rows.find(x=>x.method==="m5_full");
   const phases=[[1,40],[41,100],[101,160]].map(([from,to])=>{const t=r.trajectory.slice(from-1,to),valid=t.filter(x=>Number.isFinite(x.m5_full));return {from,to,coverage:valid.length/t.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance).length/t.length,meanAdmitted:t.reduce((s,x)=>s+x.admitted,0)/t.length};});
   rows.push({n,loss,run:i,arm,f,rosterSize:arm==="local"?size:n-1,metrics:m,phases,passport:r.passport});
  }
 }
 return {seed,runs,sizes,losses,rows,scope:"paired E1 planned partition; identical global fault bound and M5 trim; no dynamic roster selection; synthetic nominal conditional baseline"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runLocalRosterStudy({runs:Number(process.argv[2]??60),sizes:process.argv[3]?process.argv[3].split(",").map(Number):[21]}),null,2));
