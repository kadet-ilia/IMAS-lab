// E2.29: receding-horizon robust information acquisition with queue feedback.
// The current queue snapshot is frozen inside the lookahead, and is refreshed
// after each delivered or missing observation. No future arrival is visible.
import {predictInterval,posteriorInterval,validateDynamicPomdp} from "./dynamicPomdp.js";
import {select,seedFor} from "./extendedModel.js";
import {random} from "./kernel.js";
import {validateJointQueue,sourceBlocks,bookSource} from "./jointQueueResources.js";
const clip=v=>Math.min(1,Math.max(0,v)),band=(v,r)=>[clip(v-r),clip(v+r)];
export function validateQueueAcquisition(c){
 if(!Number.isInteger(c.queueAcqHorizon)||c.queueAcqHorizon<1||c.queueAcqHorizon>3||!Number.isFinite(c.queueAcqTick)||c.queueAcqTick<.0001||c.queueAcqTick>10||c.pomdpAgents?.length>4)throw Error("Совместная POMDP и СМО: горизонт 1–3, до 4 источников, такт 0,0001–10 ч");
 validateDynamicPomdp({...c,pomdpHorizon:c.queueAcqHorizon,pomdpAmbiguity:"rectangle"});
 if(c.queueJointMode)validateJointQueue(c);
 const expected=c.arrival*c.queueHorizon*(1+(c.peakEnd-c.peakStart)*(c.peakMultiplier-1)),A=c.pomdpAgents.length,H=c.queueAcqHorizon;
 const tree=Array.from({length:H+1},(_,i)=>(3*A+(c.queueJointMode?1:0))**i).reduce((a,b)=>a+b,0);
 if(expected*c.queueReps*(c.queueJointMode?3:2)*(H+1)*tree>3e7)throw Error("Ожидаемый объём POMDP превышает 30 млн узлов: уменьшите поток, горизонт, источники или повторности");
 return c;
}
export function acquisitionUpdate(c,I,a,y){
 const ip=predictInterval(I,band(c.p01,c.transitionRadius),band(c.p10,c.transitionRadius),a.delay),U=band(a.u0,a.radius),V=band(a.u1,a.radius);
 if(y===2)return ip;
 return posteriorInterval(ip,y===1?U:U.map(v=>1-v).reverse(),y===1?V:V.map(v=>1-v).reverse());
}
export function acquisitionDecision(c,I,remaining,mask,escalation,work,resource=null){
 const A=c.pomdpAgents,transition0=band(c.p01,c.transitionRadius),transition1=band(c.p10,c.transitionRadius);
 function solve(J,t,used,R=resource){
  if(++work.nodes>15000000)throw Error("Фактический бюджет POMDP превышен: 15 млн узлов на политику");
  const spent=remaining-t,e=escalation(J,spent);if(!Number.isFinite(e)||e<0)throw Error("Некорректная цена эскалации");
  let best={type:"stop",action:2,value:e};
  const safe=select({...c,c:c.safetyRisk},...J);
  if(safe!==2){const value=safe===0?c.b*J[1]:c.f+(c.d-c.f)*J[0];if(value<best.value-1e-12)best={type:"stop",action:safe,value};}
  if(!t)return best;
  for(let i=0;i<A.length;i++){
   const a=A[i];if(a.delay>t||(!c.pomdpRepeat&&(used&(1<<i))))continue;
   let next=R;if(R){const start=R.now,end=start+a.delay*c.queueAcqTick;if(sourceBlocks(c,R.sources,R.request,i,start,end).length)continue;const z=bookSource(c,R.sources,R.request,i,start,end);next={...z,now:end,wait:R.wait};}
   const ip=predictInterval(J,transition0,transition1,a.delay),U=band(a.u0,a.radius),V=band(a.u1,a.radius),av=a.availability;
   const qs=ip.flatMap(p=>U.flatMap(u=>V.map(v=>av*((1-p)*u+p*v)))),lo=Math.min(...qs),hi=Math.max(...qs);
   const branches=[posteriorInterval(ip,U.map(v=>1-v).reverse(),V.map(v=>1-v).reverse()),posteriorInterval(ip,U,V),ip];
   const z=branches.map((v,y)=>((y===0&&av-lo<=0)||(y===1&&hi<=0)||(y===2&&av===1))?0:solve(v,t-a.delay,used|(1<<i),next).value);
   const value=a.cost+c.waitCost*a.delay+(1-av)*z[2]+Math.max((av-lo)*z[0]+lo*z[1],(av-hi)*z[0]+hi*z[1]);
   if(value<best.value-1e-12)best={type:"query",agent:i,value};
  }
  if(R?.wait){const ip=predictInterval(J,transition0,transition1,1),v=c.waitCost+solve(ip,t-1,used,{...R,now:R.now+c.queueAcqTick}).value;if(v<best.value-1e-12)best={type:"wait",agent:-1,value:v};}
  return best;
 }
 return solve(I,remaining,mask);
}
// All potential hidden transitions and observations are generated using
// request-specific streams, independent of policy and other random streams.
// The hidden state is frozen at the final decision / operator handoff.
export function initAcquisition(c,v,seed){
 const r=random(seedFor(seed,v.id+1)),H=c.queueAcqHorizon,A=c.pomdpAgents.length;
 const transitions=Array.from({length:H},()=>r()),observations=Array.from({length:H},()=>Array.from({length:A},()=>[r(),r()]));
 return {x:v.x,xArrival:v.x,I:[v.lo,v.hi],elapsed:0,mask:0,transitions,observations,history:[],cost:0,waitLoss:0};
}
export function finishAcquisition(c,s,i){
 const a=i===-1?{delay:1,cost:0}:c.pomdpAgents[i],end=s.elapsed+a.delay;
 for(let j=s.elapsed;j<end;j++)s.x=s.x?+(s.transitions[j]>=c.p10):+(s.transitions[j]<c.p01);
 if(i===-1){s.I=predictInterval(s.I,band(c.p01,c.transitionRadius),band(c.p10,c.transitionRadius),1);s.elapsed=end;s.waitLoss+=c.waitCost;s.waits=(s.waits??0)+1;s.history.push({agent:null,kind:"wait",tick:end,lo:s.I[0],hi:s.I[1]});return s;}
 const [delivery,message]=s.observations[end-1][i],y=delivery>=a.availability?2:+(message<(s.x?a.u1:a.u0));
 s.I=acquisitionUpdate(c,s.I,a,y);s.elapsed=end;s.mask|=1<<i;s.cost+=a.cost;s.waitLoss+=c.waitCost*a.delay;
 s.history.push({agent:a.name,observation:y,tick:end,lo:s.I[0],hi:s.I[1]});
 return s;
}
