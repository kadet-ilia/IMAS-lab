import {SELECTED_PROTOCOL as P} from "./queueSelectedProtocol.js";
import {capacityUnit,capacityConfig,capacityLossCap,CAPACITY_CANDIDATES,capacityGate} from "./queueCapacityP2.js";
import {coupledFixture,coupledPolicy,P2_LIMITS} from "./queueFullP2.js";
import {validateHeterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {auditCoupledRecord} from "./queueP2Audit.js";
import {plannedQueueRecords,runStats} from "./queueResults.js";
const F=Number.isFinite,metrics=Object.keys(P.limits),low=k=>["coverage","slaSuccess"].includes(k);
const cell=u=>[u.load,u.sla,u.stress,u.policy].join("|");
export function selectedPlan(reps=P.reps){
 if(!Number.isInteger(reps)||reps<2||reps>P.reps)throw Error("Invalid selected confirmation n");
 const root=reps===P.reps?P.root:P.diagnosticRoot;
 return P.selected.flatMap(v=>P.stress.flatMap(stress=>Array.from({length:reps},(_,rep)=>({kind:"queueSelectedConfirm",phase:"confirm",...v,stress,rep,root}))));
}
export function evaluateSelectedUnit(unit,{raw=false}={}){
 const p=CAPACITY_CANDIDATES.find(v=>v.id===unit.policy);if(!p)throw Error("Unknown selected policy");
 const f=coupledFixture(capacityUnit(unit)),c=validateHeterogeneousQueue(capacityConfig(unit,p,f.c));validateQueueAcquisition(c);
 const fixture={...f,c},N=f.stream.filter(v=>v.t>=c.queueWarmup&&v.t<c.queueHorizon).length,r=coupledPolicy(fixture,p),audit=auditCoupledRecord({fixture,N,policies:[r]});
 if(Math.abs(r.metrics.lossCap-capacityLossCap(unit,p))>1e-8)throw Error("Loss range mismatch");
 return {unit,N,seed:f.c.seed,metrics:r.metrics,audit,...(raw?{fixture,policy:r}:{})};
}
// Known empty classes get pessimistic endpoints ONLY in the prespecified population variable.
// Invalid or unobserved metrics for a nonempty class invalidate inference.
export function conservativeMetric(m,k,cap){
 if(!m||!Number.isInteger(m.N)||m.N<0||!Number.isInteger(m.n0)||!Number.isInteger(m.n1)||m.n0<0||m.n1<0||m.n0+m.n1!==m.N||!F(cap)||cap<0)return null;
 const empty=m.N===0||k==="endFN"&&m.n1===0||k==="endFP"&&m.n0===0;
 if(empty)return m[k]===null?low(k)?0:cap:null;
 const v=m[k];return F(v)&&v>=0&&v<=cap+1e-8*Math.max(1,cap)?v:null;
}
export function summarizeSelected(records,reps=P.reps){
 const plan=selectedPlan(reps),a=plannedQueueRecords(records,plan),frozen=reps===P.reps,complete=a.complete&&a.valid.every(r=>{const p=CAPACITY_CANDIDATES.find(v=>v.id===r.unit.policy);return r.metrics&&r.N===r.metrics.N&&F(r.metrics.lossCap)&&Math.abs(r.metrics.lossCap-capacityLossCap(r.unit,p))<1e-8&&r.metrics.unsafe===0&&metrics.every(k=>F(conservativeMetric(r.metrics,k,k==="lossIncludingDrain"?r.metrics.lossCap:1)));});
 const family=P.selected.length*P.stress.length*metrics.length;if(family!==P.family||metrics.some(k=>P.limits[k]!==P2_LIMITS[k]))throw Error("Protocol drift");
 const h=Math.sqrt(Math.log(family/P.alpha)/(2*reps)),by=new Map();for(const r of a.valid){const k=cell(r.unit);if(!by.has(k))by.set(k,[]);by.get(k).push(r);}
 const groups=P.selected.flatMap(v=>P.stress.map(stress=>{
  const u={...v,stress,phase:"confirm",root:plan[0].root},p=CAPACITY_CANDIDATES.find(z=>z.id===v.policy),rows=by.get(cell(u))??[];
  const valid=rows.length===reps&&rows.every(r=>r.metrics?.unsafe===0&&r.N===r.metrics.N&&F(r.metrics.lossCap)&&Math.abs(r.metrics.lossCap-capacityLossCap(r.unit,p))<1e-8);
  const gates=metrics.map(k=>{const cap=k==="lossIncludingDrain"?capacityLossCap(u,p):1,vals=rows.map(r=>conservativeMetric(r.metrics,k,cap)),g=capacityGate(vals,k,cap,reps,frozen&&complete&&valid?h:null);return {...g,observedDefined:runStats(rows.map(r=>r.metrics?.[k]),.05),emptyPessimistic:rows.filter(r=>r.metrics&&(r.metrics.N===0||k==="endFN"&&r.metrics.n1===0||k==="endFP"&&r.metrics.n0===0)).length};});
  const empirical=valid&&gates.every(g=>g.empirical===true),status=!valid?"incomplete":gates.some(g=>g.empirical===null)?"unresolved":!empirical?"empirical_violation":frozen&&complete&&gates.every(g=>g.certified===true)?"simulation_bound":"empirical_pass";
  return {...u,n:rows.length,status,gates,timelyCorrect:runStats(rows.map(r=>r.metrics?.timelyCorrect),.05)};
 }));
 const decisions=P.selected.map(v=>{const a=groups.filter(g=>g.policy===v.policy&&g.load===v.load&&g.sla===v.sla);return {...v,status:a.every(g=>g.status==="simulation_bound")?"simulation_bound":a.some(g=>g.status==="empirical_violation")?"empirical_violation":a.some(g=>["incomplete","unresolved"].includes(g.status))?"unresolved":"empirical_pass",gatesPassed:a.flatMap(g=>g.gates).filter(g=>g.certified===true).length,totalGates:12};});
 return {schema:P.schema,protocol:{...P,reps,root:plan[0].root,frozen,h},complete,completed:a.valid.length,expected:plan.length,groups,decisions,operationalApproval:false};
}
