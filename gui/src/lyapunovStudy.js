/**
 * Supplement to the trust experiment: a specified scalar feedback object,
 * driven by the actual decision-error traces produced by trustEngine.
 *
 * e[t+1] = (1-k) e[t] - k (decision[t]-truth) if a decision exists;
 * e[t+1] = e[t] on abstention (safe hold).
 * V(t)=e(t)^2. This is NOT a Lyapunov proof for the complete IMAS or its
 * learning/reputation dynamics. Under nonzero disturbances the origin need
 * not be an equilibrium. The scalar nominal feedback is ISS for 0<k<2.
 */
import {STABILITY_METHODS, simulateRun, validateConfig, TRUST_MODEL_VERSION} from "./trustEngine.js";
import {TRUST_METHOD_DEFINITIONS} from "./trustMethods.js";
import {defaultAttackPhases,validateAttackPhases,attackIntensityAt} from "./attackProfiles.js";
import {validatePhaseGaps} from "./phaseScheduling.js";
export {defaultAttackPhases,validateAttackPhases,attackIntensityAt} from "./attackProfiles.js";

export const LYAPUNOV_STUDY_VERSION="trust-feedback-lyapunov-2.1-four-unified-methods";
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const mean=x=>x.length?x.reduce((s,v)=>s+v,0)/x.length:null;
const sd=x=>x.length<2?null:Math.sqrt(x.reduce((s,v)=>s+(v-mean(x))**2,0)/(x.length-1));
export function validateLyapunovOptions(config,options={}){
 const c=validateConfig(config);
 const opts={
  gain:options.gain??.5,initialError:options.initialError??1,
  tolerance:options.tolerance??.1,runs:options.runs??12,
  phases:options.phases??defaultAttackPhases(c.n_steps,c.attack_start_step)
 };
 if(!finite(opts.gain)||opts.gain<=0||opts.gain>=2)throw Error("Коэффициент обратной связи должен удовлетворять 0 < k < 2");
 if(!finite(opts.initialError)||Math.abs(opts.initialError)>100)throw Error("Начальное отклонение должно лежать в пределах −100…100");
 if(!finite(opts.tolerance)||opts.tolerance<=0||opts.tolerance>100)throw Error("Допуск по состоянию должен лежать в пределах (0; 100]");
 if(!Number.isInteger(opts.runs)||opts.runs<1||opts.runs>200)throw Error("Число прогонов должно лежать в пределах 1…200");
 opts.phases=validateAttackPhases(opts.phases,c.n_steps);
 validatePhaseGaps(opts.phases,c.attack_start_step);
 return {config:c,options:opts};
}

export function feedbackTrajectory(trajectory,config,options,methods=STABILITY_METHODS,observedAttack=false){
 const {config:c,options:o}=validateLyapunovOptions(config,options);
 if(!Array.isArray(trajectory)||trajectory.length!==c.n_steps)throw Error("Неверная длина траектории доверия");
 const rho=Math.abs(1-o.gain);
 const result={};
 for(const method of methods){
  let e=o.initialError,bound=Math.abs(e),valid=0,deltaVPositive=0;
  const points=[{step:0,e,V:e*e,deltaV:null,iss_bound:bound,decision_error:null,attack_intensity:0,decision_available:false}];
  const decisionErrors=[],stateErrors=[],correctOn=[],correctOff=[];
  let maxDelta=-Infinity,maxD=0;
  for(let i=0;i<trajectory.length;i++){
   const row=trajectory[i],intensity=observedAttack?row.attack_active:attackIntensityAt(i+1,o.phases,c.n_steps);
   if(row.step!==i+1)throw Error("Нарушена последовательность тактов при оценке устойчивости");
   const decision=row[method],accepted=finite(decision),d=accepted?decision-c.desired_action:null;
   const eNext=accepted?(1-o.gain)*e-o.gain*d:e;
   const boundNext=accepted?rho*bound+o.gain*Math.abs(d):bound;
   const deltaV=eNext*eNext-e*e;
   if(accepted){
    valid++;
    decisionErrors.push(d);
    maxD=Math.max(maxD,Math.abs(d));
    if(deltaV>1e-12)deltaVPositive++;
    (intensity>0?correctOn:correctOff).push(Math.abs(d)<=c.correctness_tolerance?1:0);
   }else (intensity>0?correctOn:correctOff).push(0);
   maxDelta=Math.max(maxDelta,deltaV);
   if(Math.abs(eNext)>boundNext+1e-8)throw Error("Нарушена оценка ISS для метода "+method);
   points.push({step:i+1,e:eNext,V:eNext*eNext,deltaV,iss_bound:boundNext,
     decision_error:d,decision_available:accepted,attack_intensity:intensity});
   stateErrors.push(eNext);
   e=eNext;bound=boundNext;
  }
  // Earliest suffix entirely within the tolerance. A backward scan is O(T),
  // whereas checking a fresh slice at every tick would be O(T^2).
  let settling=-1,withinSuffix=true;
  for(let i=points.length-1;i>=1;i--){
   withinSuffix=withinSuffix&&Math.abs(points[i].e)<=o.tolerance;
   if(withinSuffix)settling=i;
  }
  const metrics={
   method,decision_coverage:valid/c.n_steps,
   decision_mae:valid?mean(decisionErrors.map(Math.abs)):null,
   decision_rmse:valid?Math.sqrt(mean(decisionErrors.map(x=>x*x))):null,
   correct_probability:(correctOn.filter(Boolean).length+correctOff.filter(Boolean).length)/c.n_steps,
   attack_on_correct:correctOn.length?mean(correctOn):null,
   attack_off_correct:correctOff.length?mean(correctOff):null,
   state_rmse:Math.sqrt(mean(stateErrors.map(x=>x*x))),
   final_abs_error:Math.abs(e),max_abs_error:Math.max(...stateErrors.map(Math.abs)),
   positive_delta_v_fraction:valid?deltaVPositive/valid:null,
   max_delta_v:maxDelta,
   settling_step:settling<0?null:settling,
   max_observed_disturbance:maxD,
   sampled_input_ultimate_radius:valid===c.n_steps?o.gain*maxD/(1-rho):null,
   sampled_iss_bound_final:bound,
   missing_decisions:c.n_steps-valid
  };
  result[method]={points,metrics};
 }
 return result;
}

function statistic(values){
 const x=values.filter(finite),m=mean(x),s=sd(x);
 return {mean:m,sd:s,ci95_half_width:s===null?null:1.96*s/Math.sqrt(x.length),n:x.length};
}

export function buildLyapunovResult(runs,config,options){
 const {config:c,options:o}=validateLyapunovOptions(config,options);
 if(!runs.length)throw Error("Для оценки необходим хотя бы один прогон");
 const evaluated=runs.map((trajectory,run)=>({run,data:feedbackTrajectory(trajectory,c,o)}));
 const summary=STABILITY_METHODS.map(method=>{
  const keys=Object.keys(evaluated[0].data[method].metrics).filter(k=>k!=="method");
  const metrics=Object.fromEntries(keys.map(k=>[k,statistic(evaluated.map(x=>x.data[method].metrics[k]))]));
  return {method,...metrics};
 });
 const comparison=[];
 for(const baseline of STABILITY_METHODS.filter(m=>m!=="proposed_robust")){
  for(const metric of ["decision_rmse","state_rmse","final_abs_error","correct_probability"]){
   const benefit=evaluated.map(x=>{
    const a=x.data[baseline].metrics[metric],b=x.data.proposed_robust.metrics[metric];
    return finite(a)&&finite(b)?(metric==="correct_probability"?b-a:a-b):null;
   });
   comparison.push({baseline,proposed:"proposed_robust",metric,benefit:statistic(benefit),paired:true});
  }
 }
 const series=Array.from({length:c.n_steps+1},(_,i)=>{
  const row={step:i,attack_intensity:i===0?0:attackIntensityAt(i,o.phases,c.n_steps)};
  for(const method of STABILITY_METHODS){
   row[method+"_V_mean"]=mean(evaluated.map(x=>x.data[method].points[i].V));
   row[method+"_e_mean"]=mean(evaluated.map(x=>x.data[method].points[i].e));
   row[method+"_decision_rmse"]=i?statistic(evaluated.map(x=>{
    const d=x.data[method].points[i].decision_error;return finite(d)?d*d:null;
   })).mean:null;
   if(finite(row[method+"_decision_rmse"]))row[method+"_decision_rmse"]=Math.sqrt(row[method+"_decision_rmse"]);
  }
  return row;
 });
 return {
  schemaVersion:3,modelVersion:TRUST_MODEL_VERSION,studyVersion:LYAPUNOV_STUDY_VERSION,
  object:"scalar_feedback_driven_by_trust_decision_errors",configuration:c,options:o,
  nominal:{rho:Math.abs(1-o.gain),nominal_asymptotically_stable:o.gain>0&&o.gain<2,
   nominal_condition:"all steps produce decisions and disturbance is identically zero; persistent abstentions prevent asymptotic convergence",
   equilibrium_requires_zero_disturbance:true,unforced_lyapunov_factor:(1-o.gain)**2},
  series,trace:evaluated[0].data,summary,comparison,
  runs:evaluated.map(x=>({run:x.run,
   metrics:Object.fromEntries(STABILITY_METHODS.map(m=>[m,x.data[m].metrics])),
   trajectory:runs[x.run],
   feedback:Object.fromEntries(STABILITY_METHODS.map(m=>[m,x.data[m].points]))
  })),
  independence:"Independent pseudo-random seeds by run index; within-run paired methods",
  limits:"Sampled bounds use observed disturbances only. Asymptotic stability of full IMAS, learned trust, and arbitrary switching attacks is NOT established."
 };
}

export function runLyapunovStudy(config,options,onProgress=()=>{}){
 const {config:c,options:o}=validateLyapunovOptions(config,options),runs=[];
 const dynamicConfig={...c,attack_schedule:o.phases,paired_exogenous_events:false};
 for(let i=0;i<o.runs;i++){
  const run=simulateRun(dynamicConfig,"dynamic",i,0,false,(step,totalSteps)=>{
   onProgress(i,o.runs,step,totalSteps);
  });
  runs.push(run.trajectory);
  onProgress(i+1,o.runs,0,c.n_steps);
 }
 return buildLyapunovResult(runs,c,o);
}

/** Self-contained, machine-readable experiment record for external reanalysis. */
export function buildLyapunovArchive(result,exportedAt=new Date().toISOString()){
 if(!result||!Array.isArray(result.runs)||!Array.isArray(result.summary)||!result.configuration||!result.options)
  throw Error("Невозможно выгрузить полный протокол без результатов расчёта");
 return {
  archiveFormat:"imas-lyapunov-research-archive",archiveVersion:1,exportedAt,
  title:"Устойчивость по Ляпунову и точность коллективных оценок",
  researchGoal:"Сопоставление точности коллективных оценок и поведения вспомогательной скалярной системы при динамических атаках",
  models:{trust:result.modelVersion,feedback:result.studyVersion},
  methods:TRUST_METHOD_DEFINITIONS,
  inputs:{trustConfiguration:result.configuration,lyapunovParameters:result.options,
   dynamicAttackPhases:result.options.phases},
  methodology:{feedback:"e[t+1]=(1-k)e[t]-k*(decision[t]-truth) for accepted decisions, otherwise e[t+1]=e[t]",
   lyapunov:"V=e^2; deltaV=V[t+1]-V[t]",
   scope:"Auxiliary scalar feedback only; no claim of full IMAS Lyapunov stability",
   missingDecisions:"Abstentions count as incorrect for unconditional accuracy"},
  results:result,
  reproducibility:{seed:result.configuration.seed,numberOfRuns:result.runs.length,
   included:"all input parameters, phase schedule, per-run raw decisions, per-run feedback trajectories, aggregated series, confidence descriptors and pairwise comparisons"}
 };
}
