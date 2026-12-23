import test from "node:test";
import assert from "node:assert/strict";
import {createGuardedDeliveryAuditT3} from "../../gui/src/trustT3/calibrationGuard.js";
const horizon=100,plan=Array.from({length:horizon},()=>["a","b"]);
const config={calibration:{allowance:.3,calibrationRisk:.005,conditionalTransferEstablished:false},main:{scope:"main",plan,risk:.005,verifyAudit:()=>true},reference:{scope:"reference",plan,risk:.005,verifyAudit:()=>true},referenceTTL:3,calibrationTTL:100};
const frame=(tick,a,b)=>[{tick,id:"a",quality:1,delivered:a},{tick,id:"b",quality:0,delivered:b}];
test("reference shift withdraws interpretation and never authorizes or widens calibration",()=>{
 const g=createGuardedDeliveryAuditT3(config);let r;
 for(let t=1;t<=60;t++)r=g.advance(frame(t,true,false),frame(t,true,false));
 assert.equal(r.withdrawal.reason,"reference_contrast_shift");assert.equal(r.unresolvedSignal,true);assert.equal(r.signalWithReferenceNotRejected,false);assert.equal(r.operationalAuthorization,false);assert.equal(g.allowance,.3);assert.equal(g.totalRisk,.015);
});
test("missing and expired references are latched; later reference cannot restore calibration",()=>{
 const g=createGuardedDeliveryAuditT3(config);let r;
 for(let t=1;t<=3;t++)r=g.advance(frame(t,true,true),[]);
 assert.equal(r.withdrawal.reason,"reference_unavailable");r=g.advance(frame(4,true,true),frame(4,true,true));assert.equal(r.referenceNotRejected,false);
 const h=createGuardedDeliveryAuditT3({...config,calibrationTTL:2});
 for(let t=1;t<=3;t++)r=h.advance(frame(t,true,true),frame(t,true,true));
 assert.equal(r.withdrawal.reason,"calibration_expired");assert.equal(r.conditionalTransferEstablished,false);
 assert.throws(()=>createGuardedDeliveryAuditT3({...config,reference:config.main}));
});
