import {simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
export function runHybridRosterStudy({runs=60,seed=20270105,losses=[0,.1,.2],sizes=[21],horizon=160,arms=null}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||!Array.isArray(sizes)||!sizes.length||new Set(sizes).size!==sizes.length||sizes.some(n=>![21,50,100,160].includes(n))||!Array.isArray(losses)||!losses.length||new Set(losses).size!==losses.length||losses.some(p=>![0,.1,.2].includes(p))||![100,160].includes(horizon))throw RangeError("invalid design");
 const library=[{id:"global",fraction:1,patience:3},{id:"global-p10",fraction:1,patience:10},{id:"local",fraction:.5,patience:3},{id:"hybrid55",fraction:.55,patience:3},{id:"hybrid65",fraction:.65,patience:3},{id:"hybrid75",fraction:.75,patience:3},{id:"hybrid65-p10",fraction:.65,patience:10}];
 if(arms!==null&&(!Array.isArray(arms)||!arms.length||new Set(arms).size!==arms.length||arms.some(a=>!library.some(x=>x.id===a))))throw RangeError("invalid arms");
 const selected=library.filter(a=>arms===null||arms.includes(a.id)),rows=[];
 const partitionFrom=41,partitionTo=horizon===100?70:100,attackStart=51;
 for(const n of sizes)for(const loss of losses)for(let i=0;i<runs;i++){
  const f=Math.floor(n*.2);
  const config={n_agents:n,n_byzantine:f,n_steps:horizon,n_runs:1,trim_each_side:f,attack_start_step:attackStart,correctness_tolerance:.1,seed,paired_exogenous_events:true,network_enabled:true,network_topology:"complete",bandwidth_messages_per_step:30000,message_loss_probability:loss,message_delay_min_steps:0,message_delay_max_steps:0,max_message_staleness_steps:0,partition_enabled:true,partition_start_step:partitionFrom,partition_end_step:partitionTo,partition_fraction:.5};
  for(const a of selected){
   const size=a.fraction===1?n-1:a.id==="local"?Math.floor(n/2)-1:Math.floor(n*a.fraction);
   const policy={qualificationMode:"sequential",qualificationRevocationPatience:3,qualificationMissingRevocationPatience:a.patience,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:n-1,contextProfiles:{nominal:.9}};
   const r=simulateT3Run(config,"collusion",i,0,{badBound:f,policy,contextSchedule:[{start:1,honestQuality:.92,byzantineQuality:.05,profile:"nominal"}],...(a.fraction===1?{}:{localRosterSize:size,localRosterMode:a.id==="local"?"local":"hybrid"})});
   const m=r.rows.find(x=>x.method==="m5_full");
   const phases=[[1,partitionFrom-1],[partitionFrom,partitionTo],[partitionTo+1,horizon]].map(([from,to])=>{const t=r.trajectory.slice(from-1,to),valid=t.filter(x=>Number.isFinite(x.m5_full));return {from,to,coverage:valid.length/t.length,correct:valid.filter(x=>Math.abs(x.m5_full-x.truth)<=config.correctness_tolerance).length/t.length,meanAdmitted:t.reduce((s,x)=>s+x.admitted,0)/t.length};});
   rows.push({n,loss,run:i,arm:a.id,f,rosterSize:size,missingPatience:a.patience,metrics:m,phases,passport:r.passport});
  }
 }
 return {seed,runs,sizes,losses,horizon,arms:selected,rows,scope:"paired E1, prospectively fixed rosters and missingness patience; common global fault bound; exploratory selection, no field certification"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runHybridRosterStudy({runs:Number(process.argv[2]??60),sizes:process.argv[3]?process.argv[3].split(",").map(Number):[21],horizon:Number(process.argv[4]??160),losses:process.argv[5]?process.argv[5].split(",").map(Number):[0,.1,.2],arms:process.argv[6]?process.argv[6].split(","):null}),null,2));
