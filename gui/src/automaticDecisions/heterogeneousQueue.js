import {makeQueueTelemetry} from "./queueTelemetry.js";
// E2.29: heterogeneous operators, actual decision errors and on-demand reserve.
// Queue discipline and routing only use public posterior intervals and state.
// Common arrival/observation/work/error streams permit paired comparisons.
import {validateExt,lawsExt,calibration,tables,point,select,loss,seedFor} from "./extendedModel.js";
import {validateClosedQueue,makeQueueStream} from "./closedLoopQueue.js";
import {random} from "./kernel.js";
import {validateQueueAcquisition,acquisitionDecision,initAcquisition,finishAcquisition} from "./queueAcquisition.js";
import {exactJointAllocation} from "./jointQueueExact.js";
import {makeSharedSources,sourceSnapshot,requestResource,sourceBlocks,bookSource,deadlineTicks,deadlineOperatorPrice} from "./jointQueueResources.js";
const sum=a=>a.reduce((s,v)=>s+v,0),real=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b,int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
export const DEFAULT_OPERATORS=[
 {name:"Дежурный 1",rate:10,fp:.08,fn:.10,cost:.18,hourly:.65,reserve:false},
 {name:"Эксперт",rate:5,fp:.025,fn:.025,cost:.32,hourly:1.05,reserve:false},
 {name:"Резерв",rate:8,fp:.05,fn:.06,cost:.24,hourly:.8,reserve:true}
];
export const QUEUE_POLICIES=[
 {name:"Постоянный порог / полный штат",feedback:false,skill:false,dynamic:false},
 {name:"Обратная связь / полный штат",feedback:true,skill:false,dynamic:false},
 {name:"Риск-ориентированная / полный штат",feedback:true,skill:true,dynamic:false},
 {name:"Риск-ориентированная / резерв",feedback:true,skill:true,dynamic:true}
];
export function validateHeterogeneousQueue(c){
 validateClosedQueue(c);
 if(!Array.isArray(c.operatorSpec)||c.operatorSpec.length<1||c.operatorSpec.length>12||!int(c.reserveOn,1,1000)||!int(c.reserveOff,0,c.reserveOn-1))throw Error("СМО: 1–12 операторов и порог отключения резерва строго ниже порога включения");
 if(!real(c.reserveDelay??0,0,1000))throw Error("Некорректная задержка активации резерва");
 const names=new Set();
 for(const a of c.operatorSpec){
  if(!a||typeof a.name!=="string"||!a.name.trim()||a.name.length>80||names.has(a.name)||!real(a.rate,.01,100000)||![a.fp,a.fn].every(v=>real(v,0,1))||![a.cost,a.hourly].every(v=>real(v,0,1000))||typeof a.reserve!=="boolean")throw Error("Оператор: уникальное имя, rate>0, fp/fn в [0,1], cost/hourly>=0, reserve boolean");
  if(!real(a.failureRate??0,0,1000)||!real(a.repairRate??1,.001,1000))throw Error("Некорректная интенсивность отказа или восстановления оператора");
  names.add(a.name);
 }
 if(c.queueHorizon*sum(c.operatorSpec.map(o=>o.failureRate??0))>20000)throw Error("Бюджет ожидаемых отказов операторов превышен");
 if(c.operatorSpec.every(a=>a.reserve))throw Error("Необходим хотя бы один постоянно доступный оператор");
 if(!int(c.queueReps,1,30)||!real(c.arrival,.01,100000)||!real(c.deadline,0,10000)||c.queueReps*c.arrival*c.queueHorizon*(1+(c.peakEnd-c.peakStart)*(c.peakMultiplier-1))>300000)throw Error("Бюджет: до 300000 ожидаемых запросов по всем повторам");
 return c;
}
export function operatorRisk(c,o,p){
 return o.cost+(1-p)*c.f*o.fp+p*(c.b*o.fn+c.d*(1-o.fn));
}
export function operatorUpper(c,o,lo,hi){return Math.max(operatorRisk(c,o,lo),operatorRisk(c,o,hi));}
// work ~ Exp(1) and error ~ U[0,1) independent of observations.
// work and error are never used by scheduling decisions.
// Independent operator availability paths, fixed by identity and replication.
// Outage starts occur only during the arrival horizon; repairs may complete
// afterwards. The finite drain therefore terminates with probability one.
export function operatorOutages(c,rep){
 const out=Object.create(null),seeds=Object.create(null),used=new Set();
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
 for(const o of c.operatorSpec){
  const seed=seedFor(seedFor(c.seed,114000+rep),hash(o.name));if(used.has(seed))throw Error("Коллизия зерён отказов операторов");used.add(seed);seeds[o.name]=seed;
  const r=random(seed),rows=[];let t=0;
  if((o.failureRate??0)>0)for(;;){
   t+=-Math.log1p(-r())/o.failureRate;if(t>=c.queueHorizon)break;
   const end=t-Math.log1p(-r())/(o.repairRate??1);
   rows.push({start:t,end});t=end;
   if(rows.length>50000)throw Error("Превышен бюджет событий отказа");
  }out[o.name]=rows;
 }return {paths:out,seeds};
}
export function processHeterogeneousQueue(c,stream,policy,outages={},acquisitionSeed=null,options={}){
 const spec=c.operatorSpec,servers=spec.map(o=>({o,active:!policy.dynamic||!o.reserve,job:null,readyAt:null,down:false,outages:outages[o.name]??[],outageIndex:0,downHours:0,interruptions:0,hours:0,busy:0,served:0,errors:0,loss:0,wait:0,activations:0}));
 const telemetry=makeQueueTelemetry(c.queueWarmup,c.queueHorizon,spec.map(o=>o.name));
 const waiting=[],events=[],trace=[],acquiring=[],acquisitionWork={nodes:0},joint=!!c.queueJointMode&&(c.queueExperiment==="acquisitionQueue"||c.queueExperiment==="heterogeneousDesign"&&c.queueDesignAcquisition);let sources=joint?makeSharedSources(c):null;const bookings=[],blocked=new Map();
 const ingress=options.ingress===true;
 if(ingress&&(!joint||stream.some((v,i)=>!Number.isFinite(v.originT)||!Number.isFinite(v.t)||v.originT<0||v.originT>=c.queueHorizon||v.t<v.originT||v.t>v.originT+c.queueSla+1e-10||i>0&&v.t<stream[i-1].t)))throw Error("Invalid upstream chronology");
 const acc={N:0,auto:0,escalated:0,served:0,rejected:0,timeout:0,autoMiss:0,autoFalse:0,operatorMiss:0,operatorFalse:0,failedThreat:0,operatorErrors:0,decisionLoss:0,taskCost:0,waitLoss:0,failureLoss:0,wait:0,serviceTime:0,unsafe:0,price:0,staffCost:0,acquisitionCost:0,informationWaitLoss:0,informationDelay:0,queries:0,arrivalThreats:0,decisionThreats:0,threatStateChanges:0,serviceTimeout:0,queueTimeout:0,informationWaits:0,sourceUnits:0,sojourn:0,serviceWasted:0};
 let last=0,areaQ=0,peakQ=0,calendarServed=0,calendarEscalated=0,capacityHours=0,drainStaffCost=0,drainEnd=c.queueHorizon;
 const due=v=>joint?v.originT+c.queueSla:Infinity,waitDue=v=>Math.min(v.t+c.deadline,due(v));
 const measured=v=>(v.originT??v.t)>=c.queueWarmup&&(v.originT??v.t)<c.queueHorizon,free=()=>servers.filter(s=>s.active&&!s.down&&!s.job);
 function integrate(t){
  const drainDt=Math.max(0,t-Math.max(last,c.queueHorizon));
  if(drainDt>0&&(waiting.some(measured)||servers.some(s=>s.job&&measured(s.job.v))||acquiring.some(a=>measured(a.v)))){drainStaffCost+=drainDt*sum(servers.filter(s=>s.active).map(s=>s.o.hourly));drainEnd=t;}
  const a=servers.filter(s=>s.active),v=a.filter(s=>!s.down);telemetry.integrate(last,t,{queue:waiting.length,busy:v.filter(s=>s.job).length,active:a.length,available:v.length,down:a.length-v.length,pending:acquiring.length,capacity:sum(v.map(s=>s.o.rate)),reserveActive:a.filter(s=>s.o.reserve).length,reserveAvailable:v.filter(s=>s.o.reserve).length,reservePending:servers.filter(s=>s.o.reserve&&!s.active&&s.readyAt!==null).length,reserveBusy:v.filter(s=>s.o.reserve&&s.job).length},servers.map(s=>({active:+s.active,available:+(s.active&&!s.down),busy:+(s.active&&!s.down&&!!s.job),down:+(s.active&&s.down)})));
  const dt=Math.max(0,Math.min(t,c.queueHorizon)-Math.max(last,c.queueWarmup));
  areaQ+=dt*waiting.length;
  for(const s of servers)if(s.active){s.hours+=dt;if(s.down)s.downHours+=dt;else {capacityHours+=dt*s.o.rate;if(s.job)s.busy+=dt;}acc.staffCost+=dt*s.o.hourly;}
  last=t;
 }
 function activate(demand,t){if(policy.dynamic&&demand>=c.reserveOn)for(const s of servers)if(s.o.reserve&&!s.active&&s.readyAt===null){if((c.reserveDelay??0)===0){s.active=true;s.activations++;}else s.readyAt=t+c.reserveDelay;}}
 function release(){if(policy.dynamic&&waiting.length<=c.reserveOff)for(const s of servers)if(s.o.reserve&&!s.job)s.active=false;}
 function log(v,outcome,t,extra={}){if(measured(v))events.push({id:v.id,t:v.originT??v.t,handoff:v.t,x:v.x,xArrival:v.xArrival??v.x,lo:v.lo,hi:v.hi,price:v.price,outcome,finish:t,...(v.info?{informationDelay:v.info.elapsed*c.queueAcqTick,queries:v.info.history.filter(h=>h.kind!=="wait").length,informationWaits:v.info.waits??0,sourceUnits:v.info.resource?c.queueInfoBudget-v.info.resource.budget:0,acquisitionCost:v.info.cost,informationWaitLoss:v.info.waitLoss,queryHistory:v.info.history}:{}),...(joint?{slaDeadline:due(v),sojourn:t-(v.originT??v.t)}:{}),...extra});}
 function fail(v,kind,t){
  if(!measured(v))return;
  acc[kind]++;if(joint){acc.sojourn+=t-v.originT;if(kind==="timeout")acc.queueTimeout++;}acc.failedThreat+=v.x;acc.decisionLoss+=c.b*v.x;acc.failureLoss+=c.failureCost;acc.waitLoss+=c.queueWaitCost*(t-v.t);
  log(v,kind,t,{wait:t-v.t,action:0,operator:null});
 }
 function pickJob(){
  if(!c.queuePriority)return 0;
  let j=0;for(let i=1;i<waiting.length;i++)if(waiting[i].high&&!waiting[j].high)j=i;
  return j;
 }
 function fill(t){
  // Reserve only covers demand left after allocating idle active servers.
  while(waiting.length){
   if(!free().length)activate(waiting.length,t);
   if(!free().length)break;
   const j=pickJob(),v=waiting.splice(j,1)[0],candidates=free();
   // An expected service-time penalty is a routing heuristic, not actual loss.
   // A faster source is preferred if predicted costs are equal.
   const score=s=>joint&&policy.acquisition==="deadline"?deadlineOperatorPrice(c,[s],[],[v.lo,v.hi],t,due(v)):operatorUpper(c,s.o,v.lo,v.hi)+c.feedbackGain*(waiting.length>0?1/s.o.rate:0);
   const s=policy.skill?candidates.reduce((a,b)=>score(b)<score(a)-1e-12||Math.abs(score(b)-score(a))<=1e-12&&b.o.rate>a.o.rate?b:a):candidates[0];
   const service=v.work/s.o.rate,w=t-v.t;
   s.job={v,start:t,finish:t+service,wait:w,service,remaining:null};
   if(joint&&measured(v))acc.taskCost+=s.o.cost;
  }
  release();
 }
 function complete(s,t){
  telemetry.event(t,"completions");if(t>=c.queueWarmup&&t<c.queueHorizon)calendarServed++;
  const {v,wait,service}=s.job,o=s.o,a=v.x?+(v.error>=o.fn):+(v.error<o.fp);
  if(measured(v)){
   const L=loss(c,a,v.x),error=+(a!==v.x);
   acc.served++;acc.operatorErrors+=error;acc.operatorMiss+=+(v.x===1&&a===0);acc.operatorFalse+=+(v.x===0&&a===1);
   acc.decisionLoss+=L;if(!joint)acc.taskCost+=o.cost;else acc.sojourn+=t-v.originT;acc.waitLoss+=c.queueWaitCost*wait;acc.wait+=wait;acc.serviceTime+=t-s.job.start;
   s.served++;s.errors+=error;s.loss+=L+o.cost;s.wait+=wait;
   log(v,"served",t,{wait,service:t-s.job.start,processingTime:service,interruptionTime:Math.max(0,t-s.job.start-service),action:a,operator:o.name});
  }
  s.job=null;
 }
 function expireService(s,t){
  const {v,wait,start,service,remaining,finish}=s.job;
  if(measured(v)){acc.timeout++;acc.serviceTimeout++;acc.failedThreat+=v.x;acc.decisionLoss+=c.b*v.x;acc.failureLoss+=c.failureCost;acc.waitLoss+=c.queueWaitCost*wait;acc.sojourn+=t-v.originT;acc.serviceWasted+=Math.max(0,service-(s.down?remaining:Math.max(0,finish-t)));log(v,"timeout",t,{wait,action:0,operator:s.o.name,phase:"service",service:t-start,processingTime:Math.max(0,service-(s.down?remaining:Math.max(0,finish-t))),taskCharged:s.o.cost});}s.job=null;
 }
 function outageTime(s){const o=s.outages[s.outageIndex];return o?(s.down?o.end:o.start):Infinity;}
 function applyOutage(s,t){
  if(s.down){
   s.down=false;s.outageIndex++;
   if(s.job){s.job.finish=t+s.job.remaining;s.job.remaining=null;}
  }else{
   s.down=true;
   if(s.job){s.job.remaining=Math.max(0,s.job.finish-t);s.job.finish=Infinity;s.interruptions++;}
  }
 }
 function advance(to){
  for(;;){
   const completion=Math.min(Infinity,...servers.filter(s=>s.job).map(s=>s.job.finish)),expiry=waiting.length?(joint?Math.min(...waiting.map(waitDue)):waiting[0].t+c.deadline):Infinity,serviceExpiry=joint?Math.min(Infinity,...servers.filter(s=>s.job).map(s=>due(s.job.v))):Infinity,activation=Math.min(Infinity,...servers.filter(s=>s.readyAt!==null).map(s=>s.readyAt)),outage=Math.min(Infinity,...servers.map(outageTime)),t=Math.min(completion,expiry,serviceExpiry,activation,outage,acquiring[0]?.due??Infinity);
   if(!Number.isFinite(t)||t>to)break;
   integrate(t);
   for(const s of servers)if(s.job&&s.job.finish<=t)complete(s,t);
   if(joint)for(const s of servers)if(s.job&&due(s.job.v)<=t)expireService(s,t);
   for(const s of servers)while(outageTime(s)<=t)applyOutage(s,t);
   for(const s of servers)if(s.readyAt!==null&&s.readyAt<=t){s.readyAt=null;s.active=true;s.activations++;}
   // Exclusive deadline for starting service. Arrivals with immediate service
   // remain eligible when the waiting allowance is zero.
   if(joint){for(let i=waiting.length-1;i>=0;i--)if(waitDue(waiting[i])<=t)fail(waiting.splice(i,1)[0],"timeout",t);}else while(waiting.length&&waiting[0].t+c.deadline<=t)fail(waiting.shift(),"timeout",t);
   fill(t);
   while(acquiring.length&&acquiring[0].due<=t){const a=acquiring.shift();finishAcquisition(c,a.v.info,a.agent);informationStep(a.v,t);}
  }
  if(Number.isFinite(to))integrate(to);
 }
 function price(v,t=v.t){
  if(joint&&policy.acquisition==="deadline")return deadlineOperatorPrice(c,servers,waiting,[v.lo,v.hi],t,due(v));
  const active=servers.filter(s=>s.active&&!s.down),capacity=sum(active.map(s=>s.o.rate));
  // No future repair times are used in the policy. When all active
  // operators are down, use the configured wait allowance as a proxy.
  const w=free().length?0:capacity>0?(waiting.length+1)/capacity:c.deadline;
  const eligible=active.length?active:servers.filter(s=>s.active);
  if(policy.skill)return Math.min(...eligible.map(s=>operatorUpper(c,s.o,v.lo,v.hi)))+c.queueWaitCost*w+c.feedbackGain*w;
  return c.c+(policy.feedback?c.feedbackGain*w:0);
 }
 function handoff(v,t,forced=null){
  v.t=t;v.price=policy.acquisition==="fixed"?c.c:price(v,t);v.high=v.hi>=c.priorityThreshold;
  const a=forced===null?select({...c,c:Math.min(v.price,c.safetyRisk)},v.lo,v.hi):forced;
  if(a!==2&&select({...c,c:c.safetyRisk},v.lo,v.hi)!==a)throw Error("Автоматическое действие не удовлетворяет независимому пределу риска");
  if(measured(v)){
   acc.price+=v.price;acc.decisionThreats+=v.x;acc.threatStateChanges+=+(v.x!==(v.xArrival??v.x));
   if(v.info){acc.acquisitionCost+=v.info.cost;acc.informationWaitLoss+=v.info.waitLoss;acc.informationDelay+=v.info.elapsed*c.queueAcqTick;acc.queries+=v.info.history.filter(h=>h.kind!=="wait").length;if(joint){acc.informationWaits+=v.info.waits??0;acc.sourceUnits+=c.queueInfoBudget-v.info.resource.budget;}}
  }
  if(a!==2){
   telemetry.event(t,"automatic");if(measured(v)){acc.auto++;if(joint)acc.sojourn+=t-v.originT;acc.autoMiss+=+(a===0&&v.x===1);acc.autoFalse+=+(a===1&&v.x===0);acc.decisionLoss+=loss(c,a,v.x);acc.unsafe+=+(select({...c,c:c.safetyRisk},v.lo,v.hi)!==a);log(v,"automatic",t,{wait:0,action:a,operator:null});}
  }else{
   telemetry.event(t,"escalations");if(measured(v))acc.escalated++;
   if(t>=c.queueWarmup&&t<c.queueHorizon)calendarEscalated++;
   if(joint&&due(v)<=t){fail(v,"timeout",t);return;}
   if(!free().length)activate(waiting.length+1,t);
   if(free().length){waiting.push(v);fill(t);}
   else if(waiting.length>=c.queueCapacity)fail(v,"rejected",t);
   else if(c.deadline===0)fail(v,"timeout",t);
   else {waiting.push(v);fill(t);}
   release();
  }
  if(t>=c.queueWarmup&&t<c.queueHorizon)peakQ=Math.max(peakQ,waiting.length);
 }
 function informationStep(v,t){
  const z=v.info;v.lo=z.I[0];v.hi=z.I[1];v.x=z.x;
  const escalation=(I,spent=0)=>policy.acquisition==="fixed"?c.c:price({lo:I[0],hi:I[1],originT:v.originT,t:t+spent*c.queueAcqTick},t+spent*c.queueAcqTick);
  const remaining=joint?deadlineTicks(c,v.originT,t,c.queueAcqHorizon-z.elapsed):c.queueAcqHorizon-z.elapsed;
  if(joint)for(let i=0;i<c.pomdpAgents.length;i++){const a=c.pomdpAgents[i];for(const reason of sourceBlocks(c,sources,z.resource,i,t,t+a.delay*c.queueAcqTick)){const k=a.name+"|"+reason;blocked.set(k,(blocked.get(k)??0)+1);}}
  const d=acquisitionDecision(c,z.I,remaining,z.mask,escalation,acquisitionWork,joint?{sources:sourceSnapshot(sources,t),request:z.resource,now:t,wait:policy.acquisition==="deadline"}:null);
  if(d.type==="stop"){handoff(v,t,d.action);return;}
  const event={v,agent:d.agent,due:(ingress?v.acquisitionStart:v.originT)+(z.elapsed+(d.agent===-1?1:c.pomdpAgents[d.agent].delay))*c.queueAcqTick};
  if(joint&&d.agent!==-1){const book=bookSource(c,sources,z.resource,d.agent,t,event.due);sources=book.sources;z.resource=book.request;bookings.push({id:v.id,measured:measured(v),...book.booking});}
  // Ordered event list, stable ordering by request ID for simultaneous delivery.
  let lo=0,hi=acquiring.length;while(lo<hi){const m=(lo+hi)>>1,q=acquiring[m];if(q.due<event.due||q.due===event.due&&q.v.id<event.v.id)lo=m+1;else hi=m;}
  acquiring.splice(lo,0,event);
 }
 for(let i=0;i<stream.length;i++){
  const v={...stream[i],originT:ingress?stream[i].originT:stream[i].t,xArrival:stream[i].x,...(ingress?{acquisitionStart:stream[i].t}:{})};advance(v.t);telemetry.event(v.t,"arrivals");
  if(measured(v)){acc.N++;acc.arrivalThreats+=v.x;}
  if(policy.acquisition){v.info=initAcquisition(c,v,acquisitionSeed);if(joint)v.info.resource=requestResource(c);informationStep(v,v.t);}
  else handoff(v,v.t);
  const tracePrice=v.price??price(v);
  if(i%Math.max(1,Math.floor(stream.length/150))===0||i===stream.length-1)trace.push({t:v.t,queue:waiting.length,busy:servers.filter(s=>s.job&&!s.down).length,active:servers.filter(s=>s.active).length,available:servers.filter(s=>s.active&&!s.down).length,down:servers.filter(s=>s.active&&s.down).length,pendingInformation:acquiring.length,price:tracePrice});
 }
 advance(ingress?Math.max(c.queueHorizon,last):c.queueHorizon);advance(Infinity);
 if(acc.auto+acc.served+acc.rejected+acc.timeout!==acc.N||events.length!==acc.N||acc.escalated!==acc.served+acc.rejected+acc.timeout)throw Error("Нарушен баланс запросов");
 const H=c.queueHorizon-c.queueWarmup,N=acc.N,rate=x=>N?x/N:null,staffHours=sum(servers.map(s=>s.hours)),busyHours=sum(servers.map(s=>s.busy)),total=acc.decisionLoss+acc.taskCost+acc.waitLoss+acc.failureLoss+acc.staffCost+acc.acquisitionCost+acc.informationWaitLoss;
 const operators=servers.map(s=>({operator:s.o.name,reserve:s.o.reserve,activeHours:s.hours,busyHours:s.busy,downHours:s.downHours,interruptions:s.interruptions,availability:s.hours?1-s.downHours/s.hours:null,utilization:s.hours?s.busy/s.hours:null,served:s.served,errors:s.errors,errorRate:s.served?s.errors/s.served:null,meanWait:s.served?s.wait/s.served:null,activations:s.activations}));
 return {telemetry:telemetry.finish(),summary:{policy:policy.name,N,calendarServed,calendarEscalated,availableCapacity:capacityHours/H,staffDrainCost:rate(drainStaffCost),lossIncludingDrain:rate(total+drainStaffCost),drainEnd,lossComponents:{decision:rate(acc.decisionLoss),processing:rate(acc.taskCost),waiting:rate(acc.waitLoss),failure:rate(acc.failureLoss),staff:rate(acc.staffCost),information:rate(acc.acquisitionCost),informationWaiting:rate(acc.informationWaitLoss)},loss:rate(total),decisionLoss:rate(acc.decisionLoss),taskCost:rate(acc.taskCost),waitLoss:rate(acc.waitLoss),failureLoss:rate(acc.failureLoss),staffCost:rate(acc.staffCost),acquisitionCost:rate(acc.acquisitionCost),informationWaitLoss:rate(acc.informationWaitLoss),informationDelay:rate(acc.informationDelay),queries:rate(acc.queries),arrivalThreatRate:rate(acc.arrivalThreats),decisionThreatRate:rate(acc.decisionThreats),threatStateChangeRate:rate(acc.threatStateChanges),acquisitionNodes:acquisitionWork.nodes,...(joint?{serviceTimeout:rate(acc.serviceTimeout),queueTimeout:rate(acc.queueTimeout),informationWaits:rate(acc.informationWaits),sourceUnits:rate(acc.sourceUnits),meanSojourn:rate(acc.sojourn),wastedProcessing:rate(acc.serviceWasted)}:{}),coverage:rate(acc.auto),escalation:rate(acc.escalated),served:rate(acc.served),rejected:rate(acc.rejected),timeout:rate(acc.timeout),failed:rate(acc.rejected+acc.timeout),miss:rate(acc.autoMiss+acc.operatorMiss+acc.failedThreat),false:rate(acc.autoFalse+acc.operatorFalse),autoMiss:rate(acc.autoMiss),autoFalse:rate(acc.autoFalse),operatorError:acc.served?acc.operatorErrors/acc.served:null,operatorMiss:rate(acc.operatorMiss),operatorFalse:rate(acc.operatorFalse),failedThreat:rate(acc.failedThreat),Wq:acc.served?acc.wait/acc.served:null,meanService:acc.served?acc.serviceTime/acc.served:null,Lq:areaQ/H,rho:staffHours?busyHours/staffHours:null,meanStaff:staffHours/H,meanAvailableStaff:(staffHours-sum(servers.map(s=>s.downHours)))/H,interruptions:sum(servers.map(s=>s.interruptions)),peakQ,meanPrice:rate(acc.price),unsafe:acc.unsafe},operators,counts:acc,trace,events,...(joint?{resourceLedger:{bookings,blocked:[...blocked].map(([key,count])=>({key,count})),sources}}:{})};
}
export function heterogeneousQueue(raw,unit,policyIndices=[0,1,2,3]){
 const c=validateHeterogeneousQueue(validateExt({...raw,stress:"none",eta:0})),q=lawsExt(c).nominal,calSeed=seedFor(c.seed,111000+unit.rep),counts=calibration(c,q,calSeed),T=tables(c,counts);
 // Reuse the established piecewise-Poisson generator with unit rate, so the
 // stored service variate is dimensionless common workload.
 const {stream:rawStream,...seeds}=makeQueueStream({...c,service:1},unit.rep,T,q),errorSeed=seedFor(c.seed,112000+unit.rep),r=random(errorSeed),stream=rawStream.map(({service,...v})=>({...v,work:service,error:r()}));
 const outages=operatorOutages(c,unit.rep),acquisitionSeed=seedFor(c.seed,411000+unit.rep);
 const designInfo=unit.infoMode??"immediate",coupledMode=c.queueExperiment==="acquisitionQueue"||designInfo!=="immediate";
 if(coupledMode)validateQueueAcquisition(c);
 const policies=coupledMode?[{...QUEUE_POLICIES[3],name:"Немедленная политика / резерв"},{...QUEUE_POLICIES[3],name:"POMDP / постоянная цена",acquisition:"fixed"},{...QUEUE_POLICIES[3],name:"POMDP / обратная связь",acquisition:"feedback"},...(c.queueJointMode?[{...QUEUE_POLICIES[3],name:"POMDP / сквозной дедлайн",acquisition:"deadline"}]:[])]:policyIndices.map(i=>QUEUE_POLICIES[i]);
 const selected=c.queueExperiment==="heterogeneousDesign"&&coupledMode?policies.filter(p=>p.acquisition===designInfo):policies;
 const results=selected.map(p=>processHeterogeneousQueue(c,stream,p,outages.paths,acquisitionSeed));
 // Separate exact nominal small-instance reference; it is not compared
 // numerically with the larger continuous-time DES as if laws were identical.
 const jointBenchmark=c.queueJointMode&&coupledMode&&c.queueExperiment==="acquisitionQueue"?(()=>{
  const a=c.pomdpAgents[0],o=c.operatorSpec.find(v=>!v.reserve),H=Math.max(1,Math.min(3,Math.floor(c.queueSla/c.queueAcqTick+1e-9)));
  const input={jobs:[{p:c.prior,deadline:H},{p:Math.min(1,c.prior+.2),deadline:Math.max(1,H-1)}],H,u0:a.u0,u1:a.u1,queryCost:a.cost,serviceCost:o.cost,fp:o.fp,fn:o.fn,waitCost:c.waitCost,budget:Math.min(2,c.queueInfoQueries,Math.floor(c.queueInfoBudget/(a.units??1)))};
  return {input,...exactJointAllocation(c,input)};
 })():null;
 return {unit,...(jointBenchmark?{jointBenchmark}:{}),summary:results.map(v=>({...v.summary,rep:unit.rep})),trace:results.flatMap(v=>v.trace.map(r=>({...r,policy:v.summary.policy}))),operatorStats:results.flatMap(v=>v.operators.map(r=>({...r,policy:v.summary.policy}))),outcomes:results.map(v=>({policy:v.summary.policy,counts:v.counts,events:v.events,telemetry:v.telemetry,...(v.resourceLedger?{resourceLedger:v.resourceLedger}:{})})),calibrationCounts:counts,calSeed,errorSeed,outages,...(coupledMode?{acquisitionSeed}:{}),...seeds,warning:"Условные ошибки операторов и цены заданы исследователем; очередность и маршрутизация используют только наблюдаемые интервалы. Дедлайн относится к началу обслуживания. Опциональные независимые отказы с восстановлением приостанавливают обслуживание без потери выполненной работы; стоимость штата начисляется за активное время, включая простой. Активация резерва с заданной задержкой; ожидающий активации оператор не обслуживает заявки и не включается в активный штат. Отключение только после завершения работы. Основные затраты штата интегрируются в измеряемом окне; дополнительные затраты активного штата при дренировании измеряемой когорты учитываются отдельно в staffDrainCost и lossIncludingDrain. Исходы всех поступивших в окно запросов учитываются до завершения. Сравнение эвристик, не глобальная оптимизация или полевой сертификат."+(coupledMode?" POMDP использует замороженный снимок текущей очереди внутри каждого локального DP и повторную оптимизацию при доставке. Дедлайн ожидания оператора начинается после информационного решения. Истинное X меняется только во время получения информации и фиксируется при передаче оператору. Ошибки относятся к состоянию на момент решения, а не поступления. Цена ожидания информации и запросов добавлена к фактическим потерям. Общий верхний риск замкнутой системы не сертифицируется.":"")+(c.queueJointMode?" Сквозной режим дополнительно ограничивает время от поступления до завершения; незавершённое обслуживание прерывается. Источники имеют общие токены и слоты, ресурс заявки списывается при старте. Цена оператора в новой политике — прогнозная эвристика, а не строгая верхняя граница очереди.":"")};
}
