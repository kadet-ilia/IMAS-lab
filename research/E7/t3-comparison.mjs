import {simulateRun,simulateT3Run} from "../../gui/src/trustEngine.js";
import {pathToFileURL} from "node:url";
import {evaluateDecisions,expectedLoss,paretoDecisions} from "../../gui/src/trustT3/decisionMetrics.js";
export function runT3Comparison({runs=10,seed=20261217,warmup=0,beta=.1}={}){
 if(!Number.isSafeInteger(warmup)||warmup<0||warmup>200||!Number.isFinite(beta)||beta<0)throw new RangeError("invalid warmup or loss cost");
 if(!Number.isSafeInteger(runs)||runs<1||runs>1000||!Number.isSafeInteger(seed))throw new RangeError("invalid campaign");
 const config={n_agents:21,n_byzantine:4,n_steps:100+warmup,n_runs:1,trim_each_side:2,attack_start_step:10+warmup,correctness_tolerance:.1,paired_exogenous_events:true,seed,attack_schedule:[[1,0],[11,1],[31,0],[41,1.5],[61,0],[71,2],[91,0]].map(([start,intensity])=>({start:start===1?1:start+warmup,intensity}))};
 const rows=[];
 for(const scenario of ["nominal","dynamic","on_off","collusion"])for(let i=0;i<runs;i++){
  const c={...config,n_byzantine:scenario==="nominal"?0:4},s=scenario==="nominal"?"dynamic":scenario;
  const add=(arm,method,trace)=>{const phases=evaluateDecisions(scenario==="nominal"?trace.map(x=>({...x,attack_active:0})):trace,method,{warmup,tolerance:c.correctness_tolerance});const v=phases.operational;rows.push({scenario,run:i,arm,coverage:v.coverage,correct:v.correct,incorrect:v.incorrect,abstain:v.abstain,rmse:v.rmse,loss:expectedLoss(v,beta),phases});};
  for(const model of ["T1","T2"]){
   const r=simulateRun({...c,trust_model:model},s,i,0,false);
   add(model,"proposed_robust",r.trajectory);
  }
  for(const [arm,policy] of [["T3-default",{}],["T3-overlap",{qualificationWindow:40,qualificationStride:10}],["T3-legacy",{qualificationMode:"legacy"}],["T3-sequential",{qualificationMode:"sequential"}]]){
   const r=simulateT3Run(c,s,i,0,{badBound:4,policy});
   for(const v of r.rows.filter(x=>x.method==="m5_full"||x.method==="m5_partial"))add(arm+"-"+v.method,v.method,r.trajectory);
  }
 }
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=[];
 for(const scenario of [...new Set(rows.map(x=>x.scenario))])for(const arm of [...new Set(rows.map(x=>x.arm))]){
  const r=rows.filter(x=>x.scenario===scenario&&x.arm===arm),b=rows.filter(x=>x.scenario===scenario&&x.arm==="T2");
  const d=r.map((x,i)=>x.correct-b[i].correct),m=mean(d),sd=runs>1?Math.sqrt(d.reduce((s,x)=>s+(x-m)**2,0)/(runs-1)):null;
  summary.push({scenario,arm,n:r.length,coverage:mean(r.map(x=>x.coverage)),correct:mean(r.map(x=>x.correct)),incorrect:mean(r.map(x=>x.incorrect)),abstain:mean(r.map(x=>x.abstain)),rmse:mean(r.map(x=>x.rmse).filter(Number.isFinite)),rmse_n:r.filter(x=>Number.isFinite(x.rmse)).length,loss:mean(r.map(x=>x.loss)),fullCoverage:mean(r.map(x=>x.phases.full.coverage)),fullCorrect:mean(r.map(x=>x.phases.full.correct)),qualificationCoverage:mean(r.map(x=>x.phases.qualification.coverage).filter(Number.isFinite)),deltaCorrectVsT2:m,pairedNormal95:sd===null?null:[m-1.96*sd/Math.sqrt(runs),m+1.96*sd/Math.sqrt(runs)]});
 }
 const frontier=Object.fromEntries([...new Set(rows.map(x=>x.scenario))].map(s=>[s,paretoDecisions(summary.filter(x=>x.scenario===s)).map(x=>x.arm)]));
 return {config,runs,warmup,beta,summary,frontier,rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runT3Comparison({runs:process.argv[2]===undefined?10:Number(process.argv[2]),warmup:Number(process.argv[3]??0),beta:Number(process.argv[4]??.1)}),null,2));
