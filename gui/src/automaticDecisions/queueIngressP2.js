// P2g: one finite FCFS ingress station coupled to the audited IMAS/operator kernel.
// Original arrival deadline survives upstream delay; no reset at handoff.
import {SELECTED_PROTOCOL} from "./queueSelectedProtocol.js";
import {capacityConfig,CAPACITY_CANDIDATES,capacityUnit} from "./queueCapacityP2.js";
import {coupledFixture} from "./queueFullP2.js";
import {processHeterogeneousQueue,QUEUE_POLICIES,validateHeterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {eventQueueMetrics,queueLossCap,plannedQueueRecords,runStats} from "./queueResults.js";
import {auditCoupledRecord} from "./queueP2Audit.js";
import {seedFor} from "./extendedModel.js";
import {networkRng} from "./queueNetworkP2.js";
export const INGRESS_P2={schema:"queue-p2-ingress-1",root:202612171,diagnosticRoot:202612172,reps:64,alpha:.05,timeCost:.1,variants:[{id:"direct",mu:null,K:null},{id:"fast",mu:30,K:4},{id:"congested",mu:12,K:4}]};
export const INGRESS_FIELDS=["coverage","failureAll","endFN","endFP","slaSuccess","timelyCorrect","timelyCorrectThreat","lossIncludingDrain","ingressRejected","ingressTimeout","ingressDelay","operatorEscalationRate","networkCost"];
const F=Number.isFinite,sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null,ratio=(a,b)=>b>0?a/b:null;
export function ingressPath(stream,D,variant,seed){
 if(!F(D)||D<=0||!stream.every((v,i)=>F(v.t)&&v.t>=0&&Number.isInteger(v.id)&&v.id>=0&&(i===0||v.t>=stream[i-1].t))||new Set(stream.map(v=>v.id)).size!==stream.length)throw Error("Invalid ingress stream");
 if(variant.id==="direct")return {delivered:stream.map(v=>({...v,originT:v.t})),events:stream.map(v=>({id:v.id,t:v.t,start:v.t,finish:v.t,outcome:"delivered",service:0}))};
 if(!F(variant.mu)||variant.mu<=0||!Number.isInteger(variant.K)||variant.K<1)throw Error("Invalid ingress resource");
 const r=networkRng(seed),events=[],delivered=[],q=[];let active=null;
 const finish=(v,outcome,t)=>{events.push({id:v.id,t:v.originT,start:v.start??null,finish:t,outcome,service:v.ingressWork});if(outcome==="delivered"){const {ingressWork,due,start,complete,...job}=v;delivered.push({...job,t});}};
 const begin=t=>{if(!active&&q.length){const v=q.shift();v.start=t;v.complete=t+v.ingressWork;active=v;}};
 const advance=to=>{for(;;){const t=Math.min(active?.complete??Infinity,active?.due??Infinity,...q.map(v=>v.due));if(!F(t)||t>to)break;
  if(active&&active.complete<=t){finish(active,"delivered",t);active=null;}else if(active&&active.due<=t){finish(active,"timeout",t);active=null;}
  for(let i=q.length-1;i>=0;i--)if(q[i].due<=t){finish(q.splice(i,1)[0],"timeout",t);}
  begin(t);
 }};
 for(const x of stream){const v={...x,originT:x.t,due:x.t+D,ingressWork:-Math.log(r())/variant.mu};advance(v.t);if(q.length+Number(!!active)>=variant.K)finish(v,"rejected",v.t);else {q.push(v);begin(v.t);}}
 advance(Infinity);
 if(events.length!==stream.length||new Set(events.map(v=>v.id)).size!==stream.length||delivered.length!==events.filter(v=>v.outcome==="delivered").length)throw Error("Ingress balance");
 // Independent interval check: accepted occupancy and single-server non-overlap.
 const changes=[],services=[];for(const e of events){if(e.finish<e.t||e.finish>e.t+D+1e-10||e.outcome==="delivered"&&(!F(e.start)||Math.abs(e.finish-e.start-e.service)>1e-9))throw Error("Ingress deadline/service");
  if(e.outcome!=="rejected"){changes.push([e.t,1],[e.finish,-1]);if(F(e.start))services.push([e.start,e.finish]);}}
 changes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let occupancy=0;for(const [,d] of changes){occupancy+=d;if(occupancy<0||occupancy>variant.K)throw Error("Ingress capacity");}if(occupancy!==0)throw Error("Ingress drain");
 services.sort((a,b)=>a[0]-b[0]);if(services.some((v,i)=>i>0&&v[0]<services[i-1][1]-1e-10))throw Error("Ingress service overlap");
 return {events,delivered};
}
const cells=()=>SELECTED_PROTOCOL.selected.flatMap(v=>SELECTED_PROTOCOL.stress.flatMap(stress=>INGRESS_P2.variants.map(n=>({...v,stress,network:n.id}))));
const key=u=>[u.load,u.sla,u.policy,u.stress,u.network].join("|");
export function ingressPlan(reps=64){
 if(!Number.isInteger(reps)||reps<2||reps>64)throw Error("Invalid ingress replications");
 return Array.from({length:reps},(_,rep)=>cells().map(v=>({kind:"queueIngressP2",phase:"confirm",...v,rep,root:reps===64?INGRESS_P2.root:INGRESS_P2.diagnosticRoot}))).flat();
}
export function evaluateIngressUnit(u,{raw=false}={}){
 const p=CAPACITY_CANDIDATES.find(v=>v.id===u.policy),variant=INGRESS_P2.variants.find(v=>v.id===u.network);
 const f=coupledFixture(capacityUnit(u)),c=validateHeterogeneousQueue({...capacityConfig(u,p,f.c),queuePriority:p.priority,reserveOn:p.on,reserveOff:p.off});validateQueueAcquisition(c);
 const ing=ingressPath(f.stream,c.queueSla,variant,seedFor(c.seed,9)),policy={...QUEUE_POLICIES[p.base],name:p.id,acquisition:p.acquisition};
 const r=processHeterogeneousQueue(c,ing.delivered,policy,f.outages,f.acquisitionSeed,{ingress:true});
 // Audit the downstream sub-cohort using original timestamps. The model freezes
 // the initial hidden state over the ingress delay; POMDP transitions start at ingress exit.
 const subFixture={...f,c,stream:ing.delivered.map(v=>({...v,t:v.originT}))},m=eventQueueMetrics(c,r.summary,r.events,"acquisitionQueue");
 if(!m.valid||m.unsafe!==0)throw Error("Downstream validity");
 const down={id:p.id,metrics:{...m,Wq:r.summary.Wq,queries:r.summary.queries},summary:r.summary,events:r.events,operators:r.operators,bookings:r.resourceLedger?.bookings??[]};
 const downAudit=auditCoupledRecord({fixture:subFixture,N:r.summary.N,policies:[down]});
 const measured=f.stream.filter(v=>v.t>=c.queueWarmup&&v.t<c.queueHorizon),N=measured.length,byId=new Map(measured.map(v=>[v.id,v])),net=ing.events.filter(v=>byId.has(v.id)),failed=net.filter(v=>v.outcome!=="delivered"),events=[...r.events,...failed.map(v=>{const x=byId.get(v.id);return {id:v.id,t:v.t,handoff:v.finish,finish:v.finish,wait:0,x:x.x,xArrival:x.x,action:0,outcome:v.outcome,slaDeadline:v.t+c.queueSla,phase:"ingress"};})];
 if(events.length!==N||new Set(events.map(v=>v.id)).size!==N||events.some(e=>!byId.has(e.id)||Math.abs(e.t-byId.get(e.id).t)>1e-9||e.finish>e.slaDeadline+1e-8))throw Error("Combined balance or deadline");
 const networkCost=sum(net.map(v=>INGRESS_P2.timeCost*(v.finish-v.t))),cost=sum(["decisionLoss","taskCost","waitLoss","failureLoss","staffCost","acquisitionCost","informationWaitLoss"].map(k=>r.counts[k]))+sum(failed.map(v=>c.b*byId.get(v.id).x+c.failureCost))+networkCost,drain=r.summary.N>0?r.summary.staffDrainCost*r.summary.N:0;
 const metrics=eventQueueMetrics(c,{N,loss:ratio(cost,N),staffDrainCost:ratio(drain,N),lossIncludingDrain:ratio(cost+drain,N),unsafe:r.summary.unsafe},events,"acquisitionQueue");
 if(!metrics.valid)throw Error("End-to-end validity");
 const out={...Object.fromEntries(INGRESS_FIELDS.filter(k=>Object.hasOwn(metrics,k)).map(k=>[k,metrics[k]])),N,n0:metrics.n0,n1:metrics.n1,unsafe:metrics.unsafe,ingressRejected:ratio(failed.filter(v=>v.outcome==="rejected").length,N),ingressTimeout:ratio(failed.filter(v=>v.outcome==="timeout").length,N),ingressDelay:ratio(sum(net.map(v=>v.finish-v.t)),N),operatorEscalationRate:r.counts.escalated/(c.queueHorizon-c.queueWarmup),networkCost:ratio(networkCost,N)};
 return {unit:u,N,seed:f.c.seed,metrics:out,audit:{events:N,ingressEvents:net.length,downstreamEvents:downAudit.events,bookings:downAudit.bookings},...(raw?{fixture:{...f,c},ingress:ing,downstream:down,events}:{})};
}
export function summarizeIngress(records,reps=64){
 const plan=ingressPlan(reps),a=plannedQueueRecords(records,plan),valid=a.valid.filter(r=>Number.isInteger(r.N)&&r.N>=0&&r.metrics?.N===r.N&&r.metrics.unsafe===0),complete=a.complete&&valid.length===plan.length,by=new Map(valid.map(r=>[r.unit.rep+"|"+key(r.unit),r]));
 const groups=cells().map(c=>{const rows=Array.from({length:reps},(_,rep)=>by.get(rep+"|"+key(c))?.metrics).filter(Boolean);return {...c,complete:rows.length===reps&&rows.every(v=>v.N>0),stats:Object.fromEntries(INGRESS_FIELDS.map(k=>[k,runStats(rows.map(v=>v[k]),.05)]))};});
 const family=4,h=Math.sqrt(2*Math.log(2*family/INGRESS_P2.alpha)/reps);
 const contrasts=["fast","congested"].flatMap(network=>INGRESS_FIELDS.map(metric=>{
  const ds=Array.from({length:reps},(_,rep)=>{const d=cells().filter(c=>c.network==="direct").map(c=>{const a=by.get(rep+"|"+key(c))?.metrics,b=by.get(rep+"|"+key({...c,network}))?.metrics;return a&&b&&a.N>0&&b.N>0&&F(a[metric])&&F(b[metric])?b[metric]-a[metric]:null;});return d.every(F)?mean(d):null;});
  const primary=["slaSuccess","timelyCorrect"].includes(metric),stats=runStats(ds,primary?INGRESS_P2.alpha/family:.05),strict=primary&&complete&&reps===64&&stats.n===reps;
  return {network,baseline:"direct",metric,...stats,hoeffdingLow:strict?Math.max(-1,stats.mean-h):null,hoeffdingHigh:strict?Math.min(1,stats.mean+h):null,scope:primary?"fixed_block_family":"descriptive"};
 }));
 return {schema:INGRESS_P2.schema,protocol:{...INGRESS_P2,root:plan[0].root,reps,frozen:reps===64,family,h},complete,completed:valid.length,expected:plan.length,groups,contrasts,operationalApproval:false};
}
