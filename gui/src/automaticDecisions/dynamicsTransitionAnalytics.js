// A4-P1: descriptive transition metrics, no field certification.
// All elapsed times use request boundaries; no unobserved episodes are imputed.
import {verifiedLedger} from "./dynamicsP0Audit.js";
export const TRANSITION_SCHEMA="e2-a4-transition-1";
const finite=Number.isFinite,integer=Number.isInteger;
const sum=a=>a.reduce((s,v)=>s+v,0);
const mean=a=>a.length&&a.every(finite)?sum(a)/a.length:null;
const key=(p,shift)=>JSON.stringify([p,shift]);
const sameGrid=(a,b)=>a.length===b.length&&a.every((v,i)=>v.start===b[i].start&&v.end===b[i].end);
export function pairedTrajectory(points,control){
 if(!points.length||!sameGrid(points,control))return [];
 let total=0,known=true;
 return points.map((p,i)=>{
  const q=control[i],n=p.end-p.start,delta=finite(p.loss)&&finite(q.loss)?p.loss-q.loss:null;
  known=known&&finite(delta);if(known)total+=n*delta;
  return {start:p.start,end:p.end,n,excessLoss:delta,cumulativeExcess:known?total:null};
 });
}
export function recoveryBounds(episodes){
 // First episode per repeat only. Unknown follow-up contributes to the upper
 // bound and never masquerades as an observed failure or success.
 const byRep=new Map();
 for(const e of episodes){if(!byRep.has(e.rep)||e.changeAt<byRep.get(e.rep).changeAt)byRep.set(e.rep,e);}
 const a=[...byRep.values()],n=a.length;
 if(!n)return {n:0,points:[],scope:"first_episode_per_repeat_descriptive_identification_bounds"};
 const elapsed=e=>finite(e.confirmedAt)?e.confirmedAt-e.changeAt:null;
 const last=e=>integer(e.horizon)&&integer(e.changeAt)?e.horizon-e.changeAt:0;
 const times=[...new Set([0,...a.flatMap(e=>[last(e),elapsed(e)].filter(v=>finite(v)&&v>=0))])].sort((a,b)=>a-b);
 const points=times.map(t=>{
  let yes=0,no=0;
  for(const e of a){
   const z=elapsed(e);
   if(["observed","first_observed"].includes(e.status)&&finite(z)&&z<=t)yes++;
   else if(e.status==="observed"&&finite(z)&&z>t&&last(e)>=t||e.status==="right_censored"&&last(e)>=t)no++;
  }
  return {t,n,confirmed:yes,knownNotConfirmed:no,unknown:n-yes-no,lower:yes/n,upper:1-no/n};
 });
 return {n,points,scope:"first_episode_per_repeat_descriptive_identification_bounds_not_confidence_or_KM"};
}
function eventTimes(c,r,j){
 if(c.experiment==="scenarioP2"){
  if(j!==3)return {applicable:false,signals:[],withdrawals:[],fits:[],gates:[],admissions:[]};
  const tr=r.transitions??[];
  return {applicable:true,signals:(r.alarms??[]).map(v=>v.t),withdrawals:tr.filter(v=>v.reason==="alarm"&&["train","exhausted"].includes(v.phase)).map(v=>v.t),fits:tr.filter(v=>v.phase==="validate").map(v=>v.t),gates:(r.gates??[]).map(v=>v.at),admissions:tr.filter(v=>v.phase==="admitted").map(v=>v.t)};
 }
 if(c.experiment==="weighted"&&c.adaptiveWindowMode==="detectors"&&j>0){
  const z=r.detectors?.[j-1];if(z)return {applicable:true,signals:[z.alarm].filter(integer),withdrawals:[z.alarm].filter(integer),fits:[z.fitAt].filter(integer),gates:[z.gateAt].filter(integer),admissions:z.phase==="admitted"?[z.gateAt].filter(integer):[]};
 }
 return {applicable:false,signals:[],withdrawals:[],fits:[],gates:[],admissions:[]};
}
function firstIn(a,start,end){return a.filter(t=>integer(t)&&t>=start&&t<end).sort((a,b)=>a-b)[0]??null;}
export function transitionAnalytics(c,d,records,selection){
 const rows=d.rows??[],checks=d.ledgerChecks??[],series=d.requestSeries??[],key0=selection.p?.key,shift=selection.shift;
 const chosen=records.filter(r=>(r.unit?.shift??(c.experiment==="adaptive"?c.shift:null))===shift&&(selection.rep==="all"||(r.unit?.rep??0)===selection.rep));
 const valid=(k,rep)=>verifiedLedger(checks.find(x=>x.key===k&&x.rep===rep),c.experiment==="scenarioP2");
 const episodes=[],pairs=[],timeline=[],withdrawalCosts=[],allRecoveries=[];
 for(const r of chosen){
  const rep=r.unit?.rep??0,j=(r.summary??[]).findIndex(p=>key(p.policy,shift)===key0);
  const change=r.unit?.shift??(c.experiment==="adaptive"?c.shift:null),changes=Array.isArray(r.changePoints)?r.changePoints.filter(t=>integer(t)&&t>=0&&t<c.steps):change>0?[r.switchAt,r.secondAt].filter(t=>integer(t)&&t>=0&&t<c.steps):[];
  const uniqueChanges=[...new Set(changes)].sort((a,b)=>a-b);
  for(const [i,t] of uniqueChanges.entries()){
   const e=(selection.recovery??[]).find(v=>v.rep===rep&&v.changeAt===t);
   allRecoveries.push(e&&j>=0&&valid(key0,rep)?e:{rep,changeAt:t,horizon:uniqueChanges[i+1]??c.steps,status:"unavailable",confirmedAt:null,fiveCriteriaStatus:"unavailable"});
  }
  if(j<0||!valid(key0,rep))continue;
  const control=key(r.summary[0].policy,shift),points=series.find(v=>v.key===key0&&v.rep===rep)?.points??[],base=series.find(v=>v.key===control&&v.rep===rep)?.points??[];
  const pair=valid(control,rep)?pairedTrajectory(points,base):[];
  pairs.push({rep,control:r.summary[0].policy,points:pair});
  const ev=eventTimes(c,r,j);
  timeline.push({rep,...ev});
  if(ev.applicable&&valid(control,rep)&&Array.isArray(r.events)&&r.events.length===c.steps){
   const accum={withdrawn:{n:0,loss:0,control:0},other:{n:0,loss:0,control:0}};let known=true;
   for(const e of r.events){
    const phase=c.experiment==="scenarioP2"?e.phase:e.phases?.[j-1];
    const phases=c.experiment==="scenarioP2"?["nominal","train","validate","admitted","exhausted"]:["nominal","collect","gate","admitted","rejected"];
    if(!phases.includes(phase)||!finite(e.totalLosses?.[j])||!finite(e.totalLosses?.[0])){known=false;break;}
    const z=accum[["train","validate","exhausted","collect","gate","rejected"].includes(phase)?"withdrawn":"other"];z.n++;z.loss+=e.totalLosses[j];z.control+=e.totalLosses[0];
   }
   if(known)for(const [phase,z] of Object.entries(accum))withdrawalCosts.push({rep,phase,...z,excess:z.loss-z.control,scope:"paired_descriptive_by_observed_phase_not_causal_attribution"});
  }
  const recoveries=(selection.recovery??[]).filter(e=>e.rep===rep);
  for(const e of recoveries){
   const a=points.filter(p=>p.start>=e.changeAt&&p.end<=e.horizon);
   const paired=pair.filter(p=>p.start>=e.changeAt&&p.end<=e.horizon);
   const losses=a.map(p=>p.loss),coverage=a.map(p=>p.coverage),risk=a.map(p=>p.violation);
   const at=k=>ev.applicable?firstIn(ev[k],e.changeAt,e.horizon):null;
   const signal=at("signals"),withdraw=at("withdrawals"),fit=at("fits"),gate=at("gates"),admit=at("admissions");
   const eventRisk=c.experiment==="scenarioP2"?(r.events??[]).slice(e.changeAt,e.horizon).map(v=>v.riskViolation?.[j]):[];
   episodes.push({...e,peakLoss:losses.length&&losses.every(finite)?Math.max(...losses):null,minCoverage:coverage.length&&coverage.every(finite)?Math.min(...coverage):null,peakViolation:risk.length&&risk.every(finite)?Math.max(...risk):null,
    excessLoss:paired.length===a.length&&a.length&&paired.every(p=>finite(p.excessLoss))?sum(paired.map(p=>p.n*p.excessLoss)):null,
    violationRequests:eventRisk.length===e.horizon-e.changeAt&&eventRisk.length&&eventRisk.every(v=>v===0||v===1)?sum(eventRisk):null,
    detectionDelay:signal===null?null:signal-e.changeAt,withdrawalDelay:withdraw===null?null:withdraw-e.changeAt,fitDelay:fit===null?null:fit-e.changeAt,gateDelay:gate===null?null:gate-e.changeAt,admissionDelay:admit===null?null:admit-e.changeAt,
    confirmationDelay:finite(e.confirmedAt)?e.confirmedAt-e.changeAt:null,eventScope:ev.applicable?"logged_policy_events_in_episode":"not_instrumented"});
  }
 }
 // The denominator includes unavailable recovery records, even if the associated
 // ledger was invalid; omitted evidence may not increase a lower bound.
 const bounds=recoveryBounds(allRecoveries);
 const compatible=pairs.length>0&&pairs.length===chosen.length&&pairs.every(p=>p.points.length&&sameGrid(p.points,pairs[0].points));
 const aggregate=compatible?pairs[0].points.map((p,i)=>({...p,excessLoss:mean(pairs.map(v=>v.points[i].excessLoss)),cumulativeExcess:mean(pairs.map(v=>v.points[i].cumulativeExcess))})):[];
 const count=status=>allRecoveries.filter(e=>e.status===status).length;
 return {schema:TRANSITION_SCHEMA,episodes,recoveryEpisodes:allRecoveries,bounds,pairs,aggregate,timeline,withdrawalCosts,counts:{observed:count("observed"),firstObserved:count("first_observed"),censored:count("right_censored"),unavailable:count("unavailable")},scope:"synthetic_descriptive_no_operational_approval",operationalApproval:false};
}
export function delayBoundary(maxDelay=20){
 if(!integer(maxDelay)||maxDelay<0||maxDelay>20)throw Error("invalid delay horizon");
 return Array.from({length:maxDelay+1},(_,delay)=>({delay,critical:2*Math.sin(Math.PI/(4*delay+2))}));
}
export function certificateProfile(certificate,target){
 if(certificate?.status!=="exact"||!finite(target)||target<0||target>1)return {rows:[],curve:[],certifiedSampleRadius:null};
 const rows=(certificate.rows??[]).map(r=>({...r,coverageGap:finite(r.actualCoverage)&&finite(r.certifiedMass)&&r.actualCoverage>=r.certifiedMass-1e-9?Math.max(0,r.actualCoverage-r.certifiedMass):null}));
 const curve=(certificate.curve??[]).slice().sort((a,b)=>a.errorNorm-b.errorNorm);
 // Only a tested radius is reported. No interpolation or extrapolation.
 let radius=null;for(const r of curve){if(!finite(r.errorNorm)||!finite(r.certifiedMass)||r.certifiedMass<target)break;radius=r.errorNorm;}
 return {rows,curve,certifiedSampleRadius:radius,target,scope:"tested_radii_sufficient_condition_fixed_model_not_true_critical_radius"};
}
export function searchProfile(history){
 const rows=(history??[]).map((r,i)=>({index:i+1,stage:r.stage??null,nodes:finite(r.nodes)?r.nodes:null,lower:finite(r.lower)?r.lower:null,upper:finite(r.upper)?r.upper:null,gap:finite(r.lower)&&finite(r.upper)&&r.upper>=r.lower-1e-10?Math.max(0,r.upper-r.lower):null}));
 return rows;
}

export function detectorPilotMatrix(data,cohort="balanced",metric="detection"){
 const a=data?.[cohort]??[],types=["step","gradual","variance","recurrent"],methods=["CUSUM","Page-Hinkley","ADWIN","BOCPD","MMD"];
 const measures={detection:r=>r.detected/r.N,falseAlarm:r=>r.nullAlarms/r.N,delay:r=>r.meanDelay,excess:r=>r.meanDeltaLoss,admission:r=>r.admitted/r.N};
 if(!measures[metric])throw Error("unknown detector metric");
 return {types,methods,metric,cohort,rows:methods.map(method=>({method,cells:types.map(stress=>{
  const r=a.find(v=>v.stress===stress&&v.method===method),v=r&&integer(r.N)&&r.N>0?measures[metric](r):null;
  return {stress,value:finite(v)?v:null,n:r?.N??null,detected:r?.detected??null,early:r?.early??null,delayN:r?.detected??null};
 })})),scope:"archived_pilot_heterogeneous_configurations_descriptive_only_detection_may_follow_return"};
}
export function liveDetectorSummary(c,d,records,shift){
 if(c.experiment!=="weighted"||c.adaptiveWindowMode!=="detectors")return [];
 const group=records.filter(r=>r.unit?.shift===shift),n=group.length;
 const methods=[...new Set(group.flatMap(r=>(r.detectors??[]).map(v=>v.name)))];
 return methods.map(method=>{
  const usable=group.map(r=>({r,z:r.detectors?.find(v=>v.name===method),valid:verifiedLedger(d.ledgerChecks.find(v=>v.key===key(method,shift)&&v.rep===(r.unit?.rep??0)))}));
  if(!n||usable.some(v=>!v.z||!v.valid))return {method,n,detected:null,missed:null,early:null,conditionalDelay:null,delayN:null};
  const shifted=shift>0,early=usable.filter(({r,z})=>integer(z.alarm)&&(!shifted||z.alarm<r.switchAt)).length;
  const found=shifted?usable.filter(({r,z})=>integer(r.switchAt)&&integer(z.alarm)&&z.alarm>=r.switchAt&&z.alarm<(integer(r.secondAt)?r.secondAt:c.steps)):[];
  return {method,n,early,detected:shifted?found.length:null,missed:shifted?n-found.length:null,delayN:shifted?found.length:null,conditionalDelay:shifted?mean(found.map(({r,z})=>z.alarm-r.switchAt)):null,scope:"first_alarm_within_first_changed_episode"};
 });
}
