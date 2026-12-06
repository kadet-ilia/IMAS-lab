// Independent arithmetic/event-ledger checks, not a second coupled scheduler.
const F=Number.isFinite, sum=a=>a.reduce((s,x)=>s+x,0), ratio=(a,b)=>b>0?a/b:null;
const close=(a,b,label)=>{if(a===null||b===null){if(a!==b)throw Error(label+" null mismatch");return;}if(!F(a)||!F(b)||Math.abs(a-b)>1e-8*Math.max(1,Math.abs(a),Math.abs(b)))throw Error(label+" "+a+" != "+b);};
const ensure=(x,msg)=>{if(!x)throw Error(msg);};
export function auditCoupledRecord(r){
 const {fixture:f}=r,c=f.c,N=r.N,byId=new Map(f.stream.map(v=>[v.id,v])),measured=f.stream.filter(v=>v.t>=c.queueWarmup&&v.t<c.queueHorizon),out={policies:0,events:0,bookings:0};
 ensure(N===measured.length,"Cohort size");
 for(const p of r.policies){
  const m=p.metrics,es=p.events,s=p.summary;ensure(es.length===N&&new Set(es.map(e=>e.id)).size===N,"Outcome IDs");const auto=e=>e.outcome==="automatic",served=e=>e.outcome==="served",failed=e=>e.outcome==="rejected"||e.outcome==="timeout",decision=e=>auto(e)||served(e),ontime=e=>decision(e)&&e.finish<=e.slaDeadline+1e-10,correct=e=>ontime(e)&&e.action===e.x;
  const count=fn=>es.filter(fn).length,t=e=>e.x===1,b=e=>e.x===0,x0=e=>e.xArrival===0,x1=e=>e.xArrival===1;
  for(const e of es){const v=byId.get(e.id);ensure(v&&e.t===v.t&&e.xArrival===v.x&&e.t>=c.queueWarmup&&e.t<c.queueHorizon,"Primitive/cohort identity");ensure([0,1].includes(e.x)&&F(e.lo)&&F(e.hi)&&e.lo>=0&&e.hi<=1&&e.lo<=e.hi&&F(e.finish)&&F(e.wait)&&e.wait>=0&&e.finish>=e.t&&e.handoff>=e.t&&e.finish>=e.handoff,"Event chronology");close(e.slaDeadline,e.t+c.queueSla,"SLA time");ensure(auto(e)||served(e)||failed(e),"Outcome kind");
   if(decision(e))ensure([0,1].includes(e.action)&&e.finish<=e.slaDeadline+1e-8,"Decision deadline");
   if(served(e))ensure(e.wait<=c.deadline+1e-8&&c.operatorSpec.some(o=>o.name===e.operator),"Service wait/identity");
   if(auto(e)){const theta=c.f/(c.b+c.f-c.d),a=e.hi<theta&&c.b*e.hi<=c.safetyRisk?0:e.lo>theta&&c.f+(c.d-c.f)*e.lo<=c.safetyRisk?1:2;ensure(e.action===a,"Independent M6 gate");}
  }
  const metrics={coverage:ratio(count(auto),N),failureAll:ratio(count(failed),N),endFN:ratio(count(e=>t(e)&&(failed(e)||decision(e)&&e.action===0)),count(t)),endFP:ratio(count(e=>b(e)&&decision(e)&&e.action===1),count(b)),slaSuccess:ratio(count(ontime),N),timelyCorrectThreat:ratio(count(e=>t(e)&&correct(e)),count(t)),timelyCorrectBenign:ratio(count(e=>b(e)&&correct(e)),count(b)),arrivalEndFN:ratio(count(e=>x1(e)&&(failed(e)||decision(e)&&e.action===0)),count(x1)),arrivalEndFP:ratio(count(e=>x0(e)&&decision(e)&&e.action===1),count(x0)),Wq:ratio(sum(es.filter(served).map(e=>e.wait)),count(served)),queries:ratio(sum(es.map(e=>e.queries??0)),N)};
  for(const [k,v] of Object.entries(metrics))close(m[k],v,p.id+"/"+k);
  // New field; old raw archives without it retain their original contract.
  if(Object.hasOwn(m,"timelyCorrect"))close(m.timelyCorrect,ratio(count(correct),N),p.id+"/timelyCorrect");
  const decisionLoss=sum(es.map(e=>failed(e)?c.b*e.x:e.action===0?c.b*e.x:e.x?c.d:c.f)),taskCost=sum(es.map(e=>served(e)?c.operatorSpec.find(o=>o.name===e.operator).cost:e.taskCharged??0)),waitLoss=sum(es.map(e=>c.queueWaitCost*e.wait)),failureLoss=count(failed)*c.failureCost,staffCost=sum(p.operators.map(o=>o.activeHours*c.operatorSpec.find(v=>v.name===o.operator).hourly)),information=sum(es.map(e=>e.acquisitionCost??0)),informationWaiting=sum(es.map(e=>e.informationWaitLoss??0));
  for(const [k,v] of Object.entries({decisionLoss,taskCost,waitLoss,failureLoss,staffCost,acquisitionCost:information,informationWaitLoss:informationWaiting}))close(s[k],ratio(v,N),p.id+"/"+k);
  close(m.lossIncludingDrain,N?ratio(decisionLoss+taskCost+waitLoss+failureLoss+staffCost+information+informationWaiting,N)+(s.staffDrainCost??0):null,p.id+"/loss");
  ensure(N===0||s.staffDrainCost>=0&&s.staffDrainCost<=Math.max(0,s.drainEnd-c.queueHorizon)*sum(c.operatorSpec.map(o=>o.hourly))/N+1e-8,"Drain upper bound");
  const sourceState=new Map(c.pomdpAgents.map(a=>[a.name,{tokens:a.initialTokens??a.capacity,time:0,slots:Array(a.slots??1).fill(0)}])),requests=new Map();
  for(const q of p.bookings){const a=c.pomdpAgents.find(a=>a.name===q.agent),z=sourceState.get(q.agent),v=byId.get(q.id);ensure(a&&v&&q.start>=v.t-1e-9&&q.end<=v.t+c.queueSla+1e-8&&q.start>=z.time-1e-9,"Booking chronology");const before=Math.min(a.capacity,z.tokens+a.refill*(q.start-z.time));close(before,q.tokensBefore,"Token before");ensure(before+1e-9>=q.units&&q.slot>=0&&q.slot<z.slots.length&&z.slots[q.slot]<=q.start+1e-9,"Slot/token availability");close(q.end-q.start,a.delay*c.queueAcqTick,"Booking duration");close(q.tokensAfter,before-q.units,"Token after");close(q.ready,q.end+(a.cooldown??0),"Cooldown");z.tokens=q.tokensAfter;z.time=q.start;z.slots[q.slot]=q.ready;
   const prev=requests.get(q.id)??{units:0,n:0,agents:new Map()};prev.units+=q.units;prev.n++;prev.agents.set(q.agent,(prev.agents.get(q.agent)??0)+1);requests.set(q.id,prev);ensure(prev.units<=c.queueInfoBudget&&prev.n<=c.queueInfoQueries&&prev.agents.get(q.agent)<=(c.pomdpRepeat?a.quota??30:1),"Request budget");close(q.requestBudget,c.queueInfoBudget-prev.units,"Remaining budget");close(q.requestQueries,c.queueInfoQueries-prev.n,"Remaining queries");close(q.requestCount,prev.agents.get(q.agent),"Source count");
  }
  for(const e of es)close(e.queries??0,requests.get(e.id)?.n??0,"Measured booking count");
  out.policies++;out.events+=es.length;out.bookings+=p.bookings.length;
 }
 return out;
}
