import test from "node:test";
import assert from "node:assert/strict";
import {assessT3Acceptance} from "../../gui/src/trustT3/acceptance.js";
test("missing evidence fails closed",()=>{const r=assessT3Acceptance();assert.equal(r.ready,false);assert.equal(r.passed,0);});
test("synthetic scale smoke cannot pass full horizon",()=>{const r=assessT3Acceptance({scaleSizes:[21,50,100,160],scaleFullHorizon:false});assert.equal(r.gates.find(g=>g.id==="scale").pass,false);});
test("all gates require explicit evidence",()=>{const r=assessT3Acceptance({nativeRegression:true,pairedComparison:true,independentRuns:60,nominalOperationalCoverage:.95,conditionalCalibration:true,scaleSizes:[21,50,100,160],scaleFullHorizon:true,riskBudgetVerified:true,durableAuthenticatedState:true,reproducibleArtifacts:true});assert.equal(r.ready,true);assert.equal(r.passed,8);});
test("insufficient runs and nonfinite availability fail",()=>{const r=assessT3Acceptance({pairedComparison:true,independentRuns:59,nominalOperationalCoverage:Infinity});assert.equal(r.passed,0);});
