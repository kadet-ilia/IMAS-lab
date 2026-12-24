import {DEFAULTS,runActionSync,TRUST_MODEL_VERSION} from "../../gui/src/trustEngine.js";
// Fixed exploratory numerical regression, not an externally preregistered
// acceptance study. Same seeds across b=2 and b=4 intentionally allow matching.
const config={...DEFAULTS,seed:20261203,n_agents:21,n_byzantine:4,n_steps:100,n_runs:32,attack_start_step:20,bootstrap_samples:300,correctness_tolerance:.1,trust_model:"T1",isolation_enabled:true,on_off_period:10,on_off_attack_steps:4};
const protocol={pilotRuns:8,confirmRuns:32,confirmSeed:20261204,margin:.01,minCoverage:1,hypothesis:"superiority",declaredFresh:false,expectedEffect:.02,power:.8};
const output={modelVersion:TRUST_MODEL_VERSION,configuration:config,protocol,scenario:"on_off",scope:"exploratory regression; matched seed across trim levels; no external validation",campaigns:[]};
for(const trim_each_side of [2,4]){
 const r=runActionSync({action:"e1_campaign",scenario:"on_off",config:{...config,trim_each_side},protocol});
 if(!r.integrity.valid||r.integrity.checked_tasks!==264||r.integrity.checked_ticks!==26400||r.theorem.violations!==0||r.primary.status!=="inconclusive")throw Error("E1 campaign regression failed b="+trim_each_side);
 if(trim_each_side===4&&r.theorem.checked!==26400)throw Error("Full theorem premise regression failed");
 output.campaigns.push({trim_each_side,integrity:r.integrity,primary:{...r.primary,pairs:undefined},pilot:{n:r.pilot.paired_rmse.length,sd:r.pilot.sd,planning:r.pilot.planning},arms:r.arms.map(a=>({arm:a.id,R:a.completed,m3:a.summary.find(m=>m.method==="trimmed_unweighted").metrics.rmse_to_truth.mean,m4:a.summary.find(m=>m.method==="proposed_robust").metrics.rmse_to_truth.mean,pCorrect:a.summary[3].metrics.probability_correct.mean,coverage:a.summary[3].metrics.decision_coverage.mean,ES95:a.summary[3].metrics.es95_abs_error.mean,tpr:a.summary[3].metrics.detection_rate.mean,fpr:a.summary[3].metrics.false_honest_rate.mean,anyWrong:a.summary[3].metrics.any_wrong.mean,tailReliable:a.summary[3].metrics.tail_with_ten.mean,survival:{n:a.survival.n,events:a.survival.events,censored:a.survival.censored,median:a.survival.median,common_horizon:a.survival.common_horizon},theorem:a.theorem})),operator:r.operator_contrasts.filter(a=>a.arm===r.protocol.primaryArm).map(({pairs,...a})=>a),interactions:r.operator_interactions.filter(a=>a.arm===r.protocol.primaryArm).map(({pairs,...a})=>a),theorem:r.theorem,acceptance:r.acceptance});
}
console.log(JSON.stringify(output,null,2));
