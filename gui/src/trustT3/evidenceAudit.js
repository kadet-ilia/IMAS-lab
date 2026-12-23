import {eventRateUpper} from "./contextCalibration.js";
// Structural and arithmetic validation of archived comparison evidence.
// A valid archive is not proof of its provenance or of model assumptions.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const scenarios=["nominal","dynamic","on_off","collusion"];
const arms=["T1","T2",...["default","overlap","legacy","sequential"].flatMap(m=>["full","partial"].map(k=>"T3-"+m+"-m5_"+k))];
export function auditComparison(archive){
 const {config,runs,warmup,beta,rows,summary}=archive??{};
 ok(Number.isSafeInteger(runs)&&runs>0&&runs<=1000&&nat(warmup)&&warmup<=200&&Number.isFinite(beta)&&beta>=0&&config?.n_steps===100+warmup&&config.paired_exogenous_events===true,"invalid campaign configuration");
 ok(Array.isArray(rows)&&rows.length===scenarios.length*arms.length*runs,"incomplete comparison");
 const index=new Map(),key=(s,a,i)=>JSON.stringify([s,a,i]);
 for(const r of rows){
  ok(scenarios.includes(r.scenario)&&arms.includes(r.arm)&&nat(r.run)&&r.run<runs,"invalid run identifier");
  const k=key(r.scenario,r.arm,r.run);ok(!index.has(k),"duplicate run");index.set(k,r);
  const p=r.phases;
  for(const [phase,ticks] of [["full",100+warmup],["qualification",warmup],["operational",100]]){
   const v=p?.[phase];ok(v?.ticks===ticks,"invalid phase length");
   for(const name of ["accepted","correctCount","incorrectCount","abstainCount","attackTicks"])ok(nat(v[name])&&v[name]<=ticks,"invalid count");
   ok(v.correctCount+v.incorrectCount===v.accepted&&v.accepted+v.abstainCount===ticks,"count partition mismatch");
   for(const [rate,count] of [["coverage","accepted"],["correct","correctCount"],["incorrect","incorrectCount"],["abstain","abstainCount"]])ok(ticks?close(v[rate],v[count]/ticks):v[rate]===null,"rate mismatch");
   ok(v.accepted?Number.isFinite(v.rmse)&&v.rmse>=0:v.rmse===null,"invalid RMSE");
   if(v.attackTicks===0)ok(v.attackCoverage===null&&v.attackCorrect===null,"attack rates without attack");
   else ok([v.attackCoverage,v.attackCorrect].every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&v.attackCorrect<=v.attackCoverage,"invalid attack rates");
  }
  for(const name of ["ticks","accepted","correctCount","incorrectCount","abstainCount","attackTicks"])ok(p.full[name]===p.qualification[name]+p.operational[name],"phase reconciliation failed");
  for(const name of ["coverage","correct","incorrect","abstain"])ok(close(r[name],p.operational[name]),"row mismatch");
  ok(r.rmse===null?p.operational.rmse===null:close(r.rmse,p.operational.rmse),"row RMSE mismatch");
  ok(close(r.loss,r.incorrect+beta*r.abstain),"loss mismatch");
 }
 const recomputed=[];
 for(const scenario of scenarios)for(const arm of arms){
  const rs=Array.from({length:runs},(_,i)=>index.get(key(scenario,arm,i)));
  ok(rs.every(Boolean),"missing paired run");
  for(const r of rs){const b=index.get(key(scenario,"T2",r.run));for(const phase of ["full","qualification","operational"])ok(r.phases[phase].attackTicks===b.phases[phase].attackTicks,"paired attack duration mismatch");}
  const out={scenario,arm,n:runs};
  for(const phase of ["full","operational"]){
   const a=rs.map(r=>r.phases[phase]),b=rs.map(r=>index.get(key(scenario,"T2",r.run)).phases[phase]);
   const d=a.map((r,i)=>r.incorrect+beta*r.abstain-b[i].incorrect-beta*b[i].abstain);
   const rmse=a.filter(r=>r.rmse!==null);
   out[phase]={coverage:mean(a.map(r=>r.coverage)),correct:mean(a.map(r=>r.correct)),incorrect:mean(a.map(r=>r.incorrect)),abstain:mean(a.map(r=>r.abstain)),rmse:rmse.length?mean(rmse.map(r=>r.rmse)):null,rmse_n:rmse.length,loss:mean(a.map(r=>r.incorrect+beta*r.abstain)),deltaLoss:mean(d)};
  }
  recomputed.push(out);
 }
 ok(Array.isArray(summary)&&summary.length===recomputed.length,"incomplete summary");
 const keys=new Set();
 for(const s of summary){
  const k=key(s.scenario,s.arm,0);ok(!keys.has(k),"duplicate summary");keys.add(k);
  const r=recomputed.find(x=>x.scenario===s.scenario&&x.arm===s.arm);ok(r&&s.n===runs,"invalid summary identifier");
  for(const name of ["coverage","correct","incorrect","abstain","loss"])ok(close(s[name],r.operational[name]),"summary mismatch");
  ok(s.rmse_n===r.operational.rmse_n&&(s.rmse===null?r.operational.rmse===null:close(s.rmse,r.operational.rmse)),"summary RMSE mismatch");
  ok(close(s.fullCoverage,r.full.coverage)&&close(s.fullCorrect,r.full.correct),"full summary mismatch");
 }
 return {valid:true,runs,records:rows.length,beta,recomputed,scope:"arithmetic and completeness only; no native execution or provenance attestation"};
}
export function auditScale(archive,{requiredHorizon=100}={}){
 ok(nat(requiredHorizon)&&requiredHorizon>0&&Array.isArray(archive?.rows)&&archive.rows.length>0,"invalid scale archive");
 const seen=new Set(),rows=[];
 for(const r of archive.rows){
  ok(nat(r.n)&&r.n>=3&&r.n<=160&&!seen.has(r.n)&&nat(r.f)&&r.f<r.n/2&&nat(r.horizon)&&r.horizon>0,"invalid scale row");seen.add(r.n);
  ok(r.orderedPairs===r.n*(r.n-1)&&r.processedEvidence===r.horizon*r.orderedPairs,"scale count mismatch");
  ok([r.initMs,r.meanTickMs,r.p95TickMs,r.maxTickMs].every(x=>Number.isFinite(x)&&x>=0)&&r.meanTickMs<=r.maxTickMs&&r.p95TickMs<=r.maxTickMs,"invalid timings");
  ok(nat(r.finalAdmitted)&&r.finalAdmitted<=r.n&&nat(r.finalQuarantined)&&r.finalQuarantined<=r.n&&r.finalAdmitted+r.finalQuarantined<=r.n,"invalid status counts");
  ok(Number.isFinite(r.coverage)&&r.coverage>=0&&r.coverage<=1&&close(r.coverage*r.horizon,Math.round(r.coverage*r.horizon)),"invalid coverage");
  ok(r.firstDecision===null?r.coverage===0:nat(r.firstDecision)&&r.firstDecision>=1&&r.firstDecision<=r.horizon&&r.coverage>0&&r.coverage*r.horizon<=r.horizon-r.firstDecision+1+1e-10,"invalid first decision");
  rows.push({n:r.n,horizon:r.horizon,complete:r.horizon>=requiredHorizon&&r.finalAdmitted===r.n&&r.finalQuarantined===0&&r.firstDecision!==null});
 }
 return {valid:true,requiredHorizon,rows,fullHorizon:[21,50,100,160].every(n=>rows.some(r=>r.n===n&&r.complete)),scope:"structural check only; deterministic nominal scale"};
}

export function auditContextValidation(archive){
 const {runs,trainingUnits,holdoutUnits,calibration,summary}=archive??{};
 ok([runs,trainingUnits,holdoutUnits].every(x=>Number.isSafeInteger(x)&&x>=100&&x<=1000000),"invalid validation design");
 const {rows,alpha,margin,candidateProfiles,supportedProfiles}=calibration??{};
 ok(Array.isArray(rows)&&rows.length===3&&alpha>0&&alpha<1&&Number.isFinite(margin)&&margin>=0&&margin<1&&calibration.readyForDeployment===false,"invalid calibration report");
 const profileIds=["nominal","mild","degraded"];
 const candidates={},supported={};
 for(const profile of profileIds){
  const rr=rows.filter(r=>r.profile===profile);ok(rr.length===1,"missing or duplicate profile");const r=rr[0];
  for(const [phase,n] of [["training",trainingUnits],["holdout",holdoutUnits]]){
   const x=r[phase],radius=Math.sqrt(Math.log(rows.length/(alpha/2))/(2*n));
   ok(x?.profile===profile&&x.n===n&&Number.isFinite(x.mean)&&x.mean>=0&&x.mean<=1&&close(x.radius,radius)&&close(x.lower,Math.max(0,x.mean-radius)),"calibration bound mismatch");
  }
  ok(close(r.candidate,r.training.lower)&&r.usable===(r.candidate>margin)&&r.holdoutSupported===(r.holdout.lower>=r.training.lower),"calibration decision mismatch");
  if(r.usable)candidates[profile]=r.candidate;if(r.usable&&r.holdoutSupported)supported[profile]=r.candidate;
 }
 const match=(a,b)=>a&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>close(a[k],b[k]));
 ok(match(candidateProfiles,candidates)&&match(supportedProfiles,supported),"profile registry mismatch");
 const laws=["correct","missing_20","optimistic_20","pessimistic_20","attack_correct","attack_missing_20","attack_pessimistic_20"],modes=["fixed","stipulated","calibrated"];
 ok(Array.isArray(summary)&&summary.length===laws.length*modes.length,"incomplete detector validation");
 const rate=x=>Number.isFinite(x)&&x>=0&&x<=1;
 const countRate=x=>rate(x)&&Math.abs(x*runs-Math.round(x*runs))<1e-6;
 const result=[];
 for(const scenario of laws)for(const mode of modes){
  const rr=summary.filter(r=>r.scenario===scenario&&r.mode===mode);ok(rr.length===1,"missing or duplicate detector cell");
  const r=rr[0],attacked=scenario.startsWith("attack");
  ok(r.n===runs&&countRate(r.alarmRate)&&countRate(r.preAttackAlarm)&&[r.missingFraction,r.observedFraction,r.baselineViolationFraction].every(rate)&&close(r.missingFraction+r.observedFraction,1)&&r.baselineViolationFraction<=r.observedFraction,"invalid detector rates");
  if(attacked){
   ok(r.alarmUpper95===null&&countRate(r.detectionRate)&&countRate(r.detectionBy100)&&r.detectionBy100<=r.detectionRate&&r.preAttackAlarm+r.detectionRate<=r.alarmRate+1e-10,"invalid attack outcomes");
   ok(r.detectionRate>0?Number.isFinite(r.meanDelay)&&r.meanDelay>=1&&r.meanDelay<=70:r.meanDelay===null,"invalid mean delay");
  }else{
   ok(r.preAttackAlarm===0&&r.detectionRate===null&&r.detectionBy100===null&&r.meanDelay===null&&close(r.alarmUpper95,eventRateUpper(Math.round(r.alarmRate*runs),runs)),"false-alarm bound mismatch");
  }
  result.push({scenario,mode,alarmRate:r.alarmRate,detectionRate:r.detectionRate,meanDelay:r.meanDelay,baselineViolationFraction:r.baselineViolationFraction});
 }
 return {valid:true,runs,cells:result.length,detectorExecutions:runs*result.length,supportedProfiles:supported,conditionalCalibration:false,scope:"arithmetic consistency only; no proof of predictable conditional calibration"};
}
