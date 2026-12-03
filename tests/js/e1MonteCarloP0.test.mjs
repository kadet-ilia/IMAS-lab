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
 assert.deepEqual(out.attack_phases,[{start:2,end:2,intensity:2}]);assert.equal(out.phases[1].methods[0].metrics.rmse.n,0);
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
