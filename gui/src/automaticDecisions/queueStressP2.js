// P2f: orthogonal resource stress research. Separate from P2e certification.
import {coupledFixture,coupledPolicy} from "./queueFullP2.js";
import {capacityConfig,CAPACITY_CANDIDATES} from "./queueCapacityP2.js";
import {validateHeterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {auditCoupledRecord} from "./queueP2Audit.js";
import {plannedQueueRecords,runStats} from "./queueResults.js";
export const STRESS_P2={schema:"queue-p2-stress-1",root:202612161,diagnosticRoot:202612162,reps:64,load:1,sla:[.25,.6],outage:["none","independent","common"],quality:["strong","weak"],price:[.035,.105],resource:["normal","limited"],policies:["ABR-permanent/deadline","ABR-reserve/deadline"],alpha:.05};
export const STRESS_FIELDS=["coverage","failureAll","endFN","endFP","slaSuccess","timelyCorrect","timelyCorrectThreat","lossIncludingDrain","staffCost","reserveHours","queries","availableCapacity"];
const F=Number.isFinite,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const cells=()=>STRESS_P2.sla.flatMap(sla=>STRESS_P2.outage.flatMap(outage=>STRESS_P2.quality.flatMap(quality=>STRESS_P2.price.flatMap(price=>STRESS_P2.resource.map(resource=>({sla,outage,quality,price,resource}))))));
const key=u=>[u.sla,u.outage,u.quality,u.price,u.resource].join("|");
export function stressPlan(reps=STRESS_P2.reps){
 if(!Number.isInteger(reps)||reps<2||reps>STRESS_P2.reps)throw Error("Invalid stress repetitions");
 const root=reps===STRESS_P2.reps?STRESS_P2.root:STRESS_P2.diagnosticRoot;
 return Array.from({length:reps},(_,rep)=>cells().map(v=>({kind:"queueStressP2",phase:"confirm",load:STRESS_P2.load,...v,rep,root}))).flat();
}
export function stressFixture(u){
 const f=coupledFixture({...u,kind:"queueFullP2",outage:u.outage!=="none"});
 const c={...f.c,pomdpAgents:f.c.pomdpAgents.map(a=>({...a,cost:u.price,...(u.resource==="limited"?{capacity:1,initialTokens:1,refill:2}:{})}))};
 // Identical marginal law for the operators, but shared paths for common-cause failures.
 // No future repair times are exposed to decisions.
 const outages=u.outage==="common"?Object.fromEntries(c.operatorSpec.map(o=>[o.name,f.outages.A.map(v=>({...v}))])):f.outages;
 return {...f,c,outages};
}
export function evaluateStressUnit(u,{raw=false}={}){
 const f=stressFixture(u),N=f.stream.filter(v=>v.t>=f.c.queueWarmup&&v.t<f.c.queueHorizon).length,policies=[],ledgers=[],audit={policies:0,events:0,bookings:0};
 for(const id of STRESS_P2.policies){const p=CAPACITY_CANDIDATES.find(v=>v.id===id),c=validateHeterogeneousQueue(capacityConfig(u,p,f.c));validateQueueAcquisition(c);
  const fixture={...f,c},r=coupledPolicy(fixture,p),a=auditCoupledRecord({fixture,N,policies:[r]});for(const k of Object.keys(audit))audit[k]+=a[k];policies.push({id,metrics:r.metrics});if(raw)ledgers.push({fixture,N,policy:r});
 }
 return {unit:u,N,seed:f.c.seed,policies,audit,...(raw?{ledgers}:{})};
}
const effects=[["outage","none","independent"],["outage","independent","common"],["quality","strong","weak"],["price",.035,.105],["resource","normal","limited"]];
const probability=["coverage","slaSuccess","timelyCorrect"];
export function summarizeStress(records,reps=64){
 const plan=stressPlan(reps),a=plannedQueueRecords(records,plan),valid=a.valid.filter(r=>Number.isInteger(r.N)&&r.N>=0&&r.policies?.length===STRESS_P2.policies.length&&STRESS_P2.policies.every(id=>r.policies.filter(v=>v.id===id&&v.metrics?.N===r.N&&v.metrics.unsafe===0).length===1)),complete=a.complete&&valid.length===plan.length,by=new Map(valid.map(r=>[r.unit.rep+"|"+key(r.unit),r]));
 const groups=cells().flatMap(c=>STRESS_P2.policies.map(policy=>{
  const rows=Array.from({length:reps},(_,rep)=>by.get(rep+"|"+key(c))?.policies.find(v=>v.id===policy).metrics).filter(Boolean);
  return {...c,policy,complete:rows.length===reps&&rows.every(v=>v.N>0),stats:Object.fromEntries(STRESS_FIELDS.map(k=>[k,runStats(rows.map(v=>v[k]),.05)]))};
 }));
 const family=effects.length*STRESS_P2.policies.length*probability.length,h=Math.sqrt(2*Math.log(2*family/STRESS_P2.alpha)/reps);
 const contrasts=effects.flatMap(([factor,from,to])=>STRESS_P2.policies.flatMap(policy=>STRESS_FIELDS.map(metric=>{
  const cs=cells().filter(c=>c[factor]===from),ds=Array.from({length:reps},(_,rep)=>{
   const d=cs.map(c=>{const x=by.get(rep+"|"+key(c))?.policies.find(v=>v.id===policy).metrics,y=by.get(rep+"|"+key({...c,[factor]:to}))?.policies.find(v=>v.id===policy).metrics;
    if(!x||!y||!x.N||!y.N||!F(x[metric])||!F(y[metric])||probability.includes(metric)&&(!(x[metric]>=0&&x[metric]<=1)||!(y[metric]>=0&&y[metric]<=1)))return null;return y[metric]-x[metric];});
   return d.every(F)?mean(d):null;
  }),stats=runStats(ds,probability.includes(metric)?STRESS_P2.alpha/family:.05),strict=complete&&reps===STRESS_P2.reps&&stats.n===reps&&probability.includes(metric);
  return {factor,from,to,policy,metric,...stats,hoeffdingLow:strict?Math.max(-1,stats.mean-h):null,hoeffdingHigh:strict?Math.min(1,stats.mean+h):null,strictDirection:strict?(stats.mean-h>0?"positive":stats.mean+h<0?"negative":"unresolved"):"not_evaluated",scope:probability.includes(metric)?"fixed_family_block_average":"descriptive"};
 })));
 return {schema:STRESS_P2.schema,protocol:{...STRESS_P2,reps,root:plan[0].root,frozen:reps===64,family,h},complete,completed:valid.length,expected:plan.length,groups,contrasts,operationalApproval:false};
}
