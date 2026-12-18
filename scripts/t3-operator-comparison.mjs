import {simulateRun,simulateT3Run} from "../gui/src/trustEngine.js";
import {evaluateDecisions,expectedLoss} from "../gui/src/trustT3/decisionMetrics.js";
import {pathToFileURL} from "node:url";
// Research attribution: control the trim count, then separate policy and operator.
export function runOperatorComparison({runs=60,seed=20261225,warmup=40,beta=.1}={}){
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed)||!Number.isSafeInteger(warmup)||warmup<0||warmup>200||!Number.isFinite(beta)||beta<0)throw new RangeError("invalid experiment");
 const config={n_agents:21,n_byzantine:4,n_steps:100+warmup,n_runs:1,trim_each_side:4,attack_start_step:10+warmup,correctness_tolerance:.1,paired_exogenous_events:true,seed,attack_schedule:[[1,0],[11,1],[31,0],[41,1.5],[61,0],[71,2],[91,0]].map(([start,intensity])=>({start:start===1?1:start+warmup,intensity}))};
 const rows=[];
 for(const scenario of ["nominal","dynamic","on_off","collusion"])for(let i=0;i<runs;i++){
  const c={...config,n_byzantine:scenario==="nominal"?0:4},s=scenario==="nominal"?"dynamic":scenario;
  const add=(arm,trace,method)=>{const phases=evaluateDecisions(scenario==="nominal"?trace.map(x=>({...x,attack_active:0})):trace,method,{warmup,tolerance:c.correctness_tolerance});rows.push({scenario,run:i,arm,phases,fullLoss:expectedLoss(phases.full,beta),operationalLoss:expectedLoss(phases.operational,beta)});};
  for(const [arm,model,k] of [["T1-M4-k2","T1",2],["T2-M4-k2","T2",2],["T2-M4-k4","T2",4]]){
   const r=simulateRun({...c,trust_model:model,trim_each_side:k},s,i,0,false);add(arm,r.trajectory,"proposed_robust");
  }
  const r=simulateT3Run(c,s,i,0,{badBound:4,policy:{qualificationMode:"sequential"}});
  add("T3-M4-k4",r.trajectory,"proposed_robust");
  add("T3-M5-k4",r.trajectory,"m5_full");
 }
 const pairs=[["T2-M4-k4","T2-M4-k2"],["T3-M4-k4","T2-M4-k4"],["T3-M5-k4","T3-M4-k4"],["T3-M5-k4","T2-M4-k4"]];
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
 const interval=a=>{const m=mean(a);if(a.length<2)return {mean:m,normal95:null};const se=Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1)/a.length);return {mean:m,normal95:[m-1.96*se,m+1.96*se]};};
 const contrasts=[];
 for(const scenario of ["nominal","dynamic","on_off","collusion"])for(const [arm,reference] of pairs){
  const aa=rows.filter(r=>r.scenario===scenario&&r.arm===arm),bb=new Map(rows.filter(r=>r.scenario===scenario&&r.arm===reference).map(r=>[r.run,r]));
  for(const phase of ["full","operational"]){
   const d=aa.map(r=>{const x=r.phases[phase],y=bb.get(r.run).phases[phase];if(x.attackTicks!==y.attackTicks)throw Error("paired attack duration mismatch");return {correct:x.correct-y.correct,loss:expectedLoss(x,beta)-expectedLoss(y,beta)};});
   contrasts.push({scenario,arm,reference,phase,n:d.length,deltaCorrect:interval(d.map(r=>r.correct)),deltaLoss:interval(d.map(r=>r.loss))});
  }
 }
 return {config,runs,warmup,beta,contrasts,rows,scope:"paired research controls; intervals unadjusted; equal trim count does not equalize every weighting or gating rule"};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runOperatorComparison({runs:Number(process.argv[2]??60),seed:Number(process.argv[3]??20261225),warmup:Number(process.argv[4]??40),beta:Number(process.argv[5]??.1)}),null,2));
