// E2.29: shared information-server capacity and end-to-end deadline.
const real=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b,int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b,EPS=1e-10;
export function validateJointQueue(c){
 if(!real(c.queueSla,.0001,10000)||!int(c.queueInfoBudget,0,10000)||!int(c.queueInfoQueries,0,30))throw Error("Некорректный сквозной дедлайн или бюджет заявки");
 for(const a of c.pomdpAgents){
  const cap=a.capacity??30;
  if(!real(cap,1,100000)||!real(a.initialTokens??cap,0,cap)||!real(a.refill??0,0,100000)||!int(a.units??1,1,100000)||!int(a.quota??30,0,30)||!int(a.slots??1,1,100)||!real(a.cooldown??0,0,10000))throw Error("Ресурс источника: capacity, initialTokens, refill (за час), units, quota, slots, cooldown (ч)");
  if(a.busy!==undefined&&(!Array.isArray(a.busy)||a.busy.length>100||a.busy.some((v,i)=>!Array.isArray(v)||v.length!==2||!real(v[0],0,1e6)||!real(v[1],0,1e6)||v[0]>=v[1]||i>0&&v[0]<a.busy[i-1][1])))throw Error("busy: непересекающиеся интервалы [начало,конец) в часах");
 }
 return c;
}
export function makeSharedSources(c){
 return c.pomdpAgents.map((a,i)=>({i,name:a.name,capacity:a.capacity??30,tokens:a.initialTokens??a.capacity??30,refill:a.refill??0,units:a.units??1,quota:a.quota??30,cooldown:a.cooldown??0,busy:a.busy??[],ready:Array(a.slots??1).fill(0),time:0}));
}
function tokensAt(s,t){return Math.min(s.capacity,s.tokens+s.refill*Math.max(0,t-s.time));}
export function sourceSnapshot(S,t){return S.map(s=>({...s,ready:s.ready.slice(),tokens:tokensAt(s,t),time:t}));}
export function requestResource(c){return {budget:c.queueInfoBudget,queries:c.queueInfoQueries,counts:c.pomdpAgents.map(()=>0)};}
export function sourceBlocks(c,S,R,i,t,end){
 const s=S[i],a=c.pomdpAgents[i],v=[];
 if(R.budget<s.units)v.push("unitBudget");
 if(R.queries<=0)v.push("queryBudget");
 if(R.counts[i]>=Math.min(s.quota,c.pomdpRepeat?30:1))v.push("quota");
 if(tokensAt(s,t)+EPS<s.units)v.push("tokens");
 if(!s.ready.some(x=>x<=t+EPS))v.push("slots");
 if(s.busy.some(([l,h])=>t<h-EPS&&end>l+EPS))v.push("calendar");
 if(end<t+a.delay*c.queueAcqTick-EPS)v.push("duration");
 return v;
}
export function bookSource(c,S,R,i,t,end){
 const blocks=sourceBlocks(c,S,R,i,t,end);if(blocks.length)throw Error("Недопустимый информационный запрос: "+blocks.join(","));
 const next=sourceSnapshot(S,t),s=next[i],slot=s.ready.findIndex(x=>x<=t+EPS),before=s.tokens;
 s.tokens=Math.max(0,s.tokens-s.units);s.ready[slot]=end+s.cooldown;
 const r={budget:R.budget-s.units,queries:R.queries-1,counts:R.counts.slice()};r.counts[i]++;
 return {sources:next,request:r,booking:{agent:s.name,index:i,slot,start:t,end,ready:s.ready[slot],units:s.units,tokensBefore:before,tokensAfter:s.tokens,requestBudget:r.budget,requestQueries:r.queries,requestCount:r.counts[i]}};
}
export function deadlineTicks(c,origin,t,remaining){
 return Math.max(0,Math.min(remaining,Math.floor((origin+c.queueSla-t)/c.queueAcqTick+1e-9)));
}
// Public snapshot exponential service proxy; no sampled workload, repair
// time or future arrival is visible. This is not a robust queue certificate.
export function deadlineOperatorPrice(c,servers,waiting,I,t,deadline){
 const remaining=Math.max(0,deadline-t),active=servers.filter(s=>s.active&&!s.down);
 const capacity=active.reduce((a,s)=>a+s.o.rate,0),queued=waiting.length,reject=I[1]*c.b+c.failureCost;
 if(!remaining)return reject;
 const candidates=servers.filter(s=>s.active||s.readyAt!==null||s.o.reserve&&queued+1>=c.reserveOn);
 if(!candidates.length)return reject;
 const score=s=>{
  const activation=s.active?0:s.readyAt!==null?Math.max(0,s.readyAt-t):c.reserveDelay??0;
  const repair=s.down?1/(s.o.repairRate??1):0,work=s.job?1/s.o.rate:0;
  const delay=activation+repair+work+(capacity>0?queued/capacity:queued/s.o.rate);
  const wait=Math.min(remaining,c.deadline,delay);
  const success=delay>c.deadline?0:-Math.expm1(-s.o.rate*Math.max(0,remaining-wait));
  return Math.max(...I.map(p=>s.o.cost+success*((1-p)*c.f*s.o.fp+p*(c.b*s.o.fn+c.d*(1-s.o.fn)))+(1-success)*(p*c.b+c.failureCost)))+c.queueWaitCost*wait;
 };
 return Math.min(...candidates.map(score));
}
