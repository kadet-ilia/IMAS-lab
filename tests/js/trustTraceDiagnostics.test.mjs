import test from "node:test";
import assert from "node:assert/strict";
import {robustnessStep,isolationAudit,traceMetric,auditTrace} from "../../gui/src/trustTraceDiagnostics.js";
import {simulateRun,DEFAULTS,aggregateProposals,METHODS} from "../../gui/src/trustEngine.js";
import {TRUST_METHOD_DEFINITIONS} from "../../gui/src/trustMethods.js";

test("actual trim uses delivered finite values and checks honest majority",()=>{
 const r=robustnessStep([0,1,2,NaN],[true,true,true,true],[false,false,true,true],7);
 assert.deepEqual([r.available_count,r.byzantine_available,r.effective_trim_each_side,r.retained_count],[3,1,1,1]);
 assert.equal(r.conditional_trim_guarantee,true);
 assert.equal(robustnessStep([0,1,2],[true,true,true],[true,true,false],1).conditional_trim_guarantee,false);
 assert.equal(robustnessStep([null],[true],[false],1).conditional_trim_guarantee,null);
 assert.equal(robustnessStep([0,1,2],[true,true,true],[true,false,false],0).sufficient_trim,false);
});
test("no decisions is not zero RMSE or perfect correctness",()=>{
 const r=traceMetric([{truth:1,m:null},{truth:1,m:NaN}],"m",.1);
 assert.equal(r.rmse,null);assert.equal(r.accuracy_accepted,null);assert.equal(r.decision_coverage,0);assert.equal(r.probability_correct,0);
 const p=traceMetric([{truth:1,m:null},{truth:1,m:1.5}],"m",.5);
 assert.equal(p.rmse,.5);assert.equal(p.bias,.5);assert.equal(p.decision_coverage,.5);assert.equal(p.probability_correct,.5);assert.equal(p.accuracy_accepted,1);
});
test("detection counts exclude premature events and unexposed identities",()=>{
 const series=[0,1,0,1,0].map((attack_active,i)=>({step:i+1,attack_active}));
 const agents=[
 {agent:1,byzantine:true,sybil:false,active:false,isolated_at:1,first_attack_isolation_at:null},
 {agent:2,byzantine:true,sybil:false,active:false,isolated_at:3,first_attack_isolation_at:3},
 {agent:3,byzantine:true,sybil:true,active:true,isolated_at:null,first_attack_isolation_at:null},
 {agent:4,byzantine:false,sybil:false,active:true,isolated_at:3,first_attack_isolation_at:null}];
 const d=isolationAudit(agents,series,{sybil_activation_step:5});
 assert.equal(d.attack_eligible_count,2);assert.equal(d.detected_count,1);assert.equal(d.unexposed_count,1);assert.equal(d.right_censored_count,1);assert.equal(d.premature_byzantine_count,1);assert.equal(d.false_honest_count,1);
 assert.equal(d.mean_detection_delay_steps,1);assert.equal(d.all_detected_delay_steps,null);
 const none=isolationAudit(agents,series.map(s=>({...s,attack_active:0})),{sybil_activation_step:5});
 assert.equal(none.detection_rate,null);assert.equal(none.mean_detection_delay_steps,null);
});
test("full detection elapsed time is measured from the first scheduled attack",()=>{
 const agents=[{agent:1,byzantine:true,active:false,sybil:false,isolated_at:2,first_attack_isolation_at:2},{agent:2,byzantine:true,active:false,sybil:true,isolated_at:5,first_attack_isolation_at:5}];
 const d=isolationAudit(agents,[0,1,0,1,0].map((attack_active,i)=>({step:i+1,attack_active})),{sybil_activation_step:4});
 assert.equal(d.detected_count,2);assert.equal(d.all_detected_delay_steps,3);assert.equal(d.mean_detection_delay_steps,.5);
});
test("M1–M4 numbering preserves stable keys",()=>{
 assert.deepEqual(TRUST_METHOD_DEFINITIONS.map(x=>x.number),["M1","M2","M3","M4"]);
 assert.deepEqual([...METHODS],TRUST_METHOD_DEFINITIONS.map(x=>x.id));
});
test("trace metrics and exported diagnostics agree with independent accumulators",()=>{
 const c={...DEFAULTS,n_agents:7,n_byzantine:2,n_sybil_agents:0,n_steps:24,attack_start_step:4,trim_each_side:2,network_enabled:false};
 const {result,rows}=simulateRun(c,"on_off",0,0,true);
 assert.equal(result.trace_integrity.valid,true);
 assert.equal(result.experiment_passport.article_model_implemented,false);
 assert.equal(result.series.length,24);
 assert.equal(result.series.find(s=>s.attack_active===1).step,4);
 assert.equal(result.metrics.length,4);
 for(const row of rows){
  const r=result.metrics.find(m=>m.method===row.method);
  assert.equal(r.decision_coverage,row.decision_coverage);
  assert.ok(Math.abs(r.rmse-row.rmse_to_truth)<1e-10);
 }
 const corrupt=structuredClone(result);corrupt.series[0].robustness.sufficient_trim=!corrupt.series[0].robustness.sufficient_trim;
 assert.equal(auditTrace(corrupt,METHODS,rows).valid,false);
 const broken=structuredClone(result);broken.metrics[0].rmse=999;
 assert.equal(auditTrace(broken,METHODS,rows).valid,false);
});
test("absence of network delivery is a refusal rather than a zero-valued estimate",()=>{
 const c={...DEFAULTS,n_agents:7,n_byzantine:2,n_sybil_agents:0,n_steps:20,attack_start_step:3,trim_each_side:2,network_enabled:true,bandwidth_messages_per_step:0};
 const {result}=simulateRun(c,"static_bias",0,0,true);
 assert.equal(result.trace_integrity.valid,true);
 for(const r of result.metrics){assert.equal(r.rmse,null);assert.equal(r.decision_coverage,0);assert.equal(r.probability_correct,0);}
 assert.ok(result.series.every(s=>s.robustness.conditional_trim_guarantee===null));
});
