import test from "node:test";
import assert from "node:assert/strict";
import {formatE1Effect,monteCarloAudit,summarizeSample} from "../../gui/src/e1MonteCarlo.js";
import {planE1PairedRMSE} from "../../gui/src/monteCarloPlanning.js";
import {runActionSync,bootstrapComparisons,DEFAULTS} from "../../gui/src/trustEngine.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";

test("E1 P0 preserves null and microscopic effects; prospective paired planning",()=>{
 assert.equal(formatE1Effect(null),"—");assert.notEqual(formatE1Effect(1.33e-5),"0");
 assert.equal(summarizeSample([.1]).ci95,null);assert.equal(summarizeSample([null]).n,0);
 const p=planE1PairedRMSE({pilotSD:.00015,targetHalfWidth:.00003,minimumEffect:.00005});
 assert.equal(p.requiredRunsForPrecision,97);assert.ok(p.recommendedRuns>=p.requiredPairsForComparison);
 assert.throws(()=>planE1PairedRMSE({pilotSD:0,targetHalfWidth:.1,minimumEffect:.1}));
});
test("E1 P0 actual phases, common controller, outcomes and null for empty accepted set",()=>{
 const c={n_runs:1,n_steps:3,correctness_tolerance:.1,trust_model:"T1"};
 const path=[{step:1,truth:0,attack_intensity:0},{step:2,truth:0,attack_intensity:2},{step:3,truth:0,attack_intensity:0}].map(s=>({...s,robustness:{conditional_trim_guarantee:s.step===1?null:s.step===2},...Object.fromEntries(TRUST_METHOD_IDS.map(m=>[m,null]))}));
 const rows=TRUST_METHOD_IDS.map(method=>({method,run:0,probability_correct:0,abstention_probability:1,decision_coverage:0,accuracy_accepted:null}));
 const out=monteCarloAudit(rows,[path],c,false);
 assert.deepEqual(out.attack_phases,[{start:2,end:2,intensity:2,intensity_min:2,intensity_max:2}]);assert.equal(out.phases[1].methods[0].metrics.rmse.n,0);
 assert.equal(out.robustness.guaranteed,1);assert.equal(out.robustness.unavailable,1);assert.equal(out.shared_runs.length,1);
 assert.throws(()=>monteCarloAudit([...rows,rows[0]],[path],c,false));
});
test("E1 P0 primary contrast, paired counts, incomplete and single-run guards",()=>{
 const rows=[0,1,2].flatMap(run=>TRUST_METHOD_IDS.map((method,i)=>({run,method,rmse_to_truth:i===3?.1+run*.01:.10001+run*.01})));
 const c={...DEFAULTS,bootstrap_samples:100};
 const all=bootstrapComparisons(rows,c);
 assert.equal(all.length,12);assert.equal(all[0].baseline,"trimmed_unweighted");assert.equal(all[0].primary,true);assert.equal(all[0].n_pairs,3);assert.ok(all[0].benefit_mean>0);
 assert.equal(bootstrapComparisons(rows,c,true)[0].p_value,null);
 const one=bootstrapComparisons(rows.filter(r=>r.run===0),c)[0];
 assert.equal(one.benefit_ci_low,null);assert.equal(one.p_value,null);
});

test("E1 P0 full Monte-Carlo integration for T1 and T2; all outcome partitions",()=>{
 for(const trust_model of ["T1","T2"]){
  const cfg={...DEFAULTS,n_agents:7,n_byzantine:2,trim_each_side:2,n_steps:20,n_runs:3,attack_start_step:5,bootstrap_samples:100,trust_model};
  const out=runActionSync({action:"monte_carlo",scenario:"static_bias",config:cfg});
  assert.equal(out.completed_runs,3);assert.equal(out.monte_carlo_audit.shared_runs.length,3);assert.equal(out.summary.length,4);
  assert.equal(out.bootstrap_comparisons[0].n_pairs,3);assert.equal(out.monte_carlo_audit.attack_phases[0].start,5);
  for(const r of out.summary)assert.ok(Math.abs(r.probability_correct_mean+r.probability_incorrect_mean+r.abstention_probability_mean-1)<1e-10);
 }
});
test("E1 P0 dynamic ramp: actual positive phase starts after zero endpoint and is not split per tick",()=>{
 const cfg={...DEFAULTS,n_agents:7,n_byzantine:2,trim_each_side:2,n_steps:12,n_runs:2,attack_start_step:3,bootstrap_samples:100,
  attack_schedule:[{start:1,intensity:0},{start:3,intensity:0,endIntensity:2,profile:"linear"},{start:9,intensity:0}]};
 const out=runActionSync({action:"monte_carlo",scenario:"dynamic",config:cfg});
 const phases=out.monte_carlo_audit.attack_phases;
 assert.equal(phases.length,1);assert.equal(phases[0].start,4);assert.equal(phases[0].end,8);
 assert.equal(phases[0].intensity,null);assert.ok(Math.abs(phases[0].intensity_min-.4)<1e-10);assert.equal(phases[0].intensity_max,2);
 assert.equal(out.trajectory_statistics[2].attack_intensity,0);
 assert.equal(out.trajectory_statistics[7].attack_intensity,2);
});
