import test from "node:test";
import assert from "node:assert/strict";
import {runT3Workbench} from "../../gui/src/trustT3/workbench.js";
test("workbench network stress retains sparse profile, recovery dwell and explicit provenance",()=>{
 const r=runT3Workbench({n:7,actualFaults:1,badBound:1,horizon:140,detector:"eprocess",contextStatistic:"sparseMean",contextStress:true,contextUncertain:true,restartUnqualified:true,restartGoodTicks:3,messageLoss:.1,partitionStress:true});
 assert.equal(r.trajectory.length,140);assert.equal(r.passport.contextDetector.statistic,"sparseMean");assert.equal(r.passport.contextSchedule[1].profile,"uncertain");assert.ok(r.passport.contextDetector.missingness);assert.equal(r.passport.qualification.restartGoodTicks,3);assert.equal(r.parameters.partitionStress,true);assert.equal(r.assumptions.operationalAuthorization,false);
 assert.ok(r.trajectory.some(x=>x.delivered_available_agents<7));assert.throws(()=>runT3Workbench({messageLoss:1.1}));assert.throws(()=>runT3Workbench({restartGoodTicks:0}));assert.throws(()=>runT3Workbench({contextStatistic:"sparseMean",detector:"fixed"}));
});
