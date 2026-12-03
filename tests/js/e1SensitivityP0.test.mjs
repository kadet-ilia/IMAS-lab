import test from "node:test";
import assert from "node:assert/strict";
import {makePlan,runTask,assembleResult,runActionSync} from "../../gui/src/trustEngine.js";
import {CONTROLLER,PAIR,AGGREGATOR_METRICS,CONTROLLER_METRICS,PAIR_METRICS,studentCritical95,studentTwoSided,sensitivityPointSummaries,sensitivityRunDiagnostics,scopedSensitivityRows} from "../../gui/src/e1SensitivityP0.js";
const cfg={seed:20261203,n_agents:7,n_byzantine:2,n_steps:8,attack_start_step:3,n_sensitivity_runs:2,factorial_runs_per_point:2,factorial_max_points:32,bootstrap_samples:100,minimum_evidence_steps:2,isolation_patience:2,trim_each_side:2,trust_window_steps:6};
const payload={action:"sensitivity",scenario:"collusion",config:cfg};
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test("P0: t numerical reference; noninteger Welch df and degenerate cases",()=>{
 close(studentCritical95(1),12.7062047364);
 close(studentCritical95(2),4.30265272975);
 close(studentCritical95(10),2.22813885196);
 close(studentTwoSided(2.22813885196,10),.05);
 close(studentTwoSided(0,3.7),1);
 assert.ok(studentCritical95(3.7)>studentCritical95(4));
 assert.throws(()=>studentCritical95(0),/invalid/);
});
test("P0: distinguish missing, single, constant and variable observations",()=>{
 const rows=[{f:1,method:"m",v:null},{f:1,method:"m",v:0},{f:2,method:"m",v:.5},{f:2,method:"m",v:.5},{f:3,method:"m",v:null},{f:4,method:"m",v:1},{f:4,method:"m",v:3}];
 const stats=sensitivityPointSummaries(rows,"f",[1,2,3,4],["v"],"m",3).map(r=>r.statistics.v);
 assert.deepEqual(stats.map(x=>x.status),["single_observation","constant_observed","undefined","estimated"]);
 assert.equal(stats[0].mean,0);assert.equal(stats[0].invalid,1);assert.equal(stats[0].not_completed,1);
 assert.equal(stats[1].ci95_low,null);assert.equal(stats[2].mean,null);
 close(stats[3].ci95_low,2-studentCritical95(1));
});
test("P0: one-factor validation and no pseudoreplication",()=>{
 const one=runActionSync({...payload,sensitivity_mode:"one_factor",f_values:[0,1,2]});
 assert.equal(one.aggregate_points.length,12);assert.equal(one.controller_points.length,3);assert.equal(one.paired_points.length,3);
 assert.equal(one.shared_runs.length,6);assert.equal(one.paired_runs.length,6);
 assert.ok(one.controller_points.every(x=>x.method===CONTROLLER&&x.runs===2));
 assert.equal(one.controller_points[0].detection_rate,null);
 assert.equal(one.controller_points[0].trust_separation,null);
 assert.ok(one.controller_points.every(x=>!Object.hasOwn(x,"delivery_ratio")));
 for(const pair of one.paired_runs){
  const r=one.raw_runs.filter(x=>x.n_byzantine===pair.n_byzantine&&x.run===pair.run);
  const a=r.find(x=>x.method==="trimmed_unweighted"),b=r.find(x=>x.method==="proposed_robust");
  assert.equal(pair.rmse_to_truth,a.rmse_to_truth===null||b.rmse_to_truth===null?null:a.rmse_to_truth-b.rmse_to_truth);
  assert.equal(pair.decision_coverage,0);
 }
 assert.throws(()=>makePlan({...payload,sensitivity_mode:"one_factor",f_values:[0,4]}),/f_values/);
 assert.throws(()=>makePlan({...payload,sensitivity_mode:"one_factor",f_values:[1.2]}),/f_values/);
 const corrupted=one.raw_runs.map(x=>({...x}));corrupted[0].false_honest_rate=123;
 assert.throws(()=>scopedSensitivityRows(corrupted,"n_byzantine",false),/inconsistent shared/);
});
test("P0: actual trimming and common M3/M4 support are audited",()=>{
 const diag=sensitivityRunDiagnostics([
 {attack_active:1,trimmed_unweighted:0,proposed_robust:0,robustness:{available_count:3,byzantine_available:1,retained_count:1,effective_trim_each_side:1,conditional_trim_guarantee:true},mc:{isolation_honest:.8,isolation_bad:.2}},
 {attack_active:1,trimmed_unweighted:null,proposed_robust:null,robustness:{available_count:0},mc:{isolation_honest:.8,isolation_bad:null}},
 {attack_active:0,trimmed_unweighted:0,proposed_robust:0,robustness:{available_count:2,byzantine_available:1,retained_count:2,effective_trim_each_side:0,conditional_trim_guarantee:false}}
 ],{trim_each_side:2,desired_action:0});
 assert.equal(diag.shared.trim_guarantee_rate,.5);assert.equal(diag.shared.trim_pass_ticks,1);
 assert.equal(diag.shared.trim_failure_ticks,1);assert.equal(diag.shared.trim_reduced_ticks,2);
 assert.equal(diag.shared.no_available_ticks,1);assert.equal(diag.shared.trust_comparable_ticks,1);
 close(diag.shared.trust_separation,.6);
 assert.equal(diag.methods.proposed_robust.attack_coverage,.5);
 assert.throws(()=>sensitivityRunDiagnostics([{trimmed_unweighted:0,proposed_robust:null}],{trim_each_side:1}),/support differs/);
});
test("P0: independent factor cells, profile-aware levels and complete planned family",()=>{
 const plan=makePlan({...payload,sensitivity_mode:"factorial",config:{...cfg,paired_exogenous_events:true}});
 assert.equal(new Set(plan.designs.map(x=>x.settings.seed)).size,32);
 assert.equal(plan.designMetadata.rank,22);
 const custom=makePlan({...payload,sensitivity_mode:"factorial",factor_ranges:{n_byzantine:[0,3]}});
 assert.deepEqual(custom.ranges.n_byzantine,[0,3]);
 for(const factor_ranges of [{n_byzantine:[0,1.1]},{n_byzantine:[2,2]},{unknown:[0,1]},{attack_intensity_multiplier:[-1,1]}])
  assert.throws(()=>makePlan({...payload,sensitivity_mode:"factorial",factor_ranges}));
 const t2=makePlan({...payload,sensitivity_mode:"factorial",config:{...cfg,trust_model:"T2"}});
 assert.ok(t2.factors.includes("t2_lambda")&&t2.factors.includes("t2_alpha"));
 assert.ok(!t2.factors.includes("trust_window_steps")&&!t2.factors.includes("forgetting_factor"));
 const out=runActionSync({...payload,sensitivity_mode:"factorial"});
 const nScopes=4*AGGREGATOR_METRICS.length+CONTROLLER_METRICS.length+PAIR_METRICS.length;
 assert.equal(out.main_effects.length,nScopes*6);assert.equal(out.interaction_effects.length,nScopes*15);
 assert.equal(out.multipleTesting.planned,nScopes*21);
 assert.ok(out.main_effects.some(e=>e.method===PAIR&&e.metric==="rmse_to_truth"));
 assert.ok(out.main_effects.every(x=>x.pRaw===null?x.pHolm===null:x.pHolm>=x.pRaw));
 assert.equal(out.sensitivityPassport.trust_model,"T1");
 const partial=assembleResult(plan,plan.tasks.slice(0,3).map(t=>runTask(plan,t)));
 assert.ok(partial.partial);assert.equal(partial.multipleTesting.tested,0);
 assert.ok(partial.main_effects.every(x=>x.pRaw===null&&x.pHolm===null));
});
test("P0: ablation controller recorded once, complete family preserved",()=>{
 const out=runActionSync({...payload,sensitivity_mode:"ablation"});
 assert.equal(out.ablation_rows.length,16);assert.equal(out.ablation_controller_rows.length,4);
 assert.equal(out.multipleTesting.planned,36);
 assert.ok(out.ablation_rows.every(x=>!Object.hasOwn(x,"detection_rate")&&!Object.hasOwn(x,"false_isolations")));
});
