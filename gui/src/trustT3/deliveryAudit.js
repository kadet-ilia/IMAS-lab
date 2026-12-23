// Independent audit of selective delivery. No inference of attacker identity.
// Pairs must be fixed before current outcomes, in comparable channel strata.
// Audits must independently establish latent quality AND original delivery.
import {contextConfigT3,createContextEDetectorT3,stepContextEDetectorT3} from "./context.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function createDeliveryAuditT3({scope,plan,risk=.01,streams=1,verifyAudit,qualityGap=.1}={}){
 ok(id(scope)&&Array.isArray(plan)&&plan.length>0&&Array.from(plan).every(x=>x===null||Array.isArray(x)&&(x.length===2||x.length===3&&unit(x[2]))&&id(x[0])&&id(x[1])&&x[0]!==x[1]),"invalid prospective audit plan");
 ok(Number.isFinite(risk)&&risk>0&&risk<.5&&Number.isSafeInteger(streams)&&streams>=1&&typeof verifyAudit==="function"&&unit(qualityGap),"invalid audit design");
 const schedule=Object.freeze(plan.map(x=>x===null?null:Object.freeze([...x])));
 // A bound must be established before latent qualities and deliveries.
 const bounds=[...new Set(schedule.filter(x=>x!==null&&(x[2]??0)<1).map(x=>x[2]??0))];
 ok(bounds.length<=32,"too many distinct predeclared contrast bounds");
 const profiles=Object.fromEntries(bounds.map((d,i)=>["bound"+i,(1-d)/2]));
 if(!bounds.length)profiles.inactive=.5;
 const margin=Math.min(.15,...Object.values(profiles).map(b=>b/2));
 const config=contextConfigT3({horizon:schedule.length,agents:streams,contexts:1,detectors:1,systemRisk:2*risk,margin},profiles);
 let state=createContextEDetectorT3(config),planned=0,complete=0,informative=0,positive=0,negative=0,busy=false;
 function advance(records=[]){
  ok(!busy&&state.tick<schedule.length&&Array.isArray(records)&&records.length<=2,"invalid or reentrant audit batch");
  busy=true;
  try{
   const tick=state.tick+1,pair=schedule[tick-1],values=new Map();
   if(pair===null){ok(records.length===0,"unscheduled audit");state=stepContextEDetectorT3(state,null,null,config);return snapshot(null,null);}
   const counts=new Map();for(const r of records)if(r&&pair.slice(0,2).includes(r.id))counts.set(r.id,(counts.get(r.id)??0)+1);
   for(const r of records){
    if(!r||!pair.slice(0,2).includes(r.id)||counts.get(r.id)!==1||r.tick!==tick||!unit(r.quality)||typeof r.delivered!=="boolean")continue;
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
   const d=pair[2]??0,profile=d===1?null:"bound"+bounds.indexOf(d);
   const next=stepContextEDetectorT3(state,d===1?null:(1-x)/2,profile,config);
   state=next;planned++;complete+=Number(known);informative+=Number(known&&different);positive+=Number(known&&x===1);negative+=Number(known&&x===-1);
   return snapshot(known?x:null,d);
  }finally{busy=false;}
 }
 function snapshot(contrast,maxContrast){return Object.freeze({tick:state.tick,planned,complete,informative,positive,negative,contrast,maxContrast,logE:state.logE,logThreshold:state.logThreshold,alarm:state.latched,scope:"diagnostic only; conditional upper bound on oriented delivery contrast; no quarantine or authorization"});}
 return Object.freeze({advance,get tick(){return state.tick;},plan:schedule,risk,streams,qualityGap});
}
