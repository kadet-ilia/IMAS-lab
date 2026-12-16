// Finite global epoch coordinator. Each restart consumes a preallocated
// risk slice and starts from zero evidence. No implicit eligibility carryover.
// Trusted authorization must bind the epoch transition and prior recovery state.
// In-memory reference only: persistent anti-rollback and PKI remain external.
import {createT3Policy} from "./policy.js";
import {epochRiskPlan} from "./qualification.js";
export function createT3EpochCoordinator({agents,contexts,model={},policy={},epochs=1,totalRisk=.05,verifyEvidence,verifyRecovery,verifyEpoch}){
  if(typeof verifyEpoch!=="function"||typeof verifyEvidence!=="function"||typeof verifyRecovery!=="function")throw new TypeError("trusted verifiers required");
  const plan=epochRiskPlan({totalRisk,epochs});
  const A=[...agents],C=[...contexts],m={...model},p={...policy};
  if(Array.isArray(m.lambdas))m.lambdas=Object.freeze([...m.lambdas]);
  let epoch=1,last=null,used=new Set();
  function build(n){
    return createT3Policy({agents:A,contexts:C,model:{...m,systemRisk:plan[n-1].risk},policy:p,
      verifyEvidence:(e,proof)=>verifyEvidence(Object.freeze({...e,epoch:n}),proof),
      verifyRecovery:(a,proof)=>verifyRecovery(Object.freeze({...a,epoch:n}),proof)});
  }
  let active=build(epoch);
  function advance(events=[],authorizations=[]){
    if(!Array.isArray(events)||!Array.isArray(authorizations))throw new TypeError("invalid batch");
    // All submitted messages must bind the epoch in their authenticated contents.
    if(events.some(e=>e?.epoch!==epoch)||authorizations.some(a=>a?.epoch!==epoch))throw new RangeError("wrong evidence epoch");
    const result=active.advance(events,authorizations);
    last=result.results.map(r=>Object.freeze({context:r.context,target:r.target,status:r.status,recoveryCount:r.recoveryCount}));
    return {...result,epoch,risk:plan[epoch-1].risk};
  }
  function nextEpoch(request,proof){
    if(active.tick!==active.model.horizon||epoch>=plan.length||!last)throw new RangeError("epoch transition unavailable");
    if(!request||typeof request.id!=="string"||!request.id||used.has(request.id)||request.from!==epoch||request.to!==epoch+1)throw new RangeError("invalid transition");
    if(last.some(r=>r.status==="QUARANTINED"||(r.status==="RECOVERY"&&r.recoveryCount<active.policy.recoveryTicks)))throw new RangeError("unresolved quarantine or recovery");
    const record=Object.freeze({id:request.id,from:epoch,to:epoch+1,previous:Object.freeze([...last])});
    if(verifyEpoch(record,proof)!==true)throw new RangeError("unauthorized transition");
    const next=build(epoch+1);
    used.add(request.id);epoch++;active=next;last=null;
    return {epoch,tick:0,risk:plan[epoch-1].risk,eligibility:"none_until_requalified"};
  }
  return Object.freeze({advance,nextEpoch,plan,get epoch(){return epoch;},get tick(){return active.tick;}});
}
