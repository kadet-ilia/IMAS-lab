// P0 scientific integrity: diagnostics, not a certificate of safe operation.
export const AUDIT_SCHEMA="e2-a4-integrity-1";
const integer=Number.isInteger, finite=Number.isFinite;
export const verifiedLedger=(v,requireP2=false)=>v?.status==="reconciled"&&v.timingErrors===0&&v.releaseErrors===0&&v.labelUseErrors===0&&v.legacyAudit?.status!=="failed"&&((requireP2||v.p2Audit)?v.p2Audit?.status==="verified":true);
export function windowFingerprint(ids){
 let h=2166136261;
 for(const t of ids)h=Math.imul(h^(t>>>0),16777619)>>>0;
 return {n:ids.length,first:ids[0]??null,last:ids.at(-1)??null,hash:h};
}
const sameWindow=(a,b)=>a&&b&&["n","first","last","hash"].every(k=>a[k]===b[k]);
// Independently reconstruct FIFO identities from classes and release schedule.
// Historical IDs are negative and separate for each class.
export function auditP2(c,r){
 const errors=[],missing=[],ev=r.events??[],n=c.steps,W=c.dynWindow??60,D=Math.max(1,c.delay??0),stride=c.updateEvery;
 let checks=0;
 const check=(ok,code,t)=>{checks++;if(!ok)errors.push({code,t});};
 if(!integer(n)||n<1||ev.length!==n||!integer(W)||W<1||!integer(stride)||stride<1)return {status:"unavailable",checks,errors,missing:["invalid_plan_or_events"]};
 const history=[0,1].map(()=>Array.from({length:2*W},(_,i)=>i-2*W));
 let released=0,ui=0,ti=0,phase="nominal",trainStart=null,attempt=0;
 const updates=Array.isArray(r.updates)?r.updates:[],transitions=Array.isArray(r.transitions)?r.transitions:[],gates=Array.isArray(r.gates)?r.gates:[];
 if(!Array.isArray(r.updates)||!Array.isArray(r.transitions)||!Array.isArray(r.gates))missing.push("update_transition_gate_log");
 const alarms=Array.isArray(r.alarms)?r.alarms:[];if(!Array.isArray(r.alarms))missing.push("alarms_log");
 const allowed={nominal:["train","exhausted"],admitted:["train","exhausted"],train:["validate"],validate:["admitted","train","exhausted"],exhausted:[]};
 const seenGates=new Set();
 for(let t=0;t<n;t++){
  const e=ev[t];
  if(!e){errors.push({code:"missing_event",t});continue;}
  check(e.t===t&&(e.x===0||e.x===1),"event_identity",t);
  check(e.reveal===t+D,"release_time",t);
  while(released<=t-D){
   const z=ev[released];if(!z||!history[z.x]){errors.push({code:"invalid_released_class",t});break;}
   history[z.x].push(released++);history[z.x].shift();
  }
  check(e.released===Math.max(0,t-D+1),"exact_released_count",t);
  while(ti<transitions.length&&transitions[ti].t===t){
   const tr=transitions[ti++];
   check(allowed[phase]?.includes(tr.phase),"phase_transition",t);
   if(tr.reason==="alarm")check(alarms.some(a=>a.t===t&&finite(a.score)&&finite(a.threshold)&&a.score>a.threshold),"withdrawal_alarm",t);
   if(tr.phase==="train")trainStart=t;
   if(tr.phase==="validate"){
    attempt++;
    check(tr.attempt===attempt&&integer(trainStart)&&t%stride===0&&history.every(h=>h.slice(-W).every(v=>v>trainStart)),"post_alarm_training",t);
   }
   if(phase==="validate")check(gates.some(g=>g.at===t&&g.attempt===tr.attempt&&g.accepted===(tr.phase==="admitted")),"transition_without_matching_gate",t);
   check(tr.attempt===attempt,"attempt_number",t);
   phase=tr.phase;
  }
  check(e.phase===phase,"phase_event_mismatch",t);
  check(phase==="nominal"||phase==="admitted"||e.actions?.[3]===2,"automatic_action_while_revoked",t);
  if(t%stride===0){
   const u=updates[ui++];
   if(!u){missing.push("update_at_"+t);continue;}
   check(u.t===t&&u.released===e.released&&u.phase===phase,"update_identity",t);
   check(u.fitLast===Math.max(...history.map(h=>h.at(-1))),"fit_last",t);
   if(!Array.isArray(u.fitInput)||u.fitInput.length!==2)missing.push("fit_input_at_"+t);
   else for(let x=0;x<2;x++){
    check(sameWindow(u.fitInput[x]?.uniform,windowFingerprint(history[x].slice(-W))),"uniform_fit_input",t);
    check(sameWindow(u.fitInput[x]?.ew,windowFingerprint(history[x])),"ew_fit_input",t);
   }
   for(const k of ["uniformESS","ewESS"])check(Array.isArray(u[k])&&u[k].length===2&&u[k].every(v=>finite(v)&&Math.abs(v-W)<=1e-7*Math.max(1,W)),"matched_ess",t);
  }
  if(e.actions?.length===4&&e.riskViolation?.length===4&&e.totalLosses?.length===4){
   const p=e.oraclePosterior;
   check(p===null||finite(p)&&p>=0&&p<=1,"oracle_posterior_range",t);
   for(let j=0;j<4;j++){
    const a=e.actions[j],expected=a===2?c.c:a===0?c.b*e.x:e.x?c.d:c.f;
    check([0,1,2].includes(a)&&finite(e.totalLosses[j])&&Math.abs(e.totalLosses[j]-expected)<=1e-9*Math.max(1,Math.abs(expected)),"request_cost",t);
    const v=a===2?0:p===null?null:+((a===0?c.b*p:c.f+(c.d-c.f)*p)>c.c+1e-10);
    check(e.riskViolation[j]===v,"oracle_violation",t);
   }
  }else missing.push("request_fields_at_"+t);
 }
 check(ui===updates.length,"update_count",n);
 for(const a of alarms)check(integer(a.t)&&a.t>=0&&a.t<n&&a.t%stride===0&&transitions.some(tr=>tr.t===a.t&&tr.reason==="alarm"),"alarm_without_withdrawal",a.t);
 check(ti===transitions.length,"transition_order_or_range",n);
 for(const g of gates){
  const at=g.at,fit=g.fitAt,times=g.times;
  check(integer(at)&&at>=0&&at<n&&integer(fit)&&fit>=0&&fit<at&&fit%stride===0,"gate_clock",at);
  const m=g.metrics,b=g.bound,level=c.alpha/(4*(c.dynGateAttempts??2)),h=n=>Math.sqrt(Math.log(1/level)/(2*n)),close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));
  if(m&&b&&integer(m.n)&&m.n>0&&integer(m.n0)&&integer(m.n1)&&m.n0+m.n1===m.n){
   check(m.n===(c.dynGateN??100)&&close(g.level,level)&&close(b.loss,m.loss+Math.max(c.b,c.f,c.d,c.c)*h(m.n))&&close(b.coverage,Math.max(0,m.coverage-h(m.n)))&&(m.n1?close(b.fn,Math.min(1,m.fn+h(m.n1))):b.fn===null)&&(m.n0?close(b.fp,Math.min(1,m.fp+h(m.n0))):b.fp===null),"gate_bound_arithmetic",at);
   check(g.accepted===(b.loss<=c.dynRiskMax&&b.coverage>=c.dynCoverageMin&&b.fn!==null&&b.fn<=c.dynFNMax&&b.fp!==null&&b.fp<=c.dynFPMax),"gate_acceptance_rule",at);
  }else missing.push("gate_metrics_at_"+at);
  const k=JSON.stringify([g.attempt,fit]);check(!seenGates.has(k),"duplicate_gate",at);seenGates.add(k);
  check(transitions.some(tr=>tr.t===fit&&tr.phase==="validate"&&tr.attempt===g.attempt),"gate_without_fit",at);
  check(transitions.some(tr=>tr.t===at&&tr.attempt===g.attempt&&(g.accepted===true?tr.phase==="admitted":["train","exhausted"].includes(tr.phase))),"gate_without_transition",at);
  check(Array.isArray(times)&&times.length===(c.dynGateN??100)&&new Set(times).size===times.length&&times.every((t,i)=>integer(t)&&t>fit&&t<at&&ev[t]?.reveal<=at&&(i===0||t===times[i-1]+1)),"gate_holdout",at);
  if(Array.isArray(times)&&times.length)check(times[0]===fit+1&&ev[times.at(-1)]?.reveal===at,"gate_first_fresh_block",at);
  if(Array.isArray(g.gateActions)&&Array.isArray(times)&&times.length&&g.gateActions.length===times.length&&g.gateActions.every(a=>[0,1,2].includes(a))&&times.every(t=>ev[t]?.x===0||ev[t]?.x===1)&&m){
   const n=times.length,n1=times.reduce((s,t)=>s+ev[t].x,0),n0=n-n1,miss=times.filter((t,i)=>ev[t].x===1&&g.gateActions[i]===0).length,fp=times.filter((t,i)=>ev[t].x===0&&g.gateActions[i]===1).length;
   const L=times.reduce((s,t,i)=>{const a=g.gateActions[i],x=ev[t].x;return s+(a===2?c.c:a===0?c.b*x:x?c.d:c.f);},0)/n;
   check(m.n===n&&m.n0===n0&&m.n1===n1&&close(m.loss,L)&&close(m.coverage,g.gateActions.filter(a=>a!==2).length/n)&&close(m.miss,miss/n)&&close(m.false,fp/n)&&(n1?close(m.fn,miss/n1):m.fn===null)&&(n0?close(m.fp,fp/n0):m.fp===null),"gate_primary_action_metrics",at);
  }else missing.push("gate_action_ledger_at_"+at);
 }
 return {status:errors.length?"failed":missing.length?"partial":"verified",checks,errors,missing,scope:"logged_fifo_fit_fingerprints_release_phase_gate_and_oracle_metric_checks_not_proof_of_policy_execution",operationalApproval:false};
}
export function parameterManifest(c){
 if(c.experiment!=="scenarioP2"){
  const direct={
   adaptive:["steps","window","updateEvery","delay","changeAt","shift","seed","prior","groups","u","rho","rhoScale","drop","alpha","family","b","f","d","c"],
   sequential:["steps","rounds","waitCost","seed","prior","groups","u","rho","rhoScale","alpha","family","m","b","f","d","c"],
   optimal:["steps","queryBudget","queryCost","safetyRisk","seed","prior","groups","u","rho","rhoScale","alpha","family","m","b","f","d","c"],
   weighted:["steps","window","shortWindow","updateEvery","delay","changeAt","shift","seed","prior","groups","u","rho","rhoScale","drop","alpha","family","b","f","d","c","adaptiveReps","alarmAlpha","adaptiveWindowMode",...(c.adaptiveWindowMode==="detectors"?["detectorNullRuns","detectorRunCap","detectorHazard","detectorSlack","detectorStress","adaptiveMinN","adaptiveTargetRadius","adaptiveDriftTV","detectorGateN","detectorMinGain"]:["forgetting",...(c.adaptiveWindowMode==="multiscale"?["adaptiveScales"]:[])])],
   monitor:["steps","delay","shift","changeAt","monitorReps","monitorRef","monitorMin","monitorStress","monitorDependence","monitorAuditMode","monitorRecovery","monitorRecoveryGuard","alarmAlpha"],
   admission:["steps","delay","shift","changeAt","admissionTrain","admissionValidation","admissionAttempts","admissionAudit"],
   regroup:["steps","delay","changeAt","shift","structSearch","structGate","structPeriod","structBlock","structReps"],
   pomdp:["pomdpAmbiguity","pomdpHorizon","pomdpAgents","pomdpRepeat","prior","p01","p10","waitCost","safetyRisk","b","f","d","c"],
   robustVOI:["voiSources","voiTime","voiUnits","voiTV","voiShift","voiReps","voiGlobal","queryBudget","prior","b","f","d","c"]
  };
  const model=["pomdp","robustVOI"].includes(c.experiment),inactive=c.experiment==="pomdp"?["groups","u","rho","rhoScale","m","alpha","family","drop","seed","steps"]:["sequential","optimal"].includes(c.experiment)?["drop"]:c.experiment==="regroup"&&c.structGate==="pareto_safe"?["structHysteresis","structAuditDisagree","structEconomyDrift","m"]:c.experiment==="regroup"?["m"]:[];
  const analysisOnly=model?(c.experiment==="robustVOI"?["steps"]:[]):["dynBlockSize","dynRecoveryWindow","dynRiskMax","dynCoverageMin","dynFNMax","dynFPMax"];
  // Some recovery thresholds also control policy admission in advanced kernels;
  // do not classify them as analysis-only without reviewing those kernels.
  const safeAnalysisOnly=analysisOnly.filter(k=>!["admission","regroup","monitor"].includes(c.experiment)||["dynBlockSize","dynRecoveryWindow"].includes(k));
  const active=(direct[c.experiment]??[]).filter(k=>Object.hasOwn(c,k)&&!inactive.includes(k)&&!safeAnalysisOnly.includes(k));return {status:"partial",active,inactive,analysisOnly:safeAnalysisOnly,unreviewed:Object.keys(c).filter(k=>!active.includes(k)&&!inactive.includes(k)&&!safeAnalysisOnly.includes(k)&&k!=="experiment"),scope:"legacy_direct_dependencies_and_known_inactive_fields_conditional_branches_not_exhaustively_reviewed"};
 }
 const shifted=c.shift>0&&c.dynScenario!=="stationary";
 const conditional={dynPeriod:shifted&&c.dynScenario==="periodic",dynSwitchProbability:shifted&&c.dynScenario==="markov",dynCompound:shifted&&c.dynScenario!=="variance",changeAt:shifted,shift:c.dynScenario!=="stationary"};
 const active=["steps","delay","updateEvery","dynScenario","dynWindow","dynP2Reps","dynGateN","dynGateAttempts","prior","drop","alpha","alarmAlpha","seed","family","groups","u","rho","rhoScale","b","f","d","c","dynRiskMax","dynCoverageMin","dynFNMax","dynFPMax",...Object.keys(conditional).filter(k=>conditional[k])];
 const inactive=Object.keys(conditional).filter(k=>!conditional[k]),analysisOnly=["dynBlockSize","dynRecoveryWindow","dynViolationMax"];
 return {status:"reviewed_p2_parameters_only",active,inactive,analysisOnly,unreviewed:Object.keys(c).filter(k=>!active.includes(k)&&!inactive.includes(k)&&!analysisOnly.includes(k)&&k!=="experiment"),scope:"conditional_activity_for_planned_p2_series_not_all_legacy_kernels"};
}

 // Scope-limited audit of actual legacy journals. Missing instrumentation is
 // explicitly partial; no assertion about every internal label read.
export function auditLegacy(c,r){
 const errors=[],missing=[],ev=r.events??[],D=Math.max(1,c.delay??0);
 let checks=0;
 const check=(ok,code,t)=>{checks++;if(!ok)errors.push({code,t});};
 const hasReleaseCount=["adaptive","weighted","monitor","regroup"].includes(c.experiment)&&!(c.experiment==="regroup"&&c.structGate==="pareto_safe");
 for(const e of ev){
  if(hasReleaseCount){
   if(integer(e.released))check(e.released===Math.max(0,e.t-D+1),"pending_release_count",e.t);
   else missing.push("pending_release_count_at_"+e.t);
  }
  if(integer(e.reveal))check(e.reveal===e.t+D,"scheduled_reveal",e.t);
  else if(e.audited===true||e.auditRequested===true)check(false,"missing_audited_reveal",e.t);
  if(c.experiment==="regroup"&&integer(e.fitLast))check(e.fitLast<0||e.fitLast<=e.t-D,"regroup_fit_time",e.t);
 }
 if(c.experiment==="adaptive"||c.experiment==="weighted"&&c.adaptiveWindowMode!=="detectors"){
  if(Array.isArray(r.calibrationUpdates)&&integer(c.window)&&c.window>0&&integer(c.updateEvery)&&c.updateEvery>0){
   const history=[0,1].map(()=>Array.from({length:c.window},(_,i)=>i-c.window));let j=0;
   for(let t=0;t<ev.length;t++){
    if(t>=D){const e=ev[t-D];if(history[e.x]){history[e.x].push(e.t);history[e.x].shift();}}
    if(t%c.updateEvery===0){const u=r.calibrationUpdates[j++];check(u?.t===t&&u?.released===Math.max(0,t-D+1)&&Array.isArray(u.history)&&u.history.length===2&&history.every((h,x)=>sameWindow(u.history[x],windowFingerprint(h))),"legacy_fifo_window",t);
     if(c.experiment==="weighted")check(Array.isArray(u?.short)&&u.short.length===2&&history.every((h,x)=>sameWindow(u.short[x],windowFingerprint(h.slice(-c.shortWindow)))),"legacy_short_window",t);
    }
   }check(j===r.calibrationUpdates.length,"legacy_update_count",ev.length);
  }else missing.push("legacy_calibration_window_provenance");
 }
 const cost=(a,x)=>a===2?c.c:a===0?c.b*x:x?c.d:c.f;
 const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));
 if(c.experiment==="sequential")for(const e of ev){
  if(!Array.isArray(e.stages)||!Array.isArray(e.terminalStage)){missing.push("sequential_stage_trace");break;}
  const j=e.stages.findIndex(a=>a!==2),stop=j<0?c.rounds-1:j,indices=[0,c.rounds-1,stop];
  check(e.stages.length===c.rounds&&e.stages.every(a=>[0,1,2].includes(a))&&JSON.stringify(e.terminalStage)===JSON.stringify(indices)&&indices.every((v,k)=>e.actions[k]===e.stages[v]&&near(e.totalLosses[k],cost(e.actions[k],e.x)+c.waitCost*v)),"sequential_terminal_stage",e.t);
 }
 if(c.experiment==="optimal")for(const e of ev){
  if(!Array.isArray(e.queryHistory)){missing.push("optimal_query_trace");break;}
  check(e.queryHistory.length===3&&e.queryHistory[0].length===0&&e.queryHistory.every((q,j)=>Array.isArray(q)&&q.length<=c.queryBudget&&q.every(g=>integer(g)&&g>=0&&g<c.groups.length)&&c.groups.every((n,g)=>q.filter(x=>x===g).length<=n)&&near(e.totalLosses[j],cost(e.actions[j],e.x)+c.queryCost*q.length)),"optimal_query_budget_cost",e.t);
 }
 function labels(ids,at,tag,{after=-Infinity,before=Infinity,requireAudited=false}={}){
  if(!Array.isArray(ids)){missing.push(tag+"_ids");return [];}
  check(new Set(ids).size===ids.length,tag+"_unique",at);
  for(const t of ids){
   const e=ev[t];
   check(integer(t)&&t>=0&&t>after&&t<before&&integer(at)&&integer(e?.reveal)&&e.reveal<=at&&(!requireAudited||e.audited===true)&&e?.audited!==false&&e?.auditRequested!==false,tag+"_availability",at);
  }
  return ids;
 }
 function separated(train,val,tag,at){
  const used=new Set(train);check(val.every(t=>!used.has(t)),tag+"_disjoint",at);
  if(train.length&&val.length)check(Math.max(...train)<Math.min(...val),tag+"_chronological",at);
 }
 for(const a of r.attempts??[]){
  if(a.initial)continue;
  const train=labels(a.trainTimes?.flat(),a.at,"admission_train",{requireAudited:true});
  const val=labels(a.valTimes?.flat(),a.at,"admission_validation",{requireAudited:true});
  separated(train,val,"admission",a.at);
 }
 if(c.experiment==="monitor"&&r.recovery){
  const a=r.recovery,end=ev.length-1,train=labels(a.train,a.fitAt??end,"monitor_train",{after:a.alarm??-Infinity}),val=labels(a.validation,a.gateAt??end,"monitor_validation",{after:a.alarm??-Infinity});
  separated(train,val,"monitor",a.gateAt??end);
 }
 if(c.experiment==="weighted"&&c.adaptiveWindowMode==="detectors"){
  for(const [j,z] of (r.detectors??[]).entries()){
   if(z.fitAt!==null&&z.fitAt!==undefined){
    const train=labels(z.fitTimes?.flat(),z.fitAt,"detector_fit",{after:z.alarm});
    const val=labels(z.gateTimes,z.gateAt??ev.length-1,"detector_holdout",{after:z.fitAt});
    separated(train,val,"detector",z.gateAt??ev.length-1);
   }
   for(const e of ev)if(["collect","gate","rejected"].includes(e.phases?.[j]))check(e.actions?.[j+1]===2,"detector_revoked_action",e.t);
  }
 }
 if(c.experiment==="regroup"&&c.structGate==="pareto_safe"){
  for(const z of r.epochs??[]){
   if(z.freeze>=ev.length)continue;
   const train=labels(z.trainTimes,z.freeze,"structure_train",{after:z.start+c.structBlock-1,before:z.validationStart,requireAudited:true});
   const discovery=labels(z.discoveryTimes,z.freeze,"structure_discovery",{after:z.start-1,before:z.start+c.structBlock,requireAudited:true});
   separated(discovery,train,"structure_fit",z.freeze);
   for(const q of z.checks??[]){
    const val=labels(q.validationTimes,q.t,"structure_validation",{after:z.validationStart-1,requireAudited:true});
    separated(train,val,"structure_validation",q.t);
   }
  }
 }
 return {status:errors.length?"failed":checks?"partial":"unavailable",checks,errors,missing,scope:"legacy_logged_release_counters_fit_clocks_and_available_holdout_ids_only"};
}
