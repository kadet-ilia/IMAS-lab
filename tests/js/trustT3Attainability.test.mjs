import test from "node:test";
import assert from "node:assert/strict";
import {qualificationAttainabilityT3,binaryRosterAttainabilityT3} from "../../gui/src/trustT3/attainability.js";
test("binary worst-case law agrees with exhaustive independent three-observer enumeration",()=>{
 const a=binaryRosterAttainabilityT3({m:3,f:1,delivery:1,quality:1});assert.equal(a.quorumProbability,0); // all f withhold: r=2 cannot exceed 2f
 const b=binaryRosterAttainabilityT3({m:5,f:1,delivery:1,quality:.5});
 assert.ok(Math.abs(b.meanLowerCompletedMedian-5/16)<1e-12);assert.equal(b.quorumProbability,1);
 assert.equal(binaryRosterAttainabilityT3({m:5,f:1,delivery:0,quality:1}).meanLowerCompletedMedian,0);
 assert.ok(Math.abs(binaryRosterAttainabilityT3({m:159,f:32,delivery:.8,quality:.92}).mass-1)<1e-10);
});
test("ideal path reachability is necessary only and fixed risk is respected",()=>{
 const model={horizon:160,agents:21,risk:.025,maxEpisodes:2};
 const a=qualificationAttainabilityT3({model,sampleMean:.8,remaining:40});
 assert.ok(a.requiredAdditionalIdeal!==null);assert.equal(a.requiredAdditionalAtMean,null);
 assert.equal(qualificationAttainabilityT3({model,sampleMean:1,remaining:1}).requiredAdditionalIdeal,null);
 assert.equal(a.operationalAuthorization,false);
});
