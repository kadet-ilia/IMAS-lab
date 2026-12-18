// Audit complete dynamic E1 archives before reporting constrained comparisons.
// Bounds are on run-level means, not on independent ticks or individual agents.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const same=(a,b)=>Math.abs(a-b)<=1e-10;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const arms=["global","global-third","fixed-hybrid","bank"];
export function boundedMeanUpperT3(m,n,delta){
 ok(unit(m)&&Number.isSafeInteger(n)&&n>0&&Number.isFinite(delta)&&delta>0&&delta<1,"invalid confidence input");
 if(m===1)return 1;
 if(m===0)return Math.min(1,-Math.expm1(Math.log(delta)/n)+2*Number.EPSILON);
 const target=-Math.log(delta)/n;
 const divergence=p=>m*Math.log(m/p)+(1-m)*(Math.log1p(-m)-Math.log1p(-p));
 let lo=m,hi=1;
 for(let i=0;i<60;i++){const mid=(lo+hi)/2;if(mid===lo||mid===hi)break;if(divergence(mid)>=target)hi=mid;else lo=mid;}
 return Math.min(1,hi+2*Number.EPSILON);
}
export function auditDynamicRosterT3(raw,{beta=.1,alpha=.05,minCoverage=.2,maxWrong=.05,maxQuarantine=.05,maxMiss=.05}={}){
 const {seed,runs,n,losses,horizon,rows}=raw??{};
 ok(Number.isSafeInteger(seed)&&Number.isSafeInteger(runs)&&runs>0&&[21,50,100,160].includes(n)&&horizon===160&&Array.isArray(losses)&&losses.length>0&&new Set(losses).size===losses.length&&losses.every(x=>[0,.1,.2].includes(x)),"invalid design");
 ok(raw.traceVersion===2&&JSON.stringify(raw.arms)===JSON.stringify(arms)&&Array.isArray(rows)&&rows.length===runs*losses.length*arms.length&&Number.isFinite(beta)&&beta>=0&&alpha>0&&alpha<1&&[minCoverage,maxWrong,maxQuarantine,maxMiss].every(unit),"invalid or incomplete plan");
 const f=Math.floor(n*.2),groups=Math.floor(n*.65),seen=new Set(),cells=new Map(),paired=new Map();
 for(const r of rows){
  ok(r.n===n&&losses.includes(r.loss)&&arms.includes(r.arm)&&nat(r.run)&&r.run<runs,"off-plan row");
  const key=JSON.stringify([r.loss,r.run,r.arm]);ok(!seen.has(key),"duplicate realization");seen.add(key);
  const p=r.passport,m=r.metrics,bank=r.arm==="bank",expectedRisk=r.arm==="global-third"?.05/3:.05;
  ok(p?.version===(bank?"t3-e1-bank-0.14.0":"t3-e1-0.13.0")&&p.seed===seed&&p.runIndex===r.run&&p.faultBound===f&&p.groupFaultBound===f&&p.actualFaultCountOffline===f&&p.model?.horizon===horizon&&p.decision_timing==="pre_evidence"&&p.quarantine_scope==="decision_only","passport mismatch");
  ok(same(p.model.systemRisk,bank?expectedRisk:expectedRisk/2),"risk mismatch");
  const domains=p.dynamicTopology?.domains;
  ok(p.dynamicTopology?.version==="switching-domains-v1"&&Array.isArray(domains)&&domains.length===3&&domains.every(d=>Array.isArray(d)&&d.length===n&&d.every(v=>v===0||v===1)&&d.reduce((a,b)=>a+b,0)===Math.round(n*.5)),"invalid domains");
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)ok(domains[i].some((v,k)=>v!==domains[j][k])&&domains[i].some((v,k)=>v===domains[j][k]),"duplicate partition");
  const members=p.rosterBank?.members;
  if(bank){
   ok(p.rosterBank.version==="t3-roster-bank-0.14.0"&&p.rosterBank.operationalAuthorization===false&&same(p.rosterBank.totalRisk,.05)&&Array.isArray(members)&&members.length===3&&members.every((v,i)=>v.id===["global","hybrid0","hybrid1"][i]&&v.groups===(i===0?n-1:groups)&&same(v.risk,.05/3)&&same(v.qualification.risk,.05/6)),"invalid bank allocation");
  }else ok(!p.rosterBank&&(r.arm==="fixed-hybrid"?p.localRoster?.size===groups&&p.localRoster.mode==="hybrid":!p.localRoster),"invalid fixed arm");
  ok(Array.isArray(r.trace)&&r.trace.length===horizon,"missing tick trace");
  let last=null,lastHonest=0,lastByzantine=0;
  for(let i=0;i<horizon;i++){
   const t=r.trace[i],active=i>=40&&i<120;
   ok(t.tick===i+1&&typeof t.accepted==="boolean"&&typeof t.correct==="boolean"&&(!t.correct||t.accepted)&&nat(t.admitted)&&t.admitted<=n&&(!t.accepted||t.admitted>2*f)&& (active?[0,1,2].includes(t.regime):t.regime===null),"invalid tick");
   ok([t.honestAdmitted,t.byzantineAdmitted,t.honestQuarantined,t.byzantineQuarantined].every(nat)&&t.honestAdmitted<=n-f&&t.byzantineAdmitted<=f&&t.honestAdmitted+t.byzantineAdmitted===t.admitted&&t.honestQuarantined>=lastHonest&&t.honestQuarantined<=n-f&&t.byzantineQuarantined>=lastByzantine&&t.byzantineQuarantined<=f,"invalid class or latched quarantine ledger");
   lastHonest=t.honestQuarantined;lastByzantine=t.byzantineQuarantined;
   if(active&&(i-40)%20!==0)ok(t.regime===r.trace[i-1].regime,"off-grid topology switch");
   if(bank){const b=t.bank;ok(b&&Object.keys(b.selected).sort().join(",")==="global,hybrid0,hybrid1"&&Object.values(b.selected).every(nat)&&[b.vetoed,b.unqualified,b.switches].every(nat)&&b.switches<=n,"invalid bank counters");const selected=Object.values(b.selected).reduce((s,x)=>s+x,0);ok(selected+b.vetoed+b.unqualified===n&&(last===null?t.admitted===0:t.admitted<=last),"bank mass or causal timing mismatch");last=selected;}
   else ok(t.bank===null,"unexpected bank diagnostics");
  }
  const signature=JSON.stringify([domains,r.trace.map(t=>t.regime)]),pk=JSON.stringify([r.loss,r.run]);
  if(paired.has(pk))ok(paired.get(pk)===signature,"unpaired topology");else paired.set(pk,signature);
  const coverage=r.trace.filter(t=>t.accepted).length/horizon,correct=r.trace.filter(t=>t.correct).length/horizon;
  const premature=r.trace[49].byzantineQuarantined,detected=lastByzantine-premature;
  ok(m?.run===r.run&&m.method==="m5_full"&&same(m.decision_coverage,coverage)&&same(m.probability_correct,correct)&&same(m.detection_rate,detected/f)&&m.false_honest_count===lastHonest&&m.premature_byzantine_isolations===premature,"metric mismatch");
  ok(Array.isArray(r.phases)&&r.phases.length===3,"phase missing");
  for(const [i,[from,to]] of [[1,40],[41,120],[121,160]].entries()){const t=r.trace.slice(from-1,to),p=r.phases[i];ok(p.from===from&&p.to===to&&same(p.coverage,t.filter(x=>x.accepted).length/t.length)&&same(p.correct,t.filter(x=>x.correct).length/t.length),"phase mismatch");}
  const k=JSON.stringify([r.loss,r.arm]);if(!cells.has(k))cells.set(k,[]);cells.get(k).push({coverage,wrong:coverage-correct,quarantine:Number(m.false_honest_count>0),miss:Number(m.detection_rate<1),run:r.run});
 }
 // Family of 4 one-sided endpoints per cell; Bonferroni, arbitrary dependence between cells.
 const delta=alpha/(4*arms.length*losses.length),radius=Math.sqrt(Math.log(1/delta)/(2*runs));
 const upper=m=>boundedMeanUpperT3(m,runs,delta);
 const zeroEventRuns=cap=>cap===0?null:cap===1?1:Math.ceil(Math.log(delta)/Math.log1p(-cap));
 const scenarios=losses.map(loss=>{
  const alternatives=arms.map(arm=>{const a=cells.get(JSON.stringify([loss,arm]));ok(a?.length===runs,"missing cell");
   const coverage=mean(a.map(x=>x.coverage)),wrong=mean(a.map(x=>x.wrong)),abstain=1-coverage;
   const bounds={coverageLower:Math.max(0,1-upper(1-coverage)),wrongUpper:upper(wrong),quarantineUpper:upper(mean(a.map(x=>x.quarantine))),missUpper:upper(mean(a.map(x=>x.miss)))};
   const passes=bounds.coverageLower>=minCoverage&&bounds.wrongUpper<=maxWrong&&bounds.quarantineUpper<=maxQuarantine&&bounds.missUpper<=maxMiss;
   return {arm,coverage,wrong,abstain,loss:wrong+beta*abstain,bounds,statisticalGate:passes?"passes_declared_synthetic_bounds":"not_certified"};
  });
  const eligible=alternatives.filter(x=>x.statisticalGate==="passes_declared_synthetic_bounds").sort((a,b)=>a.loss-b.loss);
  return {loss,alternatives,selected:eligible[0]?.arm??null,selectionScope:"descriptive minimizer among simultaneous gates; not field acceptance"};
 });
 return {seed,runs,n,alpha,delta,hoeffdingRadius:radius,method:"one-sided Bernoulli-mgf KL inversion for bounded run scores",minimumZeroEventRuns:{wrong:zeroEventRuns(maxWrong),quarantine:zeroEventRuns(maxQuarantine),miss:zeroEventRuns(maxMiss)},beta,requirements:{minCoverage,maxWrong,maxQuarantine,maxMiss},scenarios,operationalAuthorization:false,scope:"run-level synthetic bounds conditional on independent repetitions; no claim of actual infeasibility from a missing certificate"};
}
