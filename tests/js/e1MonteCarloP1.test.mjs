import test from "node:test";
import assert from "node:assert/strict";
import {absoluteTail,groupTelemetry,tickAnalytics,pairedRows,empiricalDistributions,convergenceRows,primaryArchive} from "../../gui/src/e1MonteCarloPanelData.js";
import {DEFAULTS,runActionSync,makePlan,runTask,assembleResult} from "../../gui/src/trustEngine.js";
import {TRUST_METHOD_IDS as M} from "../../gui/src/trustMethods.js";

test("E1 P1: fractional ES and no-acceptance semantics",()=>{
 assert.deepEqual(absoluteTail([]),{p95_abs_error:null,es95_abs_error:null,max_abs_error:null,tail_accepted_n:0});
 assert.equal(absoluteTail([1,2,3]).es95_abs_error,3);
 const a=absoluteTail(Array.from({length:25},(_,i)=>i+1));
 assert.ok(Math.abs(a.es95_abs_error-24.8)<1e-10);
});
test("E1 P1: group timing, dormant identities, cumulative unique detection",()=>{
 const g=groupTelemetry({rep:[.8,.2,.9],newScores:[.9,.1,.9],running:[true,true,false],active:[true,false,false],eligible:[true,true,false],bad:[false,true,true],isolatedAt:[null,4,null],firstAttackIsolationAt:[null,4,null],attackOpportunity:[null,3,7],step:4,robustness:{honest_available:1,byzantine_available:1}});
 assert.equal(g.rep_honest,.8);assert.equal(g.rep_bad,.2);assert.equal(g.isolation_bad,.1);assert.equal(g.bad_n,1);assert.equal(g.tp,1);assert.equal(g.eligible,1);assert.equal(g.active_bad,0);
});
test("E1 P1: tick RMSE versus run mean, conditional missing, ECDF ties and paired prefix",()=>{
 const paths=[[{step:1,truth:0,attack_intensity:0,...Object.fromEntries(M.map(m=>[m,1]))}],[{step:1,truth:0,attack_intensity:0,...Object.fromEntries(M.map(m=>[m,3]))}],[{step:1,truth:0,attack_intensity:0,...Object.fromEntries(M.map(m=>[m,null]))}]];
 const tick=tickAnalytics(paths,{correctness_tolerance:1})[0].methods[M[0]];
 assert.equal(tick.rmse,Math.sqrt(5));assert.equal(tick.bias,2);assert.equal(tick.coverage,2/3);assert.equal(tick.correct,1/3);assert.equal(tick.incorrect,1/3);assert.equal(tick.abstention,1/3);
 const rows=[2,0,1].flatMap(run=>M.map((method,i)=>({run,method,rmse_to_truth:run===1&&i===3?null:i===3?1:2})));
 const d=empiricalDistributions(rows)[0].methods[0];
 assert.deepEqual(d.ecdf,[{x:2,p:1}]);assert.equal(d.n,3);
 const p=pairedRows(rows);assert.deepEqual(p.map(r=>r.run),[0,2]);assert.equal(p[0].delta,1);
 const c=convergenceRows(rows);assert.equal(c[0].delta.ci95,null);assert.equal(c[1].delta.n,1);assert.equal(c[2].delta.n,2);assert.equal(c[2].delta.mean,1);
});
test("E1 P1: integration and primary data preserve both trust profiles",()=>{
 for(const trust_model of ["T1","T2"]){
  const cfg={...DEFAULTS,n_agents:7,n_byzantine:2,trim_each_side:2,n_steps:15,n_runs:3,attack_start_step:4,bootstrap_samples:100,trust_model};
  const r=runActionSync({action:"monte_carlo",scenario:"on_off",config:cfg}),a=r.analytical_panel;
  assert.equal(a.telemetry_complete,true);assert.equal(a.primary_archive.configuration.seed,cfg.seed);assert.equal(a.primary_archive.scenario,"on_off");assert.equal(a.ticks.length,15);assert.equal(a.primary_archive.runs.length,3);assert.equal(a.paired_rmse.length,3);
  assert.equal(a.ticks[0].isolation.tpr.mean,null);assert.equal(a.ticks.at(-1).run_count,3);
  for(const x of a.primary_archive.runs)for(const k of a.primary_archive.fields)assert.equal(x.columns[k].length,15);
  for(const t of a.ticks)for(const m of M){const s=t.methods[m];assert.ok(Math.abs(s.correct+s.incorrect+s.abstention-1)<1e-12);assert.ok(s.n<=3);}
  assert.ok(Math.abs(a.convergence.at(-1).delta.mean-r.bootstrap_comparisons[0].benefit_mean)<1e-12);
  for(const m of M){const s=r.summary.find(v=>v.method===m);assert.ok(Number.isFinite(s.p95_abs_error_mean));assert.ok(s.es95_abs_error_mean>=s.p95_abs_error_mean-1e-10);}
  const final=a.ticks.at(-1);assert.ok(Math.abs(final.isolation.tpr.mean-r.monte_carlo_audit.shared_summary.detection_rate.mean)<1e-12);assert.ok(Math.abs(final.isolation.fpr.mean-r.monte_carlo_audit.shared_summary.false_honest_rate.mean)<1e-12);
 }
});
test("E1 P1: partial series keeps actual run IDs and null confidence intervals",()=>{
 const cfg={...DEFAULTS,n_agents:7,n_byzantine:2,trim_each_side:2,n_steps:12,n_runs:3,attack_start_step:4,bootstrap_samples:100};
 const p=makePlan({action:"monte_carlo",scenario:"static_bias",config:cfg}),out=assembleResult(p,[runTask(p,p.tasks[2])]);
 assert.equal(out.partial,true);assert.equal(out.analytical_panel.primary_archive.runs[0].run,2);assert.equal(out.analytical_panel.convergence[0].run,2);assert.equal(out.analytical_panel.convergence[0].delta.ci95,null);assert.equal(out.trajectory_statistics[0][M[0]+"_mean_ci95"],null);
});
