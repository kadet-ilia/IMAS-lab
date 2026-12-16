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
