import test from "node:test";
import assert from "node:assert/strict";
import {fitObservedJoint,jointObservedPoint} from "../../../gui/src/automaticDecisions/observedShift.js";
import {validateObservations,partialExampleDataset} from "../../../gui/src/automaticDecisions/dataValidation.js";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
test("Joint law captures equal marginals and class-dependent dependence",()=>{
 const rows=Array.from({length:4000},(_,i)=>{const x=i%2,y=Math.floor(i/2)%2;return {x,agents:[[y],[x?1-y:y]]};});
 const a=fitObservedJoint([1,1],rows,.05),b=fitObservedJoint([1,1],rows,.05,.1,.1);
 const I=jointObservedPoint(EXTRA_DEFAULTS,a,[1,1]),J=jointObservedPoint(EXTRA_DEFAULTS,b,[1,1]);
 assert.ok(I[1]<.2);assert.ok(J[0]<=I[0]&&J[1]>=I[1]);
 assert.throws(()=>fitObservedJoint([10,10,10],rows,.05));
});
test("Joint observed evaluation preserves preceding four policies and has no test-label leakage",()=>{
 const f=partialExampleDataset(300,42),c={...EXTRA_DEFAULTS,calibrationMode:"jointObserved",trainFraction:.6,observedTV:.02,observedPriorShift:.03};
 const a=validateObservations(f,c),old=validateObservations(f,{...c,calibrationMode:"observed"});
 assert.equal(a.summary.length,5);assert.deepEqual(a.summary.slice(0,4),old.summary);assert.equal(a.certified,false);
 const b=validateObservations({...f,rows:f.rows.map((v,i)=>i<180?v:{...v,x:1-v.x})},c);
 assert.deepEqual(a.partial.joint,b.partial.joint);assert.deepEqual(a.trace.map(v=>v.action),b.trace.map(v=>v.action));
});
