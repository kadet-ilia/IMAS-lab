import test from "node:test";
import assert from "node:assert/strict";
import {runT3Workbench} from "../../gui/src/trustT3/workbench.js";
test("workbench exposes adaptive single risk, selected telemetry and fresh partitions",()=>{
 const c={n:7,actualFaults:1,badBound:1,horizon:100,detector:"eprocess",contextStatistic:"sparseMean",partitionStress:true,dynamicTopology:true,freshTopology:true,rosterMode:"adaptive",rosterSize:4,adaptiveMemory:.8,messageLoss:.1};
 const r=runT3Workbench(c);assert.equal(r.version,"t3-workbench-0.15.0");assert.equal(r.passport.adaptiveRoster.totalRisk,.05);assert.equal(r.passport.adaptiveRoster.groups,4);assert.equal(r.passport.adaptiveRoster.operationalAuthorization,false);assert.equal(r.passport.freshTopology.history.length,3);assert.ok(r.trajectory.every(x=>x.adaptiveRoster.selectedObserved<=x.adaptiveRoster.telemetryObserved));assert.throws(()=>runT3Workbench({...c,adaptiveMemory:1}));assert.throws(()=>runT3Workbench({...c,dynamicTopology:false}));
});
