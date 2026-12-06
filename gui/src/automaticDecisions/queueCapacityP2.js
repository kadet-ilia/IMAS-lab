// A6/P2 extension: fixed finite capacity/price/deadline design, not an operational certificate.
// Uses the existing audited P2b/c production kernel; no changes to previous campaigns.
import {coupledConfig,coupledFixture,coupledPolicy,P2_LIMITS} from "./queueFullP2.js";
import {validateHeterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {queueLossCap,runStats,plannedQueueRecords} from "./queueResults.js";
import {auditCoupledRecord} from "./queueP2Audit.js";
export const CAPACITY_PROTOCOL={schema:"queue-p2-capacity-1",root:202612101,diagnosticRoot:202612091,pilot:12,confirm:64,alpha:.05,gateAlpha:.025,effectAlpha:.025,loads:[.6,1,1.4],deadlines:[.1,.25,.6],stress:["nominal","compound"],referenceCapacity:12};
const F=Number.isFinite,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,sum=a=>a.reduce((s,v)=>s+v,0);
export const CAPACITY_ROSTERS=[
 {id:"A",names:["A"],reserve:false},
 {id:"AB",names:["A","B"],reserve:false},
 {id:"ABR-reserve",names:["A","B","R"],reserve:true},
 {id:"ABR-permanent",names:["A","B","R"],reserve:false}
];
export const CAPACITY_CANDIDATES=CAPACITY_ROSTERS.flatMap(r=>[.35,.65,.95,"deadline"].map(price=>({id:r.id+"/"+(price==="deadline"?"deadline":"fixed-"+price),roster:r.id,price:price==="deadline"?null:price,acquisition:price==="deadline"?"deadline":"fixed",base:3,priority:true,on:1,off:0})));
export const CAPACITY_BASELINE="AB/fixed-0.65";
export const CAPACITY_FIELDS=[...Object.keys(P2_LIMITS),"timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","staffCost","staffDrainCost","reserveHours","queries","availableCapacity","operatorRate","Lq","Wq"];
const cells=()=>CAPACITY_PROTOCOL.loads.flatMap(load=>CAPACITY_PROTOCOL.deadlines.flatMap(sla=>CAPACITY_PROTOCOL.stress.map(stress=>({load,sla,stress}))));
const cellKey=u=>[u.load,u.sla,u.stress].join("|");
function checkReps(pilot,confirm){if(!Number.isInteger(pilot)||pilot<2||pilot>32||!Number.isInteger(confirm)||confirm<2||confirm>256)throw Error("Capacity protocol: invalid replications");}
export function capacityPlan(pilot=12,confirm=64){
 checkReps(pilot,confirm);
 const root=pilot===CAPACITY_PROTOCOL.pilot&&confirm===CAPACITY_PROTOCOL.confirm?CAPACITY_PROTOCOL.root:CAPACITY_PROTOCOL.diagnosticRoot;
 return ["pilot","confirm"].flatMap(phase=>cells().flatMap(c=>Array.from({length:phase==="pilot"?pilot:confirm},(_,rep)=>({kind:"queueCapacityP2",phase,...c,rep,root}))));
}
export function capacityUnit(u){
 return {kind:"queueFullP2",phase:u.phase,load:u.load,outage:u.stress==="compound",quality:u.stress==="compound"?"weak":"strong",sla:u.sla,rep:u.rep,root:u.root};
}
export function capacityConfig(u,p,base=coupledConfig(capacityUnit(u))){
 const roster=CAPACITY_ROSTERS.find(r=>r.id===p.roster);if(!roster)throw Error("Unknown roster");
 const operatorSpec=base.operatorSpec.filter(o=>roster.names.includes(o.name)).map(o=>({...o,reserve:roster.reserve&&o.name==="R"}));
 return {...base,operatorSpec,operators:operatorSpec.filter(o=>!o.reserve).length,c:p.price??base.c};
}
export function capacityLossCap(u,p){
 const c=capacityConfig({...u,phase:u.phase??"pilot",rep:u.rep??0,root:u.root??CAPACITY_PROTOCOL.root},p);return queueLossCap(c,"acquisitionQueue")+c.queueSla*sum(c.operatorSpec.map(o=>o.hourly));
}
export function evaluateCapacityUnit(u,{raw=false}={}){
 const f=coupledFixture(capacityUnit(u)),N=f.stream.filter(v=>v.t>=f.c.queueWarmup&&v.t<f.c.queueHorizon).length;
 const policies=[],audit={policies:0,events:0,bookings:0},ledgers=[];
 for(const p of CAPACITY_CANDIDATES){
  const c=validateHeterogeneousQueue(capacityConfig(u,p,f.c));validateQueueAcquisition(c);
  const fixture={...f,c},r=coupledPolicy(fixture,p),a=auditCoupledRecord({fixture,N,policies:[r]});
  for(const k of Object.keys(audit))audit[k]+=a[k];
  if(Math.abs(r.metrics.lossCap-capacityLossCap(u,p))>1e-9)throw Error("Deterministic loss cap mismatch");
  policies.push({id:p.id,metrics:r.metrics});
  if(raw)ledgers.push({fixture,N,policy:r});
 }
 return {unit:u,N,seed:f.c.seed,policies,audit,...(raw?{ledgers}:{})};
}
const direction=m=>["coverage","slaSuccess"].includes(m)?"min":"max";
const inside=(v,cap)=>F(v)&&v>=0&&v<=cap+1e-8*Math.max(1,cap);
const margin=(v,m)=>direction(m)==="min"?v-P2_LIMITS[m]:P2_LIMITS[m]-v;
export function capacityGate(xs,metric,cap,expected,h=null){
 const known=Number.isInteger(expected)&&expected>0&&xs.length===expected&&F(cap)&&cap>=0&&xs.every(v=>inside(v,cap)),observed=known?mean(xs):null,delta=known?margin(observed,metric):null;
 const bound=known&&F(h)&&h>=0?(direction(metric)==="min"?Math.max(0,observed-cap*h):Math.min(cap,observed+cap*h)):null;
 return {metric,direction:direction(metric),limit:P2_LIMITS[metric],cap,n:xs.filter(F).length,observed,margin:delta,bound,empirical:known?delta>=0:null,certified:F(bound)?margin(bound,metric)>=0:null};
}
// Conservative planning size: observed normalized margin is NOT a population margin.
export function capacityPlanningN(normalizedMargin,family,alpha){
 if(!F(normalizedMargin)||normalizedMargin<=0||normalizedMargin>1||!Number.isInteger(family)||family<1||!(alpha>0&&alpha<1))return null;
 const n=Math.ceil(Math.log(family/alpha)/(2*normalizedMargin**2));return Number.isSafeInteger(n)?n:null;
}
function validRecord(r){
 return Number.isInteger(r.N)&&r.N>=0&&r.policies?.length===CAPACITY_CANDIDATES.length&&new Set(r.policies.map(p=>p.id)).size===CAPACITY_CANDIDATES.length&&CAPACITY_CANDIDATES.every(p=>r.policies.some(v=>v.id===p.id&&v.metrics&&v.metrics.N===r.N&&F(v.metrics.lossCap)&&Math.abs(v.metrics.lossCap-capacityLossCap(r.unit,p))<1e-8));
}
const lowMetric=k=>["coverage","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","availableCapacity"].includes(k);
function candidateDomain(groups,p,phase,load,sla){
 const a=groups.filter(g=>g.phase===phase&&g.policy===p.id&&g.load===load&&g.sla===sla),complete=a.length===CAPACITY_PROTOCOL.stress.length&&a.every(g=>g.complete);
 const worst=Object.fromEntries(CAPACITY_FIELDS.map(k=>{const x=a.map(g=>g.stats[k]);return [k,complete&&x.every((v,i)=>F(v.mean)&&v.n===a[i].n)?(lowMetric(k)?Math.min:Math.max)(...x.map(v=>v.mean)):null];}));
 const statuses=a.map(g=>g.status),status=!complete?"incomplete":statuses.includes("empirical_violation")?"empirical_violation":statuses.includes("unresolved")?"unresolved":statuses.every(v=>v==="simulation_bound")?"simulation_bound":"empirical_pass";
 return {policy:p.id,roster:p.roster,price:p.price,acquisition:p.acquisition,phase,load,sla,complete,status,worst,empiricalCells:a.filter(g=>["empirical_pass","simulation_bound"].includes(g.status)).length,certifiedCells:a.filter(g=>g.status==="simulation_bound").length,planningN:complete&&a.every(g=>F(g.planningN))?Math.max(...a.map(g=>g.planningN)):null};
}
export function summarizeCapacity(records,pilot=12,confirm=64){
 const plan=capacityPlan(pilot,confirm),accepted=plannedQueueRecords(records,plan),valid=accepted.valid.filter(validRecord),executionComplete=accepted.complete&&valid.length===plan.length;
 const pilotExpected=plan.filter(u=>u.phase==="pilot").length,pilotComplete=valid.filter(r=>r.unit.phase==="pilot").length===pilotExpected&&records.filter(r=>r.unit.phase==="pilot").length===pilotExpected;
 const family=cells().length*CAPACITY_CANDIDATES.length*Object.keys(P2_LIMITS).length,h=Math.sqrt(Math.log(family/CAPACITY_PROTOCOL.gateAlpha)/(2*confirm)),groups=[];
 const by=new Map();for(const r of valid){const k=r.unit.phase+"|"+cellKey(r.unit);if(!by.has(k))by.set(k,[]);by.get(k).push(r);}
 for(const phase of ["pilot","confirm"])for(const cell of cells())for(const p of CAPACITY_CANDIDATES){
  const n=phase==="pilot"?pilot:confirm,a=(by.get(phase+"|"+cellKey(cell))??[]).map(r=>r.policies.find(v=>v.id===p.id).metrics),complete=a.length===n&&a.every(v=>v.N>0),stats=Object.fromEntries(CAPACITY_FIELDS.map(k=>[k,runStats(a.map(v=>v[k]),.05)]));
  const gates=Object.keys(P2_LIMITS).map(k=>capacityGate(a.map(v=>v[k]),k,k==="lossIncludingDrain"?capacityLossCap(cell,p):1,n,phase==="confirm"&&executionComplete&&complete?h:null));
  const unsafeKnown=complete&&a.every(v=>F(v.unsafe)&&v.unsafe>=0),unsafeViolation=a.some(v=>F(v.unsafe)&&v.unsafe>0);
  const status=!complete?"incomplete":unsafeViolation||gates.some(v=>v.empirical===false)?"empirical_violation":!unsafeKnown||gates.some(v=>v.empirical===null)?"unresolved":phase==="confirm"&&executionComplete&&gates.every(v=>v.certified===true)?"simulation_bound":"empirical_pass";
  const normalized=gates.map(g=>F(g.margin)&&g.cap>0?g.margin/g.cap:null),planningN=complete&&normalized.every(F)?capacityPlanningN(Math.min(...normalized),family,CAPACITY_PROTOCOL.gateAlpha):null;
  groups.push({...cell,phase,policy:p.id,n,observedReps:a.length,complete,stats,gates,status,planningN});
 }
 const domains=[],decisions=[];
 for(const load of CAPACITY_PROTOCOL.loads)for(const sla of CAPACITY_PROTOCOL.deadlines){
  const a=CAPACITY_CANDIDATES.map(p=>candidateDomain(groups,p,"pilot",load,sla)),b=CAPACITY_CANDIDATES.map(p=>candidateDomain(groups,p,"confirm",load,sla));domains.push(...a,...b);
  const eligible=a.filter(g=>g.complete&&g.status==="empirical_pass"&&F(g.worst.lossIncludingDrain)).sort((x,y)=>x.worst.lossIncludingDrain-y.worst.lossIncludingDrain||x.policy.localeCompare(y.policy));
  const selected=pilotComplete?eligible[0]?.policy??null:null,chosen=b.find(g=>g.policy===selected)??null,baseline=b.find(g=>g.policy===CAPACITY_BASELINE);
  decisions.push({load,lambda:load*CAPACITY_PROTOCOL.referenceCapacity,sla,selected,pilotEligible:eligible.length,confirmation:chosen,baseline});
 }
 // Paired block average over all 18 cells; fixed baseline versus deadline with same AB roster.
 const contrasts=[];
 const pairs=[{id:"deadline-vs-fixed",a:"AB/deadline",b:CAPACITY_BASELINE},{id:"reserve-vs-permanent",a:"ABR-reserve/deadline",b:"ABR-permanent/deadline"}];
 for(const p of pairs)for(const metric of ["timelyCorrect","slaSuccess","coverage"]){
  const ds=Array.from({length:confirm},(_,rep)=>{const a=valid.filter(r=>r.unit.phase==="confirm"&&r.unit.rep===rep);const d=a.map(r=>{const x=r.policies.find(v=>v.id===p.a).metrics[metric],y=r.policies.find(v=>v.id===p.b).metrics[metric];return inside(x,1)&&inside(y,1)?x-y:null});return a.length===cells().length&&a.every(r=>r.N>0)&&d.every(F)?mean(d):null;});
  const stats=runStats(ds,CAPACITY_PROTOCOL.effectAlpha/6),half=executionComplete&&stats.n===confirm?Math.sqrt(2*Math.log(6/CAPACITY_PROTOCOL.effectAlpha)/confirm):null;
  contrasts.push({...p,metric,...stats,hoeffdingLower:F(half)?Math.max(-1,stats.mean-half):null,strictPositive:F(half)&&stats.mean-half>0,scope:"paired_equal_cell_block; six_one_sided_tests"});
 }
 return {schema:CAPACITY_PROTOCOL.schema,protocol:{...CAPACITY_PROTOCOL,root:plan[0].root,pilot,confirm,frozen:pilot===12&&confirm===64,gateFamily:family,h},pilotComplete,complete:executionComplete,expected:plan.length,completed:valid.length,groups,domains,decisions,contrasts,operationalApproval:false,scope:"finite_compound_stress_domain_only"};
}
