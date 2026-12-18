import test from "node:test";
import assert from "node:assert/strict";
import {runT3Workbench} from "../../gui/src/trustT3/workbench.js";
test("workbench bank exposes risk and selected contours with explicit dynamic topology",()=>{
 const c={n:7,actualFaults:1,badBound:1,horizon:100,detector:"eprocess",contextStatistic:"sparseMean",partitionStress:true,dynamicTopology:true,rosterMode:"bank",rosterSize:4,messageLoss:.1};
 const r=runT3Workbench(c);assert.equal(r.version,"t3-workbench-0.14.0");assert.equal(r.passport.rosterBank.members.length,3);assert.equal(r.passport.rosterBank.operationalAuthorization,false);assert.ok(r.trajectory.every(x=>x.rosterBank));assert.throws(()=>runT3Workbench({...c,dynamicTopology:false}));assert.throws(()=>runT3Workbench({...c,partitionStress:false}));
});
