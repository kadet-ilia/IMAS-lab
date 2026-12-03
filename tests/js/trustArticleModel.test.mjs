import test from "node:test";
import assert from "node:assert/strict";
import {createT2,updateT2,t2Admission,strictCrossingSteps,T2_DEFAULTS} from "../../gui/src/trustArticleModel.js";
import {simulateRun,DEFAULTS,SCENARIOS} from "../../gui/src/trustEngine.js";
import {scientificChecks,traceAblation,operatorAblation,OPERATOR_ARMS} from "../../gui/src/trustScientific.js";
import {runScientificCampaign} from "../../gui/src/trustScientificCampaign.js";
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} != ${y}`);
test("T2 independent numerical oracle: EMA, lagged reputation, integrated median, missing q",()=>{
 const c={...T2_DEFAULTS,t2_lambda:.5,t2_alpha:.6,t2_epsilon:.1,t2_quality_floor:.75};
 const old=createT2(3,.5);old.tau=[.2,.5,.8];old.cusum=[.4,.1,.2];
 const e=[[.8,NaN,NaN],[.2,NaN,NaN],[.6,NaN,NaN]];
 const v=updateT2(old,e,[[0,1,2]],c);
 near(v.direct[0][0],.65);near(v.direct[1][0],.35);near(v.direct[2][0],.55);
 const rep=(.3*.65+.6*.35+.9*.55)/1.8;
 near(v.reputation[0],rep);near(v.local[0],.55);near(v.tau[0],.6*.55+.4*rep);
 near(v.cusum[0],.55);near(v.cusum[1],.1);near(v.tau[1],.5);
 assert.equal(v.hasEvidence[1],false);assert.equal(v.quality[1],null);
 near(old.direct[0][0],.5);near(old.cusum[0],.4);
});
test("T2 strict crossing is minimal, equality does not isolate, no crossing cases",()=>{
 for(const lambda of [0,.5,.8,.95,.99]){
  const n=strictCrossingSteps(.8,.1,.25,lambda);assert.ok(n>=1);
  const x=k=>.1+.7*lambda**k;assert.ok(x(n)<.25);assert.ok(x(n-1)>=.25);
 }
 assert.equal(strictCrossingSteps(.8,0,.2,.5),3);
 assert.equal(strictCrossingSteps(.8,.3,.25,.5),null);
 assert.equal(strictCrossingSteps(.8,.1,.25,1),null);
 assert.equal(strictCrossingSteps(.1,0,.25,.5),0);
});
test("T2 CUSUM integrates intermittent low quality and does not change without evidence",()=>{
 const c={...T2_DEFAULTS,t2_lambda:.9,t2_quality_floor:.75};
 let v=createT2(1,.5);
 for(const q of [.1,.9,.1,.9,.1,NaN])v=updateT2(v,[[q]],[[0]],c);
 near(v.cusum[0],1.65);assert.equal(v.hasEvidence[0],false);
 assert.deepEqual(t2Admission([true,true,false],[.4,.399,.9],c),[true,false,false]);
});
test("P2 snapshot ablation independently reproduces weighted and unweighted estimators",()=>{
 for(const trust_model of ["T1","T2"])for(const scenario of SCENARIOS){
  const c={...DEFAULTS,trust_model,n_agents:9,n_byzantine:3,n_steps:25,attack_start_step:5,trim_each_side:2,paired_exogenous_events:true};
  const trace=simulateRun(c,scenario,0,0,true).result,a=traceAblation(trace);
  assert.equal(a.complete,true);assert.equal(a.rows.length,25);
  for(const s of a.rows){const ref=trace.series[s.step-1];assert.equal(s.full,ref.proposed_robust);assert.equal(s.no_weight,ref.trimmed_unweighted);}
  assert.equal(scientificChecks(trace).length,9);
  assert.equal(trace.trace_integrity.valid,true);
 }
});
test("P2 T2 no evidence: no invented detection or decision; missing q freezes state",()=>{
 const trace=simulateRun({n_agents:9,n_byzantine:3,n_steps:25,attack_start_step:5,trim_each_side:2,trust_model:"T2",network_enabled:true,bandwidth_messages_per_step:0},"on_off",0,0,true).result;
 assert.equal(trace.isolation_audit.detected_count,0);
 assert.ok(trace.metrics.every(m=>m.rmse===null&&m.decision_coverage===0));
 assert.ok(trace.reputation.every(r=>r.cusum===0&&r.quality===null));
 assert.ok(trace.reputation.every(r=>r.isolationScore===.5));
});
test("P2 paired campaign identical exogenous events for common addresses and controller counterfactual",()=>{
 const c={n_agents:9,n_byzantine:3,n_steps:20,attack_start_step:5,trim_each_side:2,seed:42,paired_exogenous_events:true,record_source_events:true,source_event_limit:50000};
 const a=simulateRun({...c,trust_model:"T1"},"on_off",0,0,true).result;
 const b=simulateRun({...c,trust_model:"T2",t2_lambda:.85,t2_cusum_limit:1},"on_off",0,0,true).result;
 const key=e=>[e.step,e.source].join(":");
 const values=new Map(a.source_event_log.events.filter(e=>e.kind==="proposal_generated").map(e=>[key(e),e.value]));
 for(const e of b.source_event_log.events.filter(e=>e.kind==="proposal_generated"))assert.equal(e.value,values.get(key(e)));
 const campaign=runScientificCampaign({runs:2,scenarios:["on_off"],networks:[{id:"complete",network_enabled:false}]});
 assert.equal(campaign.rows.length,12);assert.ok(campaign.rows.every(r=>r.integrity&&r.ablation_complete));
 assert.equal(campaign.rows.filter(r=>r.arm==="T2_no_iso").every(r=>r.detected===0),true);
});
