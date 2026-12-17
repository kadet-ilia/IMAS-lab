// Independent audit of selective delivery. No inference of attacker identity.
// Pairs must be fixed before current outcomes, in comparable channel strata.
// Audits must independently establish latent quality AND original delivery.
import {contextConfigT3,createContextEDetectorT3,stepContextEDetectorT3} from "./context.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function createDeliveryAuditT3({scope,plan,risk=.01,streams=1,verifyAudit,qualityGap=.1}={}){
 ok(id(scope)&&Array.isArray(plan)&&plan.length>0&&Array.from(plan).every(x=>x===null||Array.isArray(x)&&x.length===2&&Array.from(x).every(id)&&x[0]!==x[1]),"invalid prospective audit plan");
 ok(Number.isFinite(risk)&&risk>0&&risk<.5&&Number.isSafeInteger(streams)&&streams>=1&&typeof verifyAudit==="function"&&unit(qualityGap),"invalid audit design");
 const schedule=Object.freeze(plan.map(x=>x===null?null:Object.freeze([...x])));
 const config=contextConfigT3({horizon:schedule.length,agents:streams,contexts:1,detectors:1,systemRisk:2*risk,margin:.15},{equalDelivery:.5});
 let state=createContextEDetectorT3(config),planned=0,complete=0,informative=0,positive=0,negative=0,busy=false;
 function advance(records=[]){
  ok(!busy&&state.tick<schedule.length&&Array.isArray(records)&&records.length<=2,"invalid or reentrant audit batch");
  busy=true;
  try{
   const tick=state.tick+1,pair=schedule[tick-1],values=new Map();
   if(pair===null){ok(records.length===0,"unscheduled audit");state=stepContextEDetectorT3(state,null,"equalDelivery",config);return snapshot(null);}
   const counts=new Map();for(const r of records)if(r&&pair.includes(r.id))counts.set(r.id,(counts.get(r.id)??0)+1);
   for(const r of records){
    if(!r||!pair.includes(r.id)||counts.get(r.id)!==1||r.tick!==tick||!unit(r.quality)||typeof r.delivered!=="boolean")continue;
    const canonical=Object.freeze({domain:"IMAS/T3/delivery-audit/v1",scope,tick,id:r.id,quality:r.quality,delivered:r.delivered});
    if(verifyAudit(canonical,r.proof)===true)values.set(r.id,canonical);
   }
   // Worst-case completion for incomplete audits avoids informative audit dropout.
   let x=-1,known=false,different=false;
   if(values.size===2){
    known=true;const a=values.get(pair[0]),b=values.get(pair[1]);
    different=Math.abs(a.quality-b.quality)>qualityGap;
    x=different?Math.sign(a.quality-b.quality)*(Number(a.delivered)-Number(b.delivered)):0;
   }
   const next=stepContextEDetectorT3(state,(1-x)/2,"equalDelivery",config);
   state=next;planned++;complete+=Number(known);informative+=Number(known&&different);positive+=Number(known&&x===1);negative+=Number(known&&x===-1);
   return snapshot(known?x:null);
  }finally{busy=false;}
 }
 function snapshot(contrast){return Object.freeze({tick:state.tick,planned,complete,informative,positive,negative,contrast,logE:state.logE,logThreshold:state.logThreshold,alarm:state.latched,scope:"diagnostic only; conditional comparable delivery null; no quarantine or authorization"});}
 return Object.freeze({advance,get tick(){return state.tick;},plan:schedule,risk,streams,qualityGap});
}
