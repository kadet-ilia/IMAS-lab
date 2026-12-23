import test from "node:test";
import assert from "node:assert/strict";
import {runT3Workbench} from "../../gui/src/trustT3/workbench.js";
const cfg={n:7,actualFaults:1,badBound:1,horizon:140,seed:20261227};
test("isolated workbench executes the native T3 path for each detector",()=>{for(const detector of ["fixed","cusum","eprocess"]){const r=runT3Workbench({...cfg,detector});assert.equal(r.trajectory.length,140);assert.equal(r.rows.length,3);assert.equal(r.assumptions.operationalAuthorization,false);assert.equal(r.passport.decision_timing,"pre_evidence");assert.equal(r.assumptions.designBoundSatisfiedInGenerator,true);}});
test("workbench preserves synthetic stress provenance and rejects malformed input",()=>{const r=runT3Workbench({...cfg,detector:"eprocess",contextStress:true,badBound:0});assert.equal(r.assumptions.designBoundSatisfiedInGenerator,false);assert.equal(r.passport.contextSchedule[1].honestQuality,.25);assert.equal(r.assumptions.conditionalCalibration,false);assert.throws(()=>runT3Workbench({...cfg,n:2}));assert.throws(()=>runT3Workbench({...cfg,actualFaults:4}));assert.throws(()=>runT3Workbench({...cfg,badBound:4}));});
