// E2 queue P0: additive, dimensioned result contract. Legacy fields are not reinterpreted.
import {studentCritical} from "./statistics.js";
export const QUEUE_SCHEMA="queue-p0-1";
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
 if(!(end>start))throw Error("Некорректное окно наблюдения СМО");
 let area=0,cohortDuration=0,carryIn=0,carryOut=0,arrivals=0;
 for(const v of data){
  const exit=v[exitKey];
  if(!(exit>=v.t))throw Error("Некорректный интервал заявки");
  const overlap=Math.max(0,Math.min(end,exit)-Math.max(start,v.t));
  area+=overlap;
  if(v.t<start)carryIn+=overlap;
  else if(v.t<end){arrivals++;cohortDuration+=exit-v.t;carryOut+=Math.max(0,exit-end);}
 }
 const H=end-start, residual=(area-cohortDuration-carryIn+carryOut)/H;
 return {start,end,H,arrivals,area,meanOccupancy:area/H,arrivalRate:arrivals/H,cohortMean:ratio(cohortDuration,arrivals),carryIn,carryOut,residual,valid:Math.abs(residual)<=1e-9*Math.max(1,area/H,cohortDuration/H)};
}
export function eventQueueMetrics(c,row,events,kind){
 const H=c.queueHorizon-c.queueWarmup, N=row.N;
 if(!Array.isArray(events)||events.length!==N||new Set(events.map(e=>e.id)).size!==N)return {valid:false,reason:"missing_or_duplicate_events"};
 const count=fn=>events.filter(fn).length;
 const auto=e=>e.outcome==="automatic",served=e=>e.outcome==="served",rejected=e=>e.outcome==="rejected",timeout=e=>e.outcome==="timeout",failed=e=>rejected(e)||timeout(e);
 const Nauto=count(auto),Ns=count(served),Nr=count(rejected),Nt=count(timeout),Nop=Ns+Nr+Nt;
 const threat=e=>e.x===1,benign=e=>e.x===0,decision=e=>auto(e)||served(e);
 const known=events.every(e=>e.x===0||e.x===1),operatorKnown=events.filter(served).every(e=>e.action===0||e.action===1);
 const n1=count(threat),n0=count(benign),a1=count(e=>auto(e)&&threat(e)&&e.action===0),a0=count(e=>auto(e)&&benign(e)&&e.action===1);
 const misses=count(e=>served(e)&&threat(e)&&e.action===0),fps=count(e=>served(e)&&benign(e)&&e.action===1),unhandled=count(e=>failed(e)&&threat(e));
 const sojourn=e=>e.finish-e.t;
 const valid=Nauto+Nop===N&&known&&events.every(e=>Number.isFinite(e.t)&&Number.isFinite(e.finish)&&e.finish>=e.t&&(!auto(e)||e.action===0||e.action===1));
 const decomposed=["decisionLoss","taskCost","waitLoss","failureLoss","staffCost","acquisitionCost","informationWaitLoss"].every(k=>Number.isFinite(row[k]))?sum(["decisionLoss","taskCost","waitLoss","failureLoss","staffCost","acquisitionCost","informationWaitLoss"].map(k=>row[k])):null;
 const sla=(kind==="acquisitionQueue"||kind==="heterogeneousDesign")&&c.queueJointMode&&events.every(e=>Number.isFinite(e.slaDeadline));
 const ontime=e=>decision(e)&&e.finish<=e.slaDeadline+1e-10;
 const correct=e=>decision(e)&&e.action===e.x;
 const available=Number.isFinite(row.meanAvailableStaff)&&Number.isFinite(row.meanStaff)?row.meanAvailableStaff:kind==="closed"||kind==="joint"?row.operators??c.operators:null;
 const active=finite(row.meanStaff)??(kind==="closed"||kind==="joint"?row.operators??c.operators:null);
 const busy=Number.isFinite(row.rho)&&Number.isFinite(active)?row.rho*active:null;
 // Only identical, continuously available operators have an offered rho.
 const capacity=kind==="closed"||kind==="joint"?(row.operators??c.operators)*c.service:null;
 const service=events.filter(served).map(e=>Number.isFinite(e.service)?e.service:e.finish-e.t-e.wait);
 const operatorWait=events.filter(served).map(e=>e.wait);
 const allWait=events.filter(e=>!auto(e)).map(e=>e.wait);
 const atArrivalKnown=events.every(e=>[0,1].includes(e.xArrival??e.x));
 const xArrival=e=>e.xArrival??e.x;
 const arrivalN1=count(e=>xArrival(e)===1),arrivalN0=count(e=>xArrival(e)===0);
 return {valid,model:"finite_horizon_des",N,Nauto,Nop,Nserved:Ns,Nrejected:Nr,Ntimeout:Nt,n1,n0,arrivalN1,arrivalN0,
  coverage:ratio(Nauto,N),operatorRate:ratio(Nop,H),servedRate:ratio(Ns,H),operatorThroughput:ratio(Ns,Nop),failureAll:ratio(Nr+Nt,N),failureOperator:ratio(Nr+Nt,Nop),rejectOperator:ratio(Nr,Nop),timeoutOperator:ratio(Nt,Nop),
  offeredRho:ratio(ratio(Nop,H),capacity),utilizationActive:finite(row.rho),utilizationAvailable:ratio(busy,available),Lq:finite(row.Lq),waitProbabilityServed:ratio(count(e=>served(e)&&e.wait>0),Ns),
  waitServed:delayStats(operatorWait),waitUntilExitOperator:delayStats(allWait),serviceServed:delayStats(service),sojournServed:delayStats(events.filter(served).map(sojourn)),sojournAll:delayStats(events.map(sojourn)),
  autoMissMass:ratio(a1,N),autoFalseMass:ratio(a0,N),autoFN:ratio(a1,n1),autoFP:ratio(a0,n0),
  endFN:operatorKnown?ratio(a1+misses+unhandled,n1):null,endFP:operatorKnown?ratio(a0+fps,n0):null,
  arrivalEndFN:operatorKnown&&atArrivalKnown?ratio(count(e=>xArrival(e)===1&&(failed(e)||decision(e)&&e.action===0)),arrivalN1):null,
  arrivalEndFP:operatorKnown&&atArrivalKnown?ratio(count(e=>xArrival(e)===0&&decision(e)&&e.action===1),arrivalN0):null,
  unhandledThreat:ratio(unhandled,n1),operatorDecisionKnown:operatorKnown,slaSuccess:sla?ratio(count(ontime),N):null,
  timelyCorrect:sla&&operatorKnown?ratio(count(e=>ontime(e)&&correct(e)),N):null,
  // Technical admissibility is not a full object-specific safety proof.
  timelyCorrectSafe:null,loss:finite(row.loss),lossResidual:decomposed===null||!Number.isFinite(row.loss)?null:row.loss-decomposed,
  observation:{start:c.queueWarmup,end:c.queueHorizon,cohort:"arrivals_drain",occupation:"fixed_window",throughput:"completed_cohort_per_window_not_calendar_departures"},
  referenceState:"handoff_frozen_during_service",inference:"synthetic"};
}
function stationaryMetrics(c,r){
 const exact=r.stable?{Wq:r.exactWq,W:finite(r.exactW),Lq:r.exactLq,L:finite(r.exactL),P0:finite(r.exactP0),waitProbability:r.exactWaitProb,waitDeadlineTail:r.exactDeadlineMiss}:null;
 return {valid:!!r.windowLedger?.valid||r.lambda===0,model:"M/M/s",offeredRho:r.rho,stable:r.stable,coverage:r.gamma,operatorRate:r.lambda,
  exact,waitServed:r.waitStats??null,serviceServed:r.serviceStats??null,sojournServed:r.sojournStats??null,
  waitDeadlineTail:r.lambda>0?finite(r.deadlineMiss):null,waitProbabilityServed:r.lambda>0?finite(r.waitFraction):null,Lq:r.lambda>0?finite(r.Lq):0,
  operatorThroughput:r.lambda>0?1:null,failureAll:null,loss:null,windowLedger:r.windowLedger??null,observation:{cohort:"post_warmup_arrivals_drain",occupation:"half_open_arrival_window"},inference:"stationary_reference_and_finite_des"};
}
const value=(m,k)=>k.split(".").reduce((o,x)=>o?.[x],m);
export const QUEUE_METRICS=["coverage","operatorRate","servedRate","operatorThroughput","offeredRho","utilizationActive","utilizationAvailable","Lq","waitProbabilityServed","waitServed.mean","waitServed.p95","waitServed.p99","serviceServed.mean","sojournServed.mean","sojournServed.p95","sojournAll.mean","failureAll","failureOperator","rejectOperator","timeoutOperator","waitDeadlineTail","autoFN","autoFP","endFN","endFP","arrivalEndFN","arrivalEndFP","unhandledThreat","slaSuccess","timelyCorrect","loss"];
export function runStats(values,alpha=.05){
 const a=values.filter(Number.isFinite),n=a.length,m=mean(a),sd=n>1?Math.sqrt(sum(a.map(v=>(v-m)**2))/(n-1)):null,h=sd===null?null:studentCritical(alpha,n-1)*sd/Math.sqrt(n);
 return {n,mean:m,sd,low:h===null?null:m-h,high:h===null?null:m+h};
}
export function buildQueueResults(c,records,plan){
 const mode=c.queueExperiment,expected=plan.length,units=new Set(records.map(r=>JSON.stringify(r.unit))),complete=units.size===expected&&records.length===expected&&plan.every(u=>units.has(JSON.stringify(u)));
 if(mode==="robustJoint"){
  const r=records[0];return {schema:QUEUE_SCHEMA,mode,complete,expected,completed:records.length,scope:"finite_cohort_robust_bounds_not_CI",status:r?.status??"not_evaluated",selected:r?.selected??null,designs:r?.designs??[],policies:r?.summary??[],lower:r?.constrainedLower??null,upper:r?.constrainedUpper??null,operationalApproval:false};
 }
 const runs=[];
 for(const r of records){
  if(mode==="stationary"){runs.push({key:"M/M/s",rep:r.unit.rep,metrics:stationaryMetrics(c,r)});continue;}
  for(const row of r.summary??[]){
   const o=r.outcomes?.find(x=>x.policy===row.policy);
   const key=mode==="joint"?JSON.stringify([r.unit.operators,r.unit.price,r.unit.gain]):mode==="heterogeneousDesign"?String(r.unit.candidate):row.policy;
   runs.push({key,policy:row.policy,rep:r.unit.rep,metrics:eventQueueMetrics(c,row,o?.events,mode)});
  }
 }
 const groups=[];
 for(const key of new Set(runs.map(r=>r.key))){
  const all=runs.filter(r=>r.key===key),unique=new Set(all.map(r=>r.rep)),valid=all.filter(r=>r.metrics.valid&&r.metrics.N!==0);
  const metrics=Object.fromEntries(QUEUE_METRICS.map(k=>[k,runStats(valid.map(r=>value(r.metrics,k)),c.alpha??.05)]));
  groups.push({key,policy:all[0].policy??key,reps:all.length,validReps:valid.length,complete:all.length===c.queueReps&&unique.size===all.length&&valid.length===all.length,metrics});
 }
 const contrasts=[];
 if(["closed","heterogeneous","acquisitionQueue"].includes(mode)&&groups.length){
  const base=groups[0].key,lookup=new Map(runs.filter(r=>r.key===base&&r.metrics.valid).map(r=>[r.rep,r]));
  for(const g of groups.slice(1))for(const metric of ["loss","failureAll","coverage","slaSuccess","endFN","endFP"]){
   const diffs=runs.filter(r=>r.key===g.key&&r.metrics.valid&&lookup.has(r.rep)).map(r=>{const a=value(r.metrics,metric),b=value(lookup.get(r.rep).metrics,metric);return Number.isFinite(a)&&Number.isFinite(b)?a-b:null;});
   contrasts.push({baseline:base,candidate:g.key,metric,...runStats(diffs,c.alpha??.05)});
  }
 }
 return {schema:QUEUE_SCHEMA,mode,expected,completed:records.length,complete,runs,groups,contrasts,intervalScope:"pointwise_approximate_student_independent_runs_not_request_iid_not_certificate",operationalApproval:false};
}
