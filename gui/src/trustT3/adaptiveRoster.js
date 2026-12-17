// Predictable selection: rank by past verified delivery only; never current
// quality, current availability, simulator truth, or a smaller fault bound.
import {localRosterT3} from "./localRoster.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export const T3_ADAPTIVE_ROSTER_VERSION="t3-adaptive-roster-0.15.0";
export function adaptiveRosterConfigT3(agents,raw,badBound){
 ok(raw&&Object.getPrototypeOf(raw)===Object.prototype&&Object.keys(raw).every(k=>["size","memory"].includes(k)),"invalid adaptive design");
 const {size,memory=.5}=raw;
 ok(Number.isFinite(memory)&&memory>=0&&memory<1,"invalid delivery memory");
 const a=Object.freeze([...agents]);
 localRosterT3(a,Object.fromEntries(a.map(t=>[t,a.filter(x=>x!==t).slice(0,size)])),{groups:size,badBound});
 return Object.freeze({size,memory,badBound,agents:a});
}
export function selectAdaptiveRosterT3(c,target,history){
 const peers=c.agents.filter(a=>a!==target);
 ok(peers.length===c.agents.length-1&&history instanceof Map,"invalid selection state");
 const scores=peers.map((id,i)=>({id,i,score:history.get(id)??.5}));
 ok(scores.every(x=>Number.isFinite(x.score)&&x.score>=0&&x.score<=1),"invalid past delivery");
 scores.sort((a,b)=>b.score-a.score||a.i-b.i);
 return Object.freeze(scores.slice(0,c.size).map(x=>x.id));
}
export function updateAdaptiveDeliveryT3(c,target,history,delivered){
 ok(delivered instanceof Set&&[...delivered].every(x=>x!==target&&c.agents.includes(x)),"invalid delivered identities");
 return new Map(c.agents.filter(a=>a!==target).map(a=>[a,c.memory*(history.get(a)??.5)+(1-c.memory)*Number(delivered.has(a))]));
}
