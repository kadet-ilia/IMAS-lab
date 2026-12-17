import test from "node:test";
import assert from "node:assert/strict";
import {runT3Workbench} from "../../gui/src/trustT3/workbench.js";
test("workbench exports fixed hybrid roster, unchanged fault bound and availability diagnostics",()=>{
 const c={n:7,actualFaults:1,badBound:1,horizon:140,detector:"eprocess",contextStatistic:"sparseMean",partitionStress:true,messageLoss:.1,rosterMode:"hybrid",rosterSize:4,missingPatience:6,contextStress:true,contextUncertain:true};
 const r=runT3Workbench(c);assert.equal(r.passport.localRoster.size,4);assert.equal(r.passport.localRoster.mode,"hybrid");assert.equal(r.passport.groupFaultBound,1);assert.equal(r.passport.qualification.missingRevocationPatience,6);assert.ok(r.trajectory.every(x=>x.availability&&x.availability.meanDelivery>=0&&x.availability.meanDelivery<=1));assert.ok(r.trajectory.some(x=>x.availability.noQuorum>0));assert.equal(r.assumptions.operationalAuthorization,false);
 assert.throws(()=>runT3Workbench({...c,partitionStress:false}));assert.throws(()=>runT3Workbench({...c,rosterSize:2}));assert.throws(()=>runT3Workbench({...c,missingPatience:2}));
});
