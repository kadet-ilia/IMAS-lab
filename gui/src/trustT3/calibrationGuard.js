// Independently verified reference audit of applicability of a frozen channel
// calibration. Absence of rejection does NOT establish transfer or authorize
// quarantine. A missing/stale reference or a reference alarm latches withdrawal.
import {createDeliveryAuditT3} from "./deliveryAudit.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export function createGuardedDeliveryAuditT3({calibration,main,reference,referenceTTL,calibrationTTL}={}){
 ok(calibration&&calibration.conditionalTransferEstablished===false&&Number.isFinite(calibration.allowance)&&calibration.allowance>=0&&calibration.allowance<=1&&calibration.calibrationRisk>0&&calibration.calibrationRisk<1,"invalid frozen calibration");
 ok(main&&reference&&main.scope!==reference.scope&&Array.isArray(main.plan)&&Array.isArray(reference.plan)&&main.plan.length===reference.plan.length&&main.plan.length>0&&typeof main.verifyAudit==="function"&&typeof reference.verifyAudit==="function"&&main.verifyAudit!==reference.verifyAudit,"independent reference scope and verifier required");
 const horizon=main.plan.length,allowance=calibration.allowance;
 ok(Number.isSafeInteger(referenceTTL)&&referenceTTL>=1&&referenceTTL<=horizon&&Number.isSafeInteger(calibrationTTL)&&calibrationTTL>=1&&calibrationTTL<=horizon&&main.risk>0&&reference.risk>0&&calibration.calibrationRisk+main.risk+reference.risk<1,"invalid time or risk budget");
 const plan=(p)=>p.map(x=>x===null?null:[x[0],x[1],allowance]);
 const a=createDeliveryAuditT3({...main,plan:plan(main.plan)}),b=createDeliveryAuditT3({...reference,plan:plan(reference.plan)});
 const totalRisk=calibration.calibrationRisk+main.risk+reference.risk;
 let lastReference=null,withdrawal=null,poisoned=false,busy=false;
 function advance(mainRecords=[],referenceRecords=[]){
  ok(!busy&&!poisoned&&a.tick===b.tick&&a.tick<horizon,"unavailable guarded audit");
  busy=true;
  try{
   const ref=b.advance(referenceRecords),result=a.advance(mainRecords);
   if(ref.contrast!==null)lastReference=ref.tick;
   if(withdrawal===null&&(ref.alarm||ref.tick>calibrationTTL||lastReference===null&&ref.tick>=referenceTTL||lastReference!==null&&ref.tick-lastReference>=referenceTTL))withdrawal=Object.freeze({tick:ref.tick,reason:ref.alarm?"reference_contrast_shift":ref.tick>calibrationTTL?"calibration_expired":"reference_unavailable"});
   return Object.freeze({tick:result.tick,main:result,reference:ref,withdrawal,lastReference,totalRisk,referenceNotRejected:withdrawal===null&&lastReference!==null,
    unresolvedSignal:result.alarm&&(withdrawal!==null||lastReference===null),signalWithReferenceNotRejected:result.alarm&&withdrawal===null&&lastReference!==null,conditionalTransferEstablished:false,operationalAuthorization:false});
  }catch(e){poisoned=true;throw e;}finally{busy=false;}
 }
 return Object.freeze({advance,get tick(){return a.tick;},totalRisk,allowance,operationalAuthorization:false});
}
