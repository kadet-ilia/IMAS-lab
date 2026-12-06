// E2 queue P0: additive, dimensioned result contract. Legacy fields are not reinterpreted.
import {studentCritical} from "./statistics.js";
export const QUEUE_SCHEMA="queue-p0-2";
const sum=a=>a.reduce((s,x)=>s+x,0), ratio=(n,d)=>Number.isFinite(n)&&Number.isFinite(d)&&d>0?n/d:null;
const mean=a=>a.length?sum(a)/a.length:null;
const finite=x=>Number.isFinite(x)?x:null;
export function queueQuantile(values,p){
 const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
 return a.length?a[Math.max(0,Math.ceil(p*a.length)-1)]:null;
}
export function delayStats(values){
 const a=values.filter(Number.isFinite);
 return {n:a.length,mean:mean(a),p50:queueQuantile(a,.5),p95:queueQuantile(a,.95),p99:queueQuantile(a,.99)};
}
// Exact finite-window occupation identity: area = cohort full duration + carry-in - carry-out.
export function occupationLedger(data,start,end,exitKey="start"){
 if(!Number.isFinite(start)||!Number.isFinite(end)||!(end>start))throw Error("Некорректное окно наблюдения СМО");
 let area=0,cohortDuration=0,carryIn=0,carryOut=0,arrivals=0;
 for(const v of data){
  const exit=v[exitKey];
  if(!Number.isFinite(v.t)||!Number.isFinite(exit)||!(exit>=v.t))throw Error("Некорректный интервал заявки");
  const overlap=Math.max(0,Math.min(end,exit)-Math.max(start,v.t));
  area+=overlap;
  if(v.t<start)carryIn+=overlap;
  else if(v.t<end){arrivals++;cohortDuration+=exit-v.t;carryOut+=Math.max(0,exit-end);}
 }
 const H=end-start, residual=(area-cohortDuration-carryIn+carryOut)/H;
 return {start,end,H,arrivals,area,cohortDuration,meanOccupancy:area/H,arrivalRate:arrivals/H,cohortMean:ratio(cohortDuration,arrivals),carryIn,carryOut,residual,valid:Math.abs(residual)<=1e-9*Math.max(1,area/H,cohortDuration/H)};
}
export function eventQueueMetrics(c,row,events,kind){
 const H=c.queueHorizon-c.queueWarmup, N=row.N;
 if(!Number.isFinite(H)||!(H>0)||!Number.isInteger(N)||N<0)return {valid:false,reason:"invalid_window_or_count"};
 if(!Array.isArray(events)||events.length!==N||events.some(e=>!e||!(typeof e.id==="string"&&e.id.length>0||Number.isFinite(e.id)))||new Set(events.map(e=>e.id)).size!==N)return {valid:false,reason:"missing_or_duplicate_events"};
 const count=fn=>events.filter(fn).length;
 const auto=e=>e.outcome==="automatic",served=e=>e.outcome==="served",rejected=e=>e.outcome==="rejected",timeout=e=>e.outcome==="timeout",failed=e=>rejected(e)||timeout(e);
 const Nauto=count(auto),Ns=count(served),Nr=count(rejected),Nt=count(timeout),Nop=Ns+Nr+Nt;
 const threat=e=>e.x===1,benign=e=>e.x===0,decision=e=>auto(e)||served(e);
 const known=events.every(e=>e.x===0||e.x===1),operatorKnown=events.filter(served).every(e=>e.action===0||e.action===1);
 const n1=count(threat),n0=count(benign),a1=count(e=>auto(e)&&threat(e)&&e.action===0),a0=count(e=>auto(e)&&benign(e)&&e.action===1);
 const misses=count(e=>served(e)&&threat(e)&&e.action===0),fps=count(e=>served(e)&&benign(e)&&e.action===1),unhandled=count(e=>failed(e)&&threat(e));
 const sojourn=e=>e.finish-e.t;
 const matches=(k,n)=>row[k]===undefined||N===0&&row[k]===null||N>0&&Number.isFinite(row[k])&&Math.abs(row[k]-n/N)<=1e-10;
 const valid=Nauto+Nop===N&&known&&matches("coverage",Nauto)&&matches("escalation",Nop)&&matches("served",Ns)&&matches("rejected",Nr)&&matches("timeout",Nt)&&matches("failed",Nr+Nt)&&events.every(e=>Number.isFinite(e.t)&&e.t>=c.queueWarmup&&e.t<c.queueHorizon&&Number.isFinite(e.finish)&&e.finish>=e.t&&Number.isFinite(e.wait)&&e.wait>=0&&e.wait<=e.finish-e.t+1e-9&&(!auto(e)||e.action===0||e.action===1));
 const decomposed=row.lossComponents&&Object.values(row.lossComponents).every(Number.isFinite)?sum(Object.values(row.lossComponents)):["decisionLoss","taskCost","waitLoss","failureLoss","staffCost","acquisitionCost","informationWaitLoss"].every(k=>Number.isFinite(row[k]))?sum(["decisionLoss","taskCost","waitLoss","failureLoss","staffCost","acquisitionCost","informationWaitLoss"].map(k=>row[k])):null;
 const slaExpected=!!c.queueJointMode&&(kind==="acquisitionQueue"||kind==="heterogeneousDesign"&&!!c.queueDesignAcquisition);
 const sla=slaExpected&&events.every(e=>Number.isFinite(e.slaDeadline)&&e.slaDeadline>=e.t);
 const slaValid=!slaExpected||sla;
 const ontime=e=>decision(e)&&e.finish<=e.slaDeadline+1e-10;
 const correct=e=>decision(e)&&e.action===e.x;
 const available=Number.isFinite(row.meanAvailableStaff)&&Number.isFinite(row.meanStaff)?row.meanAvailableStaff:kind==="closed"||kind==="joint"?row.operators??c.operators:null;
 const active=finite(row.meanStaff)??(kind==="closed"||kind==="joint"?row.operators??c.operators:null);
 const busy=Number.isFinite(row.rho)&&Number.isFinite(active)?row.rho*active:null;
 // Only identical, continuously available operators have an offered rho.
 const capacity=kind==="closed"||kind==="joint"?(row.operators??c.operators)*c.service:null;
 const service=events.filter(served).map(e=>Number.isFinite(e.service)?e.service:e.finish-(e.handoff??e.t)-e.wait);
 const operatorWait=events.filter(served).map(e=>e.wait);
 const allWait=events.filter(e=>!auto(e)).map(e=>e.wait);
 const atArrivalKnown=events.every(e=>[0,1].includes(e.xArrival??e.x));
 const xArrival=e=>e.xArrival??e.x;
 const arrivalN1=count(e=>xArrival(e)===1),arrivalN0=count(e=>xArrival(e)===0);
 const componentsValid=N===0||row.lossComponents==null||typeof row.lossComponents==="object"&&!Array.isArray(row.lossComponents)&&Object.keys(row.lossComponents).length>0&&Object.values(row.lossComponents).every(v=>Number.isFinite(v)&&v>=0);
 const lossValid=componentsValid&&(N===0||row.loss===undefined||Number.isFinite(row.loss)&&row.loss>=0)&&(decomposed===null||Number.isFinite(row.loss)&&Math.abs(row.loss-decomposed)<=1e-9*Math.max(1,Math.abs(row.loss),Math.abs(decomposed)));
 const drainValid=row.lossIncludingDrain==null&&row.staffDrainCost==null||Number.isFinite(row.lossIncludingDrain)&&Number.isFinite(row.staffDrainCost)&&row.staffDrainCost>=0&&Number.isFinite(row.loss)&&Math.abs(row.lossIncludingDrain-row.loss-row.staffDrainCost)<=1e-9*Math.max(1,Math.abs(row.lossIncludingDrain));
 return {valid:valid&&lossValid&&drainValid&&slaValid,lossValid,drainValid,slaValid,model:"finite_horizon_des",N,Nauto,Nop,Nserved:Ns,Nrejected:Nr,Ntimeout:Nt,n1,n0,arrivalN1,arrivalN0,
  coverage:ratio(Nauto,N),operatorRate:ratio(Nop,H),servedRate:ratio(Ns,H),calendarOperatorRate:ratio(row.calendarEscalated,H),calendarServedRate:ratio(row.calendarServed,H),availableCapacity:finite(row.availableCapacity),operatorThroughput:ratio(Ns,Nop),failureAll:ratio(Nr+Nt,N),failureOperator:ratio(Nr+Nt,Nop),rejectOperator:ratio(Nr,Nop),timeoutOperator:ratio(Nt,Nop),
  offeredRho:ratio(ratio(Nop,H),capacity),utilizationActive:finite(row.rho),utilizationAvailable:ratio(busy,available),Lq:finite(row.Lq),waitProbabilityServed:ratio(count(e=>served(e)&&e.wait>0),Ns),waitProbabilityOperator:ratio(count(e=>!auto(e)&&e.wait>0),Nop),
  waitServed:delayStats(operatorWait),waitUntilExitOperator:delayStats(allWait),serviceServed:delayStats(service),sojournServed:delayStats(events.filter(served).map(sojourn)),sojournAll:delayStats(events.map(sojourn)),
  autoMissMass:ratio(a1,N),autoFalseMass:ratio(a0,N),autoFN:ratio(a1,n1),autoFP:ratio(a0,n0),
  endFN:operatorKnown?ratio(a1+misses+unhandled,n1):null,endFP:operatorKnown?ratio(a0+fps,n0):null,
  arrivalEndFN:operatorKnown&&atArrivalKnown?ratio(count(e=>xArrival(e)===1&&(failed(e)||decision(e)&&e.action===0)),arrivalN1):null,
  arrivalEndFP:operatorKnown&&atArrivalKnown?ratio(count(e=>xArrival(e)===0&&decision(e)&&e.action===1),arrivalN0):null,
  unhandledThreat:ratio(unhandled,n1),operatorDecisionKnown:operatorKnown,slaSuccess:sla?ratio(count(ontime),N):null,
  timelyCorrect:sla&&operatorKnown?ratio(count(e=>ontime(e)&&correct(e)),N):null,timelyCorrectThreat:sla&&operatorKnown?ratio(count(e=>ontime(e)&&correct(e)&&threat(e)),n1):null,timelyCorrectBenign:sla&&operatorKnown?ratio(count(e=>ontime(e)&&correct(e)&&benign(e)),n0):null,
  // Technical admissibility is not a full object-specific safety proof.
  timelyCorrectSafe:null,unsafe:finite(row.unsafe),loss:finite(row.loss),staffDrainCost:finite(row.staffDrainCost),lossIncludingDrain:finite(row.lossIncludingDrain),drainEnd:finite(row.drainEnd),lossComponents:row.lossComponents??null,lossResidual:decomposed===null||!Number.isFinite(row.loss)?null:row.loss-decomposed,
  observation:{start:c.queueWarmup,end:c.queueHorizon,cohort:"arrivals_drain",occupation:"fixed_window",throughput:"completed_cohort_per_window_not_calendar_departures"},
  referenceState:"handoff_frozen_during_service",inference:"synthetic"};
}
function stationaryMetrics(c,r){
 const exact=r.stable?{Wq:r.exactWq,W:finite(r.exactW),Lq:r.exactLq,L:finite(r.exactL),P0:finite(r.exactP0),waitProbability:r.exactWaitProb,waitDeadlineTail:r.exactDeadlineMiss}:null;
 return {valid:r.lambda===0||!!r.windowLedger?.valid&&!!r.systemLedger?.valid&&r.waitStats?.n===r.windowLedger.arrivals&&r.sojournStats?.n===r.systemLedger.arrivals,model:"M/M/s",offeredRho:r.rho,stable:r.stable,coverage:r.gamma,operatorRate:r.lambda,
  exact,waitServed:r.waitStats??null,serviceServed:r.serviceStats??null,sojournServed:r.sojournStats??null,
  waitDeadlineTail:r.lambda>0?finite(r.deadlineMiss):null,waitProbabilityServed:r.lambda>0?finite(r.waitFraction):null,Lq:r.lambda>0?finite(r.Lq):0,
  operatorThroughput:r.lambda>0?1:null,failureAll:null,loss:null,windowLedger:r.windowLedger??null,systemLedger:r.systemLedger??null,observation:{cohort:"post_warmup_arrivals_drain",occupation:"half_open_arrival_window"},inference:"stationary_reference_and_finite_des"};
}
const criticalCache=new Map();
function critical(alpha,df){const k=alpha+":"+df;if(!criticalCache.has(k)){if(criticalCache.size>256)criticalCache.clear();criticalCache.set(k,studentCritical(alpha,df));}return criticalCache.get(k);}
const value=(m,k)=>k.split(".").reduce((o,x)=>o?.[x],m);
export const QUEUE_METRICS=["coverage","operatorRate","servedRate","calendarOperatorRate","calendarServedRate","availableCapacity","operatorThroughput","offeredRho","utilizationActive","utilizationAvailable","Lq","waitProbabilityServed","waitProbabilityOperator","exact.Wq","exact.W","exact.Lq","exact.L","exact.P0","waitServed.mean","waitServed.p95","waitServed.p99","serviceServed.mean","serviceServed.p95","serviceServed.p99","sojournServed.mean","sojournServed.p95","sojournServed.p99","sojournAll.mean","failureAll","failureOperator","rejectOperator","timeoutOperator","waitDeadlineTail","autoFN","autoFP","endFN","endFP","arrivalEndFN","arrivalEndFP","unhandledThreat","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","loss","staffDrainCost","lossIncludingDrain","lossResidual"];
export function runStats(values,alpha=.05){
 const a=values.filter(Number.isFinite),n=a.length,m=mean(a),sd=n>1?Math.sqrt(sum(a.map(v=>(v-m)**2))/(n-1)):null,h=sd===null?null:critical(alpha,n-1)*sd/Math.sqrt(n);
 return {n,mean:m,sd,low:h===null?null:m-h,high:h===null?null:m+h};
}
// Common empirical gate; not a confidence certificate. Missing metrics do not pass.
export function queueAdmissibility(c,g,runs){
 const specs=[["coverage","min",c.requiredCoverage],["loss","max",c.riskLimit],["failureAll","max",c.failureLimit],["endFN","max",c.queueEndFNMax],["endFP","max",c.queueEndFPMax],["slaSuccess","min",c.queueSLAMin]];
 const gates=specs.map(([metric,direction,limit])=>{
  const s=g.metrics[metric],observed=s?.mean??null;
  const status=!Number.isFinite(limit)||!Number.isFinite(observed)||s.n!==g.reps?"unknown":(direction==="min"?observed>=limit:observed<=limit)?"pass":"violation";
  return {metric,direction,limit:finite(limit),observed,status};
 });
 const unsafe=runs.every(r=>Number.isFinite(r.metrics.unsafe))?sum(runs.map(r=>r.metrics.unsafe)):null;
 gates.push({metric:"unsafe",direction:"max",limit:0,observed:unsafe,status:unsafe===null?"unknown":unsafe===0?"pass":"violation"});
 const status=!g.complete?"incomplete":gates.some(v=>v.status==="violation")?"empirical_violation":gates.some(v=>v.status==="unknown")?"unresolved":"empirical_pass";
 return {status,gates,scope:"run_mean_descriptive",operationalApproval:false};
}
// Conservative deterministic loss cap per nonempty measured run.
export function queueLossCap(c,mode,unit={}){
 const D=Math.max(c.b,c.f,c.d),W=c.queueWaitCost*c.deadline;
 if(mode==="closed"||mode==="joint")return Math.max(D,c.queueOperatorLoss+W,c.b+c.failureCost+W);
 const staff=unit.staff??c.operatorSpec;
 if(!staff?.length)return null;
 const cost=Math.max(...staff.map(o=>o.cost)),hourly=sum(staff.map(o=>o.hourly));
 const info=(c.queueAcqHorizon??0)*((c.waitCost??0)+Math.max(0,...(c.pomdpAgents??[]).map(a=>a.cost)));
 const cap=D+cost+W+c.failureCost+(c.queueHorizon-c.queueWarmup)*hourly+info;
 return Number.isFinite(cap)&&cap>=0?cap:null;
}
// One-sided Hoeffding union bound over the fixed design and six metrics.
// Empty classes/runs are defined pessimistically in the population random variable;
// missing model outputs are not assigned a synthetic outcome and withhold the bound.
export function queueSimultaneousBounds(c,g,runs,plannedGroups,Lmax){
 const alpha=c.alpha??.05, K=plannedGroups, m=6;
 if(!g.complete||!runs.length||Number.isInteger(g.reps)&&runs.length!==g.reps||runs.some(r=>r.metrics?.valid===false)||!Number.isInteger(K)||K<1||!(alpha>0&&alpha<1)||!Number.isFinite(Lmax)||Lmax<0)
  return {status:"incomplete_or_no_bound",bounds:[],operationalApproval:false};
 const R=runs.length,h=Math.sqrt(Math.log(K*m/alpha)/(2*R));
 const specs=[["coverage","min",c.requiredCoverage,1],["loss","max",c.riskLimit,Lmax],["failureAll","max",c.failureLimit,1],["endFN","max",c.queueEndFNMax,1],["endFP","max",c.queueEndFPMax,1],["slaSuccess","min",c.queueSLAMin,1]];
 const bounds=specs.map(([metric,direction,limit,max])=>{
  const x=runs.map(r=>value(r.metrics,metric)),known=x.every(v=>Number.isFinite(v)&&v>=-1e-10&&v<=max+1e-9*Math.max(1,max));
  if(!known||!Number.isFinite(limit))return {metric,direction,limit:finite(limit),bound:null,status:"unknown"};
  const estimate=mean(x),bound=direction==="min"?Math.max(0,estimate-max*h):Math.min(max,estimate+max*h);
  return {metric,direction,limit,estimate,bound,status:(direction==="min"?bound>=limit:bound<=limit)?"pass":"not_certified"};
 });
 const unsafe=g.admissibility.gates?.find(v=>v.metric==="unsafe");
 const status=bounds.every(v=>v.status==="pass")&&unsafe?.status==="pass"?"simulation_bound":bounds.some(v=>v.status==="unknown")||unsafe?.status==="unknown"?"unresolved":"not_certified";
 return {status,bounds,alpha,family:K*m,h,lossCap:Lmax,scope:"simultaneous_one_sided_fixed_design_run_means_synthetic",technicalSafety:"observed_diagnostic_only",operationalApproval:false};
}
// Exact plan membership and multiplicity; duplicate units are excluded, never first-wins.
export function plannedQueueRecords(records,plan){
 const expected=new Set(plan.map(u=>JSON.stringify(u))),counts=new Map();
 for(const r of records){const id=JSON.stringify(r.unit);counts.set(id,(counts.get(id)??0)+1);}
 const valid=records.filter(r=>expected.has(JSON.stringify(r.unit))&&counts.get(JSON.stringify(r.unit))===1);
 return {valid,complete:plan.length>0&&expected.size===plan.length&&valid.length===plan.length&&records.length===plan.length};
}
export function buildQueueResults(c,records,plan,legacyRows=[]){
 const mode=c.queueExperiment,expected=plan.length,accepted=plannedQueueRecords(records,plan),complete=accepted.complete;
 if(mode==="robustJoint"){
  const r=complete?accepted.valid[0]:null;return {schema:QUEUE_SCHEMA,mode,complete,expected,completed:accepted.valid.length,scope:"finite_cohort_robust_bounds_not_CI",status:r?.status??"not_evaluated",selected:r?.selected??null,designs:r?.designs??[],policies:r?.summary??[],lower:r?.constrainedLower??null,upper:r?.constrainedUpper??null,operationalApproval:false};
 }
 const runs=[],plannedRecords=new Set(accepted.valid),plannedGroups=mode==="closed"?2:mode==="heterogeneous"?4:mode==="acquisitionQueue"?(c.queueJointMode?4:3):mode==="stationary"?1:expected/c.queueReps;
 for(const r of records){
  if(mode==="stationary"){runs.push({key:"M/M/s",rep:r.unit.rep,planned:plannedRecords.has(r),metrics:stationaryMetrics(c,r)});continue;}
  for(const row of r.summary??[]){
   const o=r.outcomes?.find(x=>x.policy===row.policy);
   const key=mode==="joint"?JSON.stringify([r.unit.operators,r.unit.price,r.unit.gain]):mode==="heterogeneousDesign"?String(r.unit.candidate):row.policy;
   runs.push({key,policy:row.policy,rep:r.unit.rep,planned:plannedRecords.has(r),lossCap:queueLossCap(c,mode,r.unit),metrics:eventQueueMetrics(c,row,o?.events,mode)});
  }
 }
 const runKeys=new Set(runs.map(r=>r.key));
 const analysisComplete=complete&&Number.isInteger(plannedGroups)&&plannedGroups>0&&runs.length===plannedGroups*c.queueReps&&runKeys.size===plannedGroups&&runs.every(r=>r.planned&&r.metrics.valid&&r.metrics.N!==0)&&[...runKeys].every(key=>{const a=runs.filter(r=>r.key===key);return a.length===c.queueReps&&new Set(a.map(r=>r.rep)).size===c.queueReps&&a.every(r=>Number.isInteger(r.rep)&&r.rep>=0&&r.rep<c.queueReps);});
 const groups=[];
 for(const key of new Set(runs.map(r=>r.key))){
  const all=runs.filter(r=>r.key===key),unique=new Set(all.map(r=>r.rep)),valid=all.filter(r=>r.planned&&r.metrics.valid&&r.metrics.N!==0&&all.filter(v=>v.rep===r.rep).length===1);
  const metrics=Object.fromEntries(QUEUE_METRICS.map(k=>[k,runStats(valid.map(r=>value(r.metrics,k)),c.alpha??.05)]));
  const group={key,policy:all[0].policy??key,reps:all.length,validReps:valid.length,complete:all.length===c.queueReps&&unique.size===all.length&&valid.length===all.length&&all.every(r=>Number.isInteger(r.rep)&&r.rep>=0&&r.rep<c.queueReps),metrics};
  group.admissibility=mode==="stationary"?{status:group.complete&&all.every(r=>r.metrics.stable===true)?"stationary_reference_exists":group.complete?"stationary_reference_absent":"incomplete",scope:"analytical_stationarity_only"}:queueAdmissibility(c,group,all);
  if(mode!=="stationary")group.simultaneous=queueSimultaneousBounds(c,{...group,complete:group.complete&&analysisComplete},all,plannedGroups,all.every(r=>Number.isFinite(r.lossCap))?Math.max(...all.map(r=>r.lossCap)):null);
  if(mode==="joint"||mode==="heterogeneousDesign"){const match=legacyRows.find(r=>(mode==="joint"?JSON.stringify([r.operators,r.price,r.gain]):String(r.candidate))===key);group.legacyStatus=match?.status??null;group.legacyPareto=match?.pareto??null;}
  groups.push(group);
 }
 const contrasts=[];
 if(["closed","heterogeneous","acquisitionQueue"].includes(mode)&&groups.length){
  const base=groups[0].key,baseRuns=runs.filter(r=>r.key===base&&r.planned&&r.metrics.valid&&r.metrics.N!==0),uniqueBase=baseRuns.filter(r=>baseRuns.filter(v=>v.rep===r.rep).length===1),lookup=new Map(uniqueBase.map(r=>[r.rep,r]));
  for(const g of groups.slice(1))for(const metric of ["loss","failureAll","coverage","slaSuccess","endFN","endFP"]){
   const candidate=runs.filter(r=>r.key===g.key&&r.planned&&r.metrics.valid&&r.metrics.N!==0);const diffs=candidate.filter(r=>lookup.has(r.rep)&&candidate.filter(v=>v.rep===r.rep).length===1).map(r=>{const a=value(r.metrics,metric),b=value(lookup.get(r.rep).metrics,metric);return Number.isFinite(a)&&Number.isFinite(b)?a-b:null;});
   contrasts.push({baseline:base,candidate:g.key,metric,...runStats(diffs,c.alpha??.05)});
  }
 }
 return {schema:QUEUE_SCHEMA,mode,expected,completed:accepted.valid.length,complete,analysisComplete,runs,groups,contrasts,empiricallyAdmissible:groups.filter(g=>g.admissibility.status==="empirical_pass").map(g=>g.key),conditionallyCertified:groups.filter(g=>g.simultaneous?.status==="simulation_bound").map(g=>g.key),intervalScope:"pointwise_approximate_student_independent_runs_not_request_iid_not_certificate",operationalApproval:false};
}
