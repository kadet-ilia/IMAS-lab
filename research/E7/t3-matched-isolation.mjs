import {simulateRun,simulateT3Run} from "../../gui/src/trustEngine.js";
import {evaluateDecisions} from "../../gui/src/trustT3/decisionMetrics.js";
import {pathToFileURL} from "node:url";
export function runMatchedIsolation({runs=60,seed=20261229}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw RangeError("invalid design");
 const config={n_agents:21,n_byzantine:4,n_steps:140,n_runs:1,trim_each_side:4,attack_start_step:51,correctness_tolerance:.1,seed,paired_exogenous_events:true,attack_schedule:[{start:1,intensity:0},{start:51,intensity:1},{start:71,intensity:0},{start:81,intensity:1.5},{start:101,intensity:0},{start:111,intensity:2},{start:131,intensity:0}]};
 const rows=[];
 for(const scenario of ["nominal","dynamic","on_off","collusion"])for(let i=0;i<runs;i++){
  const c={...config,n_byzantine:scenario==="nominal"?0:4},s=scenario==="nominal"?"dynamic":scenario;
  const a=simulateRun({...c,trust_model:"T2"},s,i,0,false);
  const b=simulateRun({...c,trust_model:"T2"},s,i,0,false,null,false,false,false,{isolationScope:"decision_only"});
  const d=simulateT3Run(c,s,i,0,{badBound:4,policy:{qualificationMode:"sequential"}});
  for(const [arm,r] of [["T2-transport",a],["T2-decision-only",b],["T3-decision-only",d]]){
   const trajectory=scenario==="nominal"?r.trajectory.map(x=>({...x,attack_active:0})):r.trajectory;
   rows.push({scenario,run:i,arm,phases:evaluateDecisions(trajectory,"proposed_robust",{warmup:40,tolerance:.1}),scope:arm==="T2-transport"?"transport_and_decision":"decision_only"});
  }
 }
 return {config,runs,rows,scope:"paired equal M4/k and matched isolation scope; admission thresholds, quarantine latch/cooldown and trust formula remain different"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runMatchedIsolation({runs:Number(process.argv[2]??60)}),null,2));
