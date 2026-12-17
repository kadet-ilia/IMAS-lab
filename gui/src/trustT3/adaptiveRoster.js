// Predictable selection: rank by past verified delivery only; never current
// quality, current availability, simulator truth, or a smaller fault bound.
import {localRosterT3} from "./localRoster.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export const T3_ADAPTIVE_ROSTER_VERSION="t3-adaptive-roster-0.15.0";
export function adaptiveRosterConfigT3(agents,raw,badBound){
 ok(raw&&Object.getPrototypeOf(raw)===Object.prototype&&Object.keys(raw).every(k=>["size","memory","sizes"].includes(k)),"invalid adaptive design");
 const {size,memory=.5}=raw;
 const sizes=raw.sizes===undefined?[size]:Array.isArray(raw.sizes)?Array.from(raw.sizes):[];
 ok(sizes.length>0&&sizes.length<=8&&sizes.every(m=>Number.isSafeInteger(m)&&m>2*badBound&&m<agents.length)&&new Set(sizes).size===sizes.length&&Math.max(...sizes)===size,"invalid adaptive size family");
 ok(Number.isFinite(memory)&&memory>=0&&memory<1,"invalid delivery memory");
 const a=Object.freeze([...agents]);
 localRosterT3(a,Object.fromEntries(a.map(t=>[t,a.filter(x=>x!==t).slice(0,size)])),{groups:size,badBound});
 return Object.freeze({size,sizes:Object.freeze([...sizes].sort((a,b)=>a-b)),memory,badBound,agents:a});
}
export function selectAdaptiveRosterT3(c,target,history){
 const peers=c.agents.filter(a=>a!==target);
 ok(peers.length===c.agents.length-1&&history instanceof Map,"invalid selection state");
 const scores=peers.map((id,i)=>({id,i,score:history.get(id)??.5}));
 ok(scores.every(x=>Number.isFinite(x.score)&&x.score>=0&&x.score<=1),"invalid past delivery");
 scores.sort((a,b)=>b.score-a.score||a.i-b.i);
 // Conservative structural margin: need >2f deliveries AND enough high
 // honest reports for a strict majority of all selected slots, even if
 // f of the delivered slots are corrupt. EWMA is a heuristic, not a bound.
 let size=c.size;
 if(c.sizes.length>1){
  let best=-Infinity;
  for(const m of c.sizes){const slack=scores.slice(0,m).reduce((s,x)=>s+x.score,0)-requiredDeliveryT3(m,c.badBound);
   if(slack>best+1e-12||Math.abs(slack-best)<=1e-12&&m>size){best=slack;size=m;}
  }
 }
 return Object.freeze(scores.slice(0,size).map(x=>x.id));
}
export function updateAdaptiveDeliveryT3(c,target,history,delivered){
 ok(delivered instanceof Set&&[...delivered].every(x=>x!==target&&c.agents.includes(x)),"invalid delivered identities");
 return new Map(c.agents.filter(a=>a!==target).map(a=>[a,c.memory*(history.get(a)??.5)+(1-c.memory)*Number(delivered.has(a))]));
}

// Sufficient count for a strict majority of high honest values even if
// all f corrupt deliveries are low; also necessary for that worst case
// when all delivered honest values are high and missing values are zero.
export function requiredDeliveryT3(m,f){
 ok(Number.isSafeInteger(m)&&Number.isSafeInteger(f)&&f>=0&&m>2*f,"invalid roster counts");
 return Math.max(2*f+1,f+Math.floor(m/2)+1);
}
