// Reference replay journal for the simulation controller. The trusted store
// must provide durable atomic CAS and an independently protected monotonic
// revision. seal/verify must authenticate the complete canonical record.
// This module is NOT a durable store or PKI and does not implement epoch recovery.
import {createT3SimulationController} from "./simulation.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const revision=x=>Number.isSafeInteger(x)&&x>=0;
function canonical(x){
  if(x===null||typeof x==="boolean"||typeof x==="string")return JSON.stringify(x);
  if(typeof x==="number"){ok(Number.isFinite(x),"nonfinite journal value");return JSON.stringify(x);}
  if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";
  ok(x&&Object.getPrototypeOf(x)===Object.prototype,"journal requires plain JSON");
  return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
}
function frameJSON(frame,n){
  ok(frame&&Array.isArray(frame.values)&&frame.values.length===n&&Array.isArray(frame.available)&&frame.available.length===n&&frame.available.every(x=>typeof x==="boolean")&&Array.isArray(frame.evidence)&&frame.evidence.length===n&&frame.evidence.every(r=>Array.isArray(r)&&r.length===n),"invalid journal frame");
  const numeric=x=>{ok(x===null||typeof x==="number"&&(Number.isFinite(x)||Number.isNaN(x)),"invalid journal number");return Number.isNaN(x)?null:x;};
  const profile=frame.contextProfile;
  ok(profile===undefined||profile===null||typeof profile==="string"&&profile.length>0&&profile.length<=128,"invalid journal context profile");
  return {values:frame.values.map(numeric),available:[...frame.available],evidence:frame.evidence.map(r=>r.map(numeric)),...(profile===undefined?{}:{contextProfile:profile})};
}
export function createJournaledT3({runId,options,store,seal,verify}){
  ok(typeof runId==="string"&&runId.length>0&&runId.length<=128&&typeof store?.read==="function"&&typeof store?.commit==="function"&&typeof seal==="function"&&typeof verify==="function","trusted journal adapters required");
  const config=canonical(options),fixed=JSON.parse(config),n=fixed.n;
  const controller=createT3SimulationController(fixed);
  const loaded=store.read(runId);
  ok(loaded&&revision(loaded.revision),"invalid trusted revision");
  let rev=loaded.revision,frames=[],failed=false;
  if(rev===0){ok(loaded.record===null,"unexpected initial record");}
  else{
    const r=loaded.record;
    ok(r&&typeof r.payload==="string"&&typeof r.tag==="string"&&verify(r.payload,r.tag)===true,"journal authentication failed");
    const record=JSON.parse(r.payload);
    ok(canonical(record)===r.payload&&record.version===1&&record.runId===runId&&record.revision===rev&&canonical(record.options)===config&&Array.isArray(record.frames)&&record.frames.length===rev&&rev<=fixed.horizon,"journal rollback or configuration mismatch");
    frames=record.frames.map(f=>frameJSON(f,n));
    for(const f of frames)controller.advance(f);
  }
  function advance(frame){
    ok(!failed,"journal controller requires reload");
    const f=frameJSON(frame,n);
    // If an exception occurs after controller mutation, never publish results
    // or reuse this instance; restore from the trusted committed record.
    try{
      const result=controller.advance(f),next=rev+1,newFrames=[...frames,f];
      const payload=canonical({version:1,runId,revision:next,options:fixed,frames:newFrames});
      const tag=seal(payload);
      ok(typeof tag==="string"&&tag.length>0,"invalid journal authentication tag");
      ok(store.commit(runId,rev,{revision:next,record:{payload,tag}})===true,"journal CAS failed");
      rev=next;frames=newFrames;return result;
    }catch(error){failed=true;throw error;}
  }
  return Object.freeze({advance,get revision(){return rev;},get failed(){return failed;}});
}
