import test from "node:test";
import assert from "node:assert/strict";
import {calibrateDeliveryContrastT3} from "../../gui/src/trustT3/deliveryCalibration.js";
const rows=(prefix,n,q)=>Array.from({length:n},(_,i)=>({id:prefix+i,contrast:q}));
const base={scope:"pair",training:rows("train",1000,.3),validation:rows("hold",1000,.3)};
test("calibration is fixed by training and cannot certify conditional transfer",()=>{
 const a=calibrateDeliveryContrastT3(base),b=calibrateDeliveryContrastT3({...base,validation:rows("hold",1000,1)});
 assert.equal(a.allowance,b.allowance);assert.ok(a.allowance>.3);assert.equal(b.validationDiagnostic,"contradiction");assert.equal(a.operationalAuthorization,false);assert.equal(a.conditionalTransferEstablished,false);
});
test("missing units conservatively raise allowance, family correction and transfer widen",()=>{
 const a=calibrateDeliveryContrastT3(base);
 for(const b of [{...base,training:rows("train",1000,null)},{...base,familySize:3},{...base,transferAllowance:.1}])assert.ok(calibrateDeliveryContrastT3(b).allowance>a.allowance);
 assert.equal(calibrateDeliveryContrastT3({...base,training:rows("train",1000,null)}).allowance,1);
});
test("overlap, malformed units and invalid risk fail closed",()=>{
 for(const b of [{...base,validation:base.training},{...base,training:rows("train",1,2)},{...base,calibrationRisk:0}])assert.throws(()=>calibrateDeliveryContrastT3(b));
});
