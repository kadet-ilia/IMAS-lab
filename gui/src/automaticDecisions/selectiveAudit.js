// Known randomized inclusion probabilities. Decisions are made from the
// fixed nominal policy and current delivered data, never from unseen labels.
import {loss} from "./extendedModel.js";
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
export const HT_KEYS=["loss","autoLoss","miss","false","prior","risk0","risk1"];
export function auditSelection(action,base,priority,uniformBase,uniformPriority){
 if(![0,1,2].includes(action)||!finite(base,.05,1)||!finite(priority,0,1)||!finite(uniformBase,0,1)||!finite(uniformPriority,0,1))throw Error("Некорректный дизайн аудита");
 const random=uniformBase<base||base===1,extra=!random&&action===2&&(uniformPriority<priority||priority===1);
 return {random,extra,audited:random||extra,propensity:action===2?base+(1-base)*priority:base};
}
export function riskVector(c,action,x){
 if(![0,1,2].includes(action)||![0,1].includes(x))throw Error("Для риска требуется известная истинная метка");
 const L=Math.max(c.b,c.f,c.d,c.c),v=loss(c,action,x)/L;
 return [v,action===2?0:v,+(action===0&&x===1),+(action===1&&x===0),x,x===0?v:0,x===1?v:0];
}
export function weightedAuditValues(c,entry,base){
 const {audited,propensity,action,x}=entry;
 if(!finite(base,.05,1)||!finite(propensity,base,1)||typeof audited!=="boolean")throw Error("Некорректная вероятность включения");
 // The unaudited contribution is zero, even when x is unavailable.
 const values=audited?riskVector(c,action,x).map(v=>Math.min(1,base/propensity*v)):HT_KEYS.map(()=>0);
 return HT_KEYS.map((k,i)=>["ht:"+k,values[i]]);
}
export function createAuditAccounting(base){
 if(!finite(base,.05,1))throw Error("Некорректная базовая вероятность аудита");
 let requested=0,randomRequested=0,processed=0,released=0,randomReleased=0,sumW=0,sumW2=0;
 const sums=HT_KEYS.map(()=>0);
 return {
  request(a){requested+=+a.audited;randomRequested+=+a.random;},
  release(c,a){
   processed++;released+=+a.audited;randomReleased+=+a.random;
   if(a.audited){const w=1/a.propensity;sumW+=w;sumW2+=w*w;}
   const features=weightedAuditValues(c,a,base);
   features.forEach(([,v],i)=>{sums[i]+=v/base;});
   return features;
  },
  summary(c,steps){
   const L=Math.max(c.b,c.f,c.d,c.c),estimates=Object.fromEntries(HT_KEYS.map((k,i)=>[k,processed?sums[i]/processed*([0,1,5,6].includes(i)?L:1):null]));
   return {base,requested,randomRequested,priorityRequested:requested-randomRequested,processed,released,randomReleased,priorityReleased:released-randomReleased,auditRate:requested/steps,baseRate:randomRequested/steps,effectiveN:sumW2>0?sumW*sumW/sumW2:0,weightSum:sumW,weightSquareSum:sumW2,estimates};
  }
 };
}
