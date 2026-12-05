import test from "node:test";
import assert from "node:assert/strict";
import {TRUST_METHOD_IDS,TRUST_METHOD_DEFINITIONS,assertAllTrustMethods} from "../../gui/src/trustMethods.js";
import {METHODS,STABILITY_METHODS,aggregateProposals,trimmedWeightedMean,eigenTrust,validateConfig,simulateRun,runActionSync} from "../../gui/src/trustEngine.js";


 // Independent expected response registry: do not derive expected keys from
 // the implementation's own catalog, which would mask accidental omissions.
function assertFactorialContract(result,network,profile){
 const agg=["rmse_to_truth","mae_to_truth","bias","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
 const controller=["detection_rate","false_honest_rate","mean_detection_delay_steps","preserved_functionality","trust_separation","trust_honest","trust_bad","trim_guarantee_rate","trim_effective_mean","trim_reduced_rate","right_censored_count","trust_comparable_ticks","trim_evaluable_ticks","no_available_ticks",...(network?["delivery_ratio"]:[])];
 const pair=["rmse_to_truth","mae_to_truth","probability_correct","decision_coverage","attack_rmse","attack_coverage"];
 const factors=["n_byzantine","isolation_threshold",...(profile==="T2"?["t2_lambda","t2_alpha"]:["trust_window_steps","forgetting_factor"]),"attack_intensity_multiplier","honest_noise_sigma"];
 assert.deepEqual(result.factors,factors);
 const scopes=[...TRUST_METHOD_IDS.map(method=>[method,agg]),["shared_controller",controller],["m3_minus_m4",pair]];
 const responseCount=network?49:48,expectedMain=[],expectedPair=[];
 const key=(method,metric,indices)=>JSON.stringify([method,metric,indices]);
 for(const [method,metrics] of scopes)for(const metric of metrics)for(let i=0;i<6;i++){
  expectedMain.push(key(method,metric,[i]));
  for(let j=i+1;j<6;j++)expectedPair.push(key(method,metric,[i,j]));
 }
 assert.equal(result.factorialUncertainty.expectedMainEffects,responseCount*6);
 assert.equal(result.main_effects.length,responseCount*6);
 assert.equal(result.interaction_effects.length,responseCount*15);
 assert.equal(result.multipleTesting.planned,responseCount*21);
 assert.deepEqual(result.main_effects.map(e=>key(e.method,e.metric,[e.factorIndex])).sort(),expectedMain.sort());
 assert.deepEqual(result.interaction_effects.map(e=>key(e.method,e.metric,e.factorIndices)).sort(),expectedPair.sort());
 for(const e of result.main_effects)assert.equal(e.factor,factors[e.factorIndex]);
 for(const e of result.interaction_effects)assert.deepEqual(e.factors,e.factorIndices.map(i=>factors[i]));
 assertAllTrustMethods(result.main_effects.filter(x=>x.metric==="probability_correct"&&x.factorIndex===0&&TRUST_METHOD_IDS.includes(x.method)));
}

test("all trust experiment modes use the same four immutable IDs",()=>{
 assert.deepEqual(METHODS,TRUST_METHOD_IDS);
 assert.equal(STABILITY_METHODS,METHODS);
 assert.equal(new Set(TRUST_METHOD_DEFINITIONS.map(m=>m.label)).size,4);
 assert.equal(TRUST_METHOD_DEFINITIONS.length,4);
});
test("each of the four mathematical estimator definitions is independently reproducible",()=>{
 const c=validateConfig({n_agents:5,n_byzantine:0,trim_each_side:1,clip_radius:100,
  safe_action_min:-100,safe_action_max:100,minimum_weight:0});
 const x=[0,1,2,3,100],w=[1,2,3,4,5];
 const values=aggregateProposals(x,w,[true,true,true,true,true],c);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,`${a} != ${b}`);
 near(values.arithmetic_mean,106/5);
 near(values.trust_weighted_mean,520/15);
 near(values.trimmed_unweighted,2);
 near(values.proposed_robust,20/9);
 assert.equal(assertAllTrustMethods(METHODS.map(method=>({method}))),true);
});
test("common trimming, safe projection, and missing observations have explicit rules",()=>{
 const c=validateConfig({n_agents:5,n_byzantine:0,trim_each_side:1,clip_radius:1,
  safe_action_min:-2,safe_action_max:2});
 const x=[1,1,1,1,100];
 const weighted=aggregateProposals(x,[1,1,1,1,1],[true,true,true,true,false],c);
 assert.equal(weighted.trimmed_unweighted,1);
 assert.equal(weighted.proposed_robust,1);
 const none=aggregateProposals(x,[1,1,1,1,1],[false,false,false,false,false],c);
 assert.deepEqual(Object.keys(none),METHODS);
 assert.ok(METHODS.every(id=>none[id]===null));
 assert.throws(()=>trimmedWeightedMean([1,2],[1],0),/одинаковой длины/);
 assert.throws(()=>trimmedWeightedMean([1,2],[1,NaN],0),/конечных/);
 assert.throws(()=>trimmedWeightedMean([1,2],[1,1],-1),/неотрицательным/);
});
test("no-adversary detection is undefined, not the false numerical assertion zero",()=>{
 const result=simulateRun({n_agents:7,n_byzantine:0,n_steps:12,attack_start_step:2,
  trim_each_side:1,seed:815},"static_bias",0,0,true);
 assert.equal(result.result.summary.first_attack_step,2);
 assert.equal(result.result.summary.detection_rate,null);
 assert.equal(result.result.summary.mean_detection_time,null);
 assert.ok(result.rows.every(r=>r.detection_rate===null));
});
test("dynamic attack detection uses actual onset rather than sidebar phase gap",()=>{
 const config={n_agents:7,n_byzantine:1,n_steps:12,attack_start_step:2,
  trim_each_side:1,seed:915,attack_schedule:[
   {start:1,intensity:0,profile:"constant"},
   {start:7,intensity:1,profile:"constant"}]};
 const result=simulateRun(config,"dynamic",0,0,true);
 assert.equal(result.result.summary.first_attack_step,7);
 assert.ok(result.result.series.slice(0,6).every(t=>t.attack_intensity===0));
 const silent=simulateRun({...config,attack_schedule:[{start:1,intensity:0}]},"dynamic",0,0,true);
 assert.equal(silent.result.summary.first_attack_step,null);
 assert.equal(silent.result.summary.detection_rate,null);
});
test("Monte Carlo, single run, sensitivity and factorial all expose four methods",()=>{
 const c={n_agents:7,n_byzantine:1,n_steps:8,attack_start_step:2,trim_each_side:1,
  n_runs:2,n_sensitivity_runs:1,factorial_runs_per_point:1,bootstrap_samples:100,seed:999};
 const trace=runActionSync({action:"trace",config:c});
 assertAllTrustMethods(trace.metrics);
 const mc=runActionSync({action:"monte_carlo",config:c});
 assertAllTrustMethods(mc.summary);
 assert.equal(mc.runs.length,2*4);
 assert.equal(mc.distributions.filter(x=>x.metric==="rmse_to_truth").length,4);
 assert.equal(mc.bootstrap_comparisons.length,12);
 const one=runActionSync({action:"sensitivity",sensitivity_mode:"one_factor",config:c,f_values:[0,1]});
 assertAllTrustMethods(one.sensitivity.filter(x=>x.n_byzantine===1));
 const ablation=runActionSync({action:"sensitivity",sensitivity_mode:"ablation",config:c});
 assert.equal(ablation.ablation_rows.length,4*4);
 const factorial=runActionSync({action:"sensitivity",sensitivity_mode:"factorial",config:c});
 assertFactorialContract(factorial,false,"T1");
});

test("regularized EigenTrust stationary distribution has a bounded fixed-point residual",()=>{
 const direct=[[.9,.7,.6],[.65,.9,.78],[.74,.55,.9]],d=.97;
 const p=eigenTrust(direct,[true,true,true],d);
 const pi=p.map(x=>x/p.reduce((a,b)=>a+b,0));
 const C=direct.map(row=>{
  const w=row.map(x=>Math.max(0,x-.5)),sum=w.reduce((a,b)=>a+b,0);
  return w.map(x=>sum?x/sum:1/row.length);
 });
 const next=pi.map((_,j)=>(1-d)/3+d*pi.reduce((t,x,i)=>t+x*C[i][j],0));
 assert.ok(next.reduce((total,x,j)=>total+Math.abs(x-pi[j]),0)<1e-9);
 assert.ok(pi.every(x=>x>0&&x<1));
});

test("Factorial contract preserves T2 and adds delivery response only to the shared network controller",()=>{
 const config={n_agents:7,n_byzantine:1,n_steps:8,attack_start_step:2,trim_each_side:1,
  n_runs:2,n_sensitivity_runs:1,factorial_runs_per_point:1,factorial_max_points:32,bootstrap_samples:100,seed:999,
  trust_model:"T2",network_enabled:true,network_topology:"complete"};
 const result=runActionSync({action:"sensitivity",sensitivity_mode:"factorial",config});
 assertFactorialContract(result,true,"T2");
});
