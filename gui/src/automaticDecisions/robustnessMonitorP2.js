// Prospective fixed-horizon full-label audit; only generated audit counts
// enter the gate. Known synthetic law is used for generation and evaluation.
import {exactExt,lawsExt,calibration,seedFor,loss,spaceSize} from "./extendedModel.js";
import {random,multinomial} from "./kernel.js";
import {criteria,tvBounds,marginThresholds,metricsFor} from "./robustnessResults.js";
const sum=a=>a.reduce((s,v)=>s+v,0);
export const MONITOR_EPOCHS=6;
export function validateRobustMonitor(c){
 if(typeof c.rpMonitor!=="boolean"||!Number.isInteger(c.rpAuditN)||c.rpAuditN<200||c.rpAuditN>200000)throw Error("P2: аудит 200–200000 на класс");
 if(c.rpMonitor&&(c.reps>8||spaceSize(c)>216))throw Error("P2: мониторинг до 8 повторов и 216 наблюдаемых состояний");
}
export function auditGate(c,counts,actions,alpha){
 const K=actions.length,N=counts.map(sum),L=Math.max(c.b,c.f,c.d,c.c),weights=[1-c.prior,c.prior],thresholds=marginThresholds(L);
 if(!K||actions.some(a=>![0,1,2].includes(a))||counts.length!==2||counts.some((r,x)=>r.length!==K||!N[x]||r.some(v=>!Number.isInteger(v)||v<0))||!(alpha>0&&alpha<1))throw Error("P2: malformed audit");
 const p=counts.map((r,x)=>r.map(v=>weights[x]*v/N[x])),r={loss:0,coverage:0,miss:0,false:0,violation:0,slackMass:thresholds.map(()=>0)};
 for(let i=0;i<K;i++){
  const a=actions[i],z0=p[0][i],z1=p[1][i],z=z0+z1,w=z0*loss(c,a,0)+z1*loss(c,a,1);r.loss+=w;
  if(a===2)continue;r.coverage+=z;if(a===0)r.miss+=z1;else r.false+=z0;
  if(z>0){const s=c.c-w/z;if(s<0)r.violation+=z;thresholds.forEach((t,j)=>{if(s<t+1e-12)r.slackMass[j]+=z;});}
 }
 r.fn=r.miss/c.prior;r.fp=r.false/(1-c.prior);
 // Union across both class-conditional empirical laws; no assumption that
 // the candidate is fixed before earlier epochs, only before its own audit.
 const classTV=N.map(n=>Math.min(1,Math.sqrt((K*Math.LN2+Math.log(2/alpha))/(2*n)))),epsilon=weights[0]*classTV[0]+weights[1]*classTV[1];
 const upper=tvBounds(c,r,epsilon),optimistic={loss:Math.max(0,r.loss-L*epsilon),coverage:Math.min(1,r.coverage+epsilon),fn:Math.max(0,r.fn-epsilon/c.prior),fp:Math.max(0,r.fp-epsilon/(1-c.prior)),violation:0};
 return {N,K,alpha,classTV,epsilon,empirical:r,conservative:upper,optimistic,certified:criteria(c,upper).status==="admissible",observedViolation:criteria(c,optimistic).status==="violated",limiting:criteria(c,upper).failed};
}
export function robustMonitorStudy(c,unit,selectedFactors){
 const conf={...c,stress:"none",eta:0,seed:seedFor(c.seed,unit.rep)},q=lawsExt(conf).nominal,alpha=c.rpAlpha/(MONITOR_EPOCHS*c.reps),trace=[];
 let active=false,deployed=null;
 for(let epoch=0;epoch<MONITOR_EPOCHS;epoch++){
  const stress=epoch>=2&&epoch<4,compound=Object.fromEntries(selectedFactors.map(k=>[k,stress?1:0]));
  const trainSeed=seedFor(conf.seed,10001+2*epoch),auditSeed=seedFor(conf.seed,10002+2*epoch);
  // If revoked, a fresh candidate is fitted on separate marginal audits of the
  // current training generator; contamination affects training, not holdout.
  const laws=lawsExt(conf,compound),training=laws.test.map((row,x)=>row.map((v,g)=>v.map((p,j)=>(1-(compound.contamination??0))*p+(compound.contamination??0)*+(j===(x===0?conf.groups[g]:0)))));
  const candidate=active?deployed:calibration(conf,training,trainSeed);
  const model=exactExt(conf,candidate,false,true,{robustness:true,p2:true,p2Monitor:true,compound}),law=model.p2Evidence.monitorLaw,weights=[1-c.prior,c.prior],rng=random(auditSeed);
  const audit=law.joint.map((row,x)=>{const p=row.map(v=>v/weights[x]),total=sum(p);return multinomial(c.rpAuditN,p.map(v=>v/total),rng);});
  const gate=auditGate(c,audit,law.actions,alpha),v=metricsFor(model.comparison.find(v=>v.method===6),c),deployedTruth=active?{loss:v.loss,coverage:v.coverage,fn:v.fn,fp:v.fp,violation:v.violation}:{loss:c.c,coverage:0,fn:0,fp:0,violation:0},next=gate.certified;
  trace.push({epoch,phase:stress?"compound":"nominal",active,nextActive:next,event:active&&!next?"revoke":!active&&next?"admit":"hold",candidateFit:active?"frozen":"independent_recovery_training",trainSeed:active?null:trainSeed,auditSeed,counts:candidate,auditCounts:audit,actions:law.actions,gate,deployedTruth,candidateTruth:{loss:v.loss,coverage:v.coverage,fn:v.fn,fp:v.fp,violation:v.violation},truthStatus:criteria(c,v).status,scope:"gate_for_current_law_not_future_shift"});
  active=next;deployed=next?candidate:null;
 }
 return {unit,trace,alpha,scope:"fixed_horizon_conditional_audit_union_bound_full_labels_known_prior",warning:"Сначала эскалация; решение после аудита действует со следующего блока. После сдвига прежний сертификат не переносится автоматически. Эскалация — аварийное действие, а не выполнение требования автоматизации. Синтетическая полная разметка и известный приор; не полевой мониторинг."};
}
