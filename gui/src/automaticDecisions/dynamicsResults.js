import {AUDIT_SCHEMA,auditP2,auditLegacy,parameterManifest,verifiedLedger} from "./dynamicsP0Audit.js";
// E2 dynamics P0: additive result contract; native results remain unchanged.
export const DYNAMICS_SCHEMA="e2-dynamics-p0-2";
const finite=Number.isFinite;
const avg=a=>a.length&&a.every(finite)?a.reduce((s,x)=>s+x,0)/a.length:null;
const rate=x=>finite(x)&&x>=-1e-10&&x<=1+1e-10?Math.min(1,Math.max(0,x)):null;
const num=x=>finite(x)?x:null;
const ratio=(x,n)=>finite(x)&&finite(n)&&n>0?rate(x/n):null;
const key=(policy,shift)=>JSON.stringify([policy,shift]);
const sampleMode=c=>!["pomdp","robustVOI"].includes(c.experiment);
const scenario=(r,c)=>r.unit?.shift??(c.experiment==="adaptive"?c.shift:null);
const identity=u=>JSON.stringify([u?.kind,u?.rep??0,u?.shift??null]);
export function traceKind(c){
 return c.experiment==="pomdp"?"not_time_series":["sequential","optimal","admission","robustVOI"].includes(c.experiment)||c.experiment==="regroup"&&c.structGate==="pareto_safe"?"cumulative":"interval";
}
function cohort(r,c){
 if(!sampleMode(c))return null;
 if(Array.isArray(r.classCounts)&&r.classCounts.length===2&&r.classCounts.every(n=>Number.isInteger(n)&&n>=0)&&r.classCounts[0]+r.classCounts[1]===c.steps)return r.classCounts;
 if(r.events?.length===c.steps&&r.events.every(e=>e.x===0||e.x===1)){
  const n=r.events.reduce((s,e)=>s+e.x,0);return [c.steps-n,n];
 }
 return null;
}
export function normalizeDynamicRow(r,row,c){
 const n=sampleMode(c)?c.steps:null,classes=cohort(r,c),shift=scenario(r,c);
 // POMDP terminal class can differ from initial class: never use initial prior.
 const exact=c.experiment==="robustVOI",pomdp=c.experiment==="pomdp";
 const p1=classes?classes[1]/n:exact?c.prior:pomdp?rate(row.terminalThreat):null,p0=classes?classes[0]/n:exact?1-c.prior:pomdp&&p1!==null?1-p1:null;
 const miss=rate(row.miss)??(p1===0?0:finite(p1)&&finite(row.fn)?rate(p1*row.fn):null);
 const fpMass=rate(row.false)??(p0===0?0:finite(p0)&&finite(row.fp)?rate(p0*row.fp):null);
 const fn=p1===0?null:rate(row.fn)??ratio(miss,p1),fp=p0===0?null:rate(row.fp)??ratio(fpMass,p0),coverage=rate(row.coverage);
 const totalRate=num(row.totalLoss)??num(row.loss);
 // 'unsafe' differs across kernels (count, mass or other diagnostic); do not alias it.
 const violation=rate(row.violation);
 const correctAuto=coverage!==null&&miss!==null&&fpMass!==null?rate(coverage-miss-fpMass):null;
 const autoError=coverage!==null&&miss!==null&&fpMass!==null?ratio(miss+fpMass,coverage):null;
 return {policy:row.policy,rep:r.unit?.rep??0,shift,key:key(row.policy,shift),estimator:pomdp?"model_expectation":exact?"exact_expectation":"empirical_requests",n,class0:classes?.[0]??null,class1:classes?.[1]??null,coverage,loss:totalRate,decisionLoss:num(row.decisionLoss),cumulativeLoss:n!==null&&totalRate!==null?n*totalRate:null,miss,false:fpMass,fn,fp,correctAuto,autoError,violation,upperRisk:num(row.upperRisk),delay:num(row.delay),delayUnit:c.experiment==="optimal"?"queries":["pomdp","robustVOI"].includes(c.experiment)?"ticks":c.experiment==="sequential"?"reveal_stages":null,alarm:Number.isInteger(row.firstAlarm)?row.firstAlarm:null,alarmDelay:finite(row.alarmDelay)&&row.alarmDelay>=0?row.alarmDelay:null,admissionAt:num(row.gateAt),guarantee:"not_asserted_by_contract"};
}
// Recovery is observable only on a chronological series with all requested metrics.
// Missing observations cannot be used to confirm recovery.
export function recoveryTime(blocks,changeAt,window,limits,horizon){
 if(!Number.isInteger(changeAt)||changeAt<0||!Number.isInteger(window)||window<1||!Number.isInteger(horizon)||horizon<changeAt||!Object.keys(limits).length||!Object.values(limits).every(v=>v&&finite(v.value)&&["min","max"].includes(v.direction)))throw Error("invalid recovery definition");
 let start=null,last=null,unknown=false;
 for(let i=0;i<blocks.length;i++){const b=blocks[i];if(!Number.isInteger(b.start)||!Number.isInteger(b.end)||b.end<=b.start||i>0&&b.start<blocks[i-1].end||b.end>horizon)throw Error("invalid chronological blocks");}
 for(const b of blocks){
  if(b.start<changeAt){if(b.end>changeAt)unknown=true;last=b.end;continue;}
  if(last!==b.start){start=null;if(b.start>changeAt)unknown=true;}
  const known=Object.keys(limits).every(k=>finite(b[k]));unknown||=!known;
  const pass=known&&Object.entries(limits).every(([k,v])=>v.direction==="min"?b[k]>=v.value:b[k]<=v.value);
  if(pass){start??=b.start;if(b.end-start>=window)return {status:unknown?"first_observed":"observed",time:start-changeAt,confirmedAt:b.end,window};}else start=null;
  last=b.end;
 }
 return {status:unknown||last!==horizon?"unavailable":"right_censored",time:null,censorAt:horizon-changeAt,window};
}
export function intervalLossTrace(trace,kind){
 if(kind==="not_time_series")return [];
 let prev=0,previous={};
 return (trace??[]).map(row=>{
  const t=row.t;if(!Number.isInteger(t)||t<=prev)throw Error("invalid dynamics time grid");
  const out={t,start:prev,n:t-prev};
  for(const [k,v] of Object.entries(row))if(k.endsWith("Loss")&&finite(v)){
   out[k]=kind==="interval"?v:prev===0?v:finite(previous[k])?(t*v-prev*previous[k])/(t-prev):null;
  }
  prev=t;previous=row;return out;
 });
}
function timeline(r,c){
 const shift=scenario(r,c),out=[];
 const push=(type,t,policy=null)=>{if(Number.isInteger(t)&&t>=0)out.push({type,t,policy,rep:r.unit?.rep??0,shift});};
 if(shift>0){const changes=Array.isArray(r.changePoints)?r.changePoints:[r.switchAt,r.secondAt];for(const t of new Set(changes.filter(t=>Number.isInteger(t)&&t<c.steps)))push("environment_change",t);}
 if(c.experiment==="adaptive")push("signal",r.alarm);
 if(c.experiment==="weighted"&&c.adaptiveWindowMode!=="detectors"){push("signal",r.firstAlarm);push("multiscale_signal",r.multiAlarm);}
 if(c.experiment==="monitor"){push("window_signal",r.scanAlarm);push("e_signal",r.eAlarm);push("fit",r.recovery?.fitAt);push("gate_evaluation",r.recovery?.gateAt);}
 for(const d of r.detectors??[]){push("signal",d.alarm,d.name);push("fit",d.fitAt,d.name);push("gate_evaluation",d.gateAt,d.name);}
 return {events:out.sort((a,b)=>a.t-b.t),nativeTransitions:r.transitions??[],nativeAlarms:r.alarms??[],nativeAttempts:r.attempts??[]};
}
export function buildDynamics(c,records,plan){
 const kind=traceKind(c),rows=[],groups=new Map(),scenarios=new Map(),events=[],paired=[],requestSeries=[],recoveries=[],ledgerChecks=[];
 const planned=plan??[],units=new Set(records.map(r=>identity(r.unit)));
 const complete=planned.length>0&&new Set(planned.map(identity)).size===planned.length&&units.size===planned.length&&records.length===planned.length&&planned.every(u=>units.has(identity(u)));
 for(const r of records){
  const shift=scenario(r,c),id=JSON.stringify(shift);
  if(!scenarios.has(id))scenarios.set(id,{shift,traces:[],reps:[]});
  const sc=scenarios.get(id);sc.traces.push(intervalLossTrace(r.trace,kind));sc.reps.push(r.unit?.rep??0);
  events.push({rep:r.unit?.rep??0,shift,...timeline(r,c)});
  const normalized=(r.summary??[]).map(row=>normalizeDynamicRow(r,row,c));
  for(const v of normalized){rows.push(v);if(!groups.has(v.key))groups.set(v.key,[]);groups.get(v.key).push(v);}
  const analysis=analyzeRequests(c,r,normalized);requestSeries.push(...analysis.series);recoveries.push(...analysis.recoveries);ledgerChecks.push(...analysis.checks);
  const control=normalized[0];
  if(control&&finite(control.loss))for(const v of normalized.slice(1))if(finite(v.loss))paired.push({key:v.key,policy:v.policy,control:control.policy,rep:v.rep,shift:v.shift,gain:control.loss-v.loss});
 }
 const metrics=["coverage","loss","cumulativeLoss","miss","false","fn","fp","correctAuto","autoError","violation","upperRisk","delay"];
 const policies=[...groups.values()].map(a=>{
  const v=a[0],z={key:v.key,policy:v.policy,shift:v.shift,reps:a.length,estimator:v.estimator,delayUnit:v.delayUnit};
  for(const k of metrics){z[k]=avg(a.map(x=>x[k]));z[k+"N"]=a.filter(x=>finite(x[k])).length;}
  return z;
 });
 for(const v of policies){const a=paired.filter(p=>p.key===v.key);v.pairedGain=avg(a.map(p=>p.gain));v.pairedN=a.length;}
 const traces=[...scenarios.values()].map(s=>{
  const t=s.traces[0]??[],compatible=s.traces.every(a=>a.length===t.length&&a.every((v,i)=>v.t===t[i].t&&v.start===t[i].start));
  return {shift:s.shift,reps:s.reps,compatible,points:compatible?t.map((v,i)=>{
   const p={t:v.t,start:v.start,n:v.n,reps:s.traces.length};
   for(const k of Object.keys(v).filter(k=>k.endsWith("Loss"))){const a=s.traces.map(x=>x[i][k]);p[k]=avg(a);p[k+"N"]=a.filter(finite).length;}
   return p;
  }):[]};
 });
 const bounds=c.experiment==="pomdp"?records.map(r=>({rep:r.unit?.rep??0,lower:num(r.lowerBound),upper:num(r.upperBound),gap:finite(r.lowerBound)&&finite(r.upperBound)&&r.upperBound>=r.lowerBound-1e-10?Math.max(0,r.upperBound-r.lowerBound):null,scope:c.pomdpAmbiguity})):null;
 const byCheck=new Map(ledgerChecks.map(v=>[JSON.stringify([v.key,v.rep]),v]));
 const isVerified=v=>!sampleMode(c)||verifiedLedger(byCheck.get(JSON.stringify([v.key,v.rep])),c.experiment==="scenarioP2");
 const verifiedPolicies=policies.map(p=>{
  const rr=rows.filter(v=>v.key===p.key),expected=records.filter(r=>scenario(r,c)===p.shift).map(r=>r.unit?.rep??0),valid=rr.length>0&&rr.length===expected.length&&new Set(rr.map(v=>v.rep)).size===rr.length&&expected.every(rep=>rr.some(v=>v.rep===rep))&&rr.every(isVerified);
  const contrasts=paired.filter(v=>v.key===p.key),controlOK=contrasts.length===rr.length&&contrasts.every(v=>{const ctrl=rows.find(z=>z.key===key(v.control,v.shift)&&z.rep===v.rep);return ctrl&&isVerified(ctrl);});
  return {...p,verified:sampleMode(c)?valid:null,verificationScope:sampleMode(c)?"observed_ledger_only":"native_model_expectation_not_ledger_replay",...(!valid?Object.fromEntries(metrics.map(k=>[k,null])):{}),pairedGain:valid&&controlOK?p.pairedGain:null};
 });
 return {auditSchema:AUDIT_SCHEMA,parameterManifest:parameterManifest(c),aggregationScope:"policies_and_rows_native_descriptive_unverified_use_verifiedPolicies_or_analytics",verifiedPolicies,schema:DYNAMICS_SCHEMA,complete,planned:planned.length,completed:units.size,traceKind:kind,timeUnit:c.experiment==="pomdp"?"not_time_series":"requests",traceScope:c.experiment==="robustVOI"?"monte_carlo_convergence_requests_not_temporal_dynamics":c.experiment==="pomdp"?"model_expectation_no_request_trace":"chronological_requests",rows,policies,paired,traces,events,bounds,requestSeries,recoveries,ledgerChecks,policySeries:aggregateRequestSeries(requestSeries),operationalApproval:false,scope:"synthetic_or_model_conditional"};
}

export const DYNAMICS_DEFAULTS={dynBlockSize:50,dynRecoveryWindow:100,dynRiskMax:.8,dynCoverageMin:.3,dynFNMax:.1,dynFPMax:.1};
export function validateDynamicsMetrics(c){
 for(const k of ["dynBlockSize","dynRecoveryWindow"])if(!Number.isInteger(c[k])||c[k]<1||c[k]>1000000)throw Error("Некорректное окно динамики: "+k);
 for(const k of ["dynCoverageMin","dynFNMax","dynFPMax"])if(!finite(c[k])||c[k]<0||c[k]>1)throw Error("Некорректный порог динамики: "+k);
 if(c.dynViolationMax!==undefined&&(!finite(c.dynViolationMax)||c.dynViolationMax<0||c.dynViolationMax>1))throw Error("Некорректный предел массы нарушения");
 if(!finite(c.dynRiskMax)||c.dynRiskMax<0)throw Error("Некорректный предел полных потерь");
}
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
export function analyzeRequests(raw,r,rows){
 const c={...DYNAMICS_DEFAULTS,...raw},series=[],recoveries=[],checks=[];
 if(!sampleMode(c))return {series,recoveries,checks};
 const ev=r.events??[],n=c.steps,valid=rows.length>0&&new Set(rows.map(v=>v.key)).size===rows.length&&Number.isInteger(n)&&n>0&&ev.length===n&&ev.every((e,t)=>e.t===t&&(e.x===0||e.x===1)&&e.actions?.length===rows.length&&e.actions.every(a=>[0,1,2].includes(a)));
 if(!valid){for(const row of rows)checks.push({key:row.key,policy:row.policy,rep:row.rep,shift:scenario(r,c),status:"unavailable",reason:"incomplete_request_log",causalityStatus:"unavailable"});return {series,recoveries,checks};}
 const shift=scenario(r,c),change=shift>0&&Number.isInteger(r.switchAt)&&r.switchAt>=0&&r.switchAt<n?r.switchAt:null;
 const second=change!==null&&Number.isInteger(r.secondAt)&&r.secondAt>change&&r.secondAt<n?r.secondAt:null;
 const changes=Array.isArray(r.changePoints)?[...new Set(r.changePoints.filter(t=>Number.isInteger(t)&&t>=0&&t<n))].sort((a,b)=>a-b):change===null?[]:second===null?[change]:[change,second];
 const cuts=[...new Set([0,n,...changes,...Array.from({length:Math.ceil(n/c.dynBlockSize)},(_,i)=>i*c.dynBlockSize)])].sort((a,b)=>a-b);
 const timing=ev.filter(e=>Number.isInteger(e.reveal)&&e.audited!==false&&e.auditRequested!==false);
 const timingErrors=timing.filter(e=>e.reveal<e.t+Math.max(1,c.delay??0)).length;
 const releasedChecks=["adaptive","weighted","scenarioP2"].includes(c.experiment)?ev.filter(e=>Number.isInteger(e.released)):[],releaseErrors=releasedChecks.filter(e=>e.released>Math.max(0,e.t-Math.max(1,c.delay??0)+1)).length;
 const labelUse=[];
 for(const a of [...(r.attempts??[]).filter(v=>!v.initial),...(r.partialGates??[])])for(const t of [...(a.trainTimes??[]).flat(),...(a.valTimes??[]).flat()])labelUse.push({time:t,at:a.at});
 for(const a of r.gates??[])for(const t of a.times??[])labelUse.push({time:t,at:a.at,fitAt:a.fitAt});
 const labelUseErrors=labelUse.filter(({time,at,fitAt})=>finite(fitAt)&&time<=fitAt||!Number.isInteger(time)||!Number.isInteger(at)||(c.experiment!=="scenarioP2"&&!ev[time]?.audited)||!Number.isInteger(ev[time]?.reveal)||ev[time].reveal>at).length;
 const p2Audit=c.experiment==="scenarioP2"?auditP2(c,r):null,legacyAudit=p2Audit?null:auditLegacy(c,r);
 const limits={loss:{direction:"max",value:c.dynRiskMax},coverage:{direction:"min",value:c.dynCoverageMin},fn:{direction:"max",value:c.dynFNMax},fp:{direction:"max",value:c.dynFPMax},...(c.experiment==="scenarioP2"?{violation:{direction:"max",value:c.dynViolationMax??.01}}:{})};
 rows.forEach((row,j)=>{
  let cumulative=0,allCosts=true;
  const points=cuts.slice(1).map((end,i)=>{
   const start=cuts[i],a=ev.slice(start,end),N=a.length,n1=a.filter(e=>e.x===1).length,n0=N-n1,miss=a.filter(e=>e.x===1&&e.actions[j]===0).length,fp=a.filter(e=>e.x===0&&e.actions[j]===1).length,auto=a.filter(e=>e.actions[j]!==2).length;
   const cost=a.map(e=>e.totalLosses?.[j]),L=avg(cost);allCosts&&=L!==null;if(L!==null)cumulative+=L*N;
   return {start,end,n:N,class0:n0,class1:n1,loss:L,cumulativeLoss:allCosts?cumulative:null,coverage:auto/N,miss:miss/N,false:fp/N,fn:ratio(miss,n1),fp:ratio(fp,n0),violation:c.experiment==="scenarioP2"?avg(a.map(e=>e.riskViolation?.[j])):null};
  });
  const lossOK=allCosts&&close(cumulative,n*row.loss)&&finite(row.loss);
  const mean=k=>points.reduce((s,p)=>s+p[k]*p.n,0)/n;
  const violationOK=c.experiment!=="scenarioP2"||points.every(p=>finite(p.violation))&&close(mean("violation"),row.violation);
  const n1=points.reduce((s,p)=>s+p.class1,0),n0=n-n1;
  const conditionalOK=(n1?close(mean("miss")*n/n1,row.fn):row.fn===null)&&(n0?close(mean("false")*n/n0,row.fp):row.fp===null);
  const cohortOK=row.class0===n0&&row.class1===n1&&(!r.classCounts||r.classCounts[0]===n0&&r.classCounts[1]===n1);
  const rawRow=r.summary?.[j]??{},validRaw=["coverage","miss","false","fn","fp","violation"].every(k=>rawRow[k]===undefined||rawRow[k]===null||rate(rawRow[k])!==null);
  const classificationOK=validRaw&&close(mean("coverage"),row.coverage)&&close(mean("miss"),row.miss)&&close(mean("false"),row.false)&&violationOK&&conditionalOK&&cohortOK;
  const status=lossOK&&classificationOK?"reconciled":!allCosts?"missing_costs":"mismatch";
  checks.push({key:row.key,policy:row.policy,rep:row.rep,shift,status,lossOK,classificationOK,timingChecks:timing.length,timingErrors,releasedChecks:releasedChecks.length,releaseErrors,labelUseChecks:labelUse.length,labelUseErrors,conditionalOK,cohortOK,p2Audit,legacyAudit,causalityStatus:p2Audit?p2Audit.status:timingErrors||releaseErrors||labelUseErrors||legacyAudit?.status==="failed"?"failed":timing.length||releasedChecks.length||labelUse.length||legacyAudit?.checks?"partial":"unavailable",causalityScope:"logged_reveal_schedule_released_count_and_admission_gate_labels_only"});
  if(!lossOK)for(const p of points){p.loss=null;p.cumulativeLoss=null;}
  if(!classificationOK)for(const p of points)for(const k of ["coverage","miss","false","fn","fp","violation"])p[k]=null;
  series.push({key:row.key,policy:row.policy,rep:row.rep,shift,points,status});
  if(changes.length){
   for(const [i,from] of changes.entries()){const to=changes[i+1]??n;
    const accepted=verifiedLedger(checks.at(-1));
    const recovery=accepted?recoveryTime(points.filter(p=>p.start>=from&&p.end<=to),from,c.dynRecoveryWindow,limits,to):{status:"unavailable",time:null,confirmedAt:null,censorAt:null,window:c.dynRecoveryWindow};
    recoveries.push({key:row.key,policy:row.policy,rep:row.rep,shift,changeAt:from,horizon:to,...recovery,scope:c.experiment==="scenarioP2"?"empirical_five_criteria_regime_oracle":"empirical_four_criteria",fullSafety:"not_established",fiveCriteriaStatus:c.experiment==="scenarioP2"?recovery.status:"unavailable",missingCriteria:c.experiment==="scenarioP2"?[]:["violation"],limits});
   }
  }
 });
 return {series,recoveries,checks};
}
function aggregateRequestSeries(series){
 const groups=new Map();
 for(const s of series){if(!groups.has(s.key))groups.set(s.key,[]);groups.get(s.key).push(s);}
 return [...groups.values()].map(a=>{
  const first=a[0],compatible=a.every(v=>v.points.length===first.points.length&&v.points.every((p,i)=>p.start===first.points[i].start&&p.end===first.points[i].end));
  return {key:first.key,policy:first.policy,shift:first.shift,reps:a.length,compatible,points:compatible?first.points.map((p,i)=>{
   const o={start:p.start,end:p.end,n:p.n};
   for(const k of ["loss","cumulativeLoss","coverage","miss","false","fn","fp","violation"]){const v=a.map(s=>s.points[i][k]);o[k]=avg(v);o[k+"N"]=v.filter(finite).length;}
   return o;
  }):[]};
 });
}
