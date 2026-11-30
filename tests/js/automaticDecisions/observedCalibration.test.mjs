import test from "node:test";
import assert from "node:assert/strict";
import {observedTables,observedPoint} from "../../../gui/src/automaticDecisions/observedCalibration.js";
import {validateObservations,partialExampleDataset} from "../../../gui/src/automaticDecisions/dataValidation.js";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
test("Informative absence is evidence under observed stable law",()=>{
 const T=observedTables([[[1000,9000,0]],[[9000,0,1000]]],.05),I=observedPoint(EXTRA_DEFAULTS,T,[0]);
 assert.ok(I[0]>.8&&I[1]<1);assert.ok(T.priorBounds[0]<.5&&T.priorBounds[1]>.5);
 assert.throws(()=>observedTables([[[0,0]],[[1,1]]],.05));
});
test("Equal class law intervals contain the prior; probability boxes contain simplex center",()=>{
 const T=observedTables([[[5,10,5]],[[5,10,5]]],.05);
 for(let i=0;i<3;i++){const [l,h]=observedPoint(EXTRA_DEFAULTS,T,[i]);assert.ok(l<=.5&&h>=.5);}
 for(let x=0;x<2;x++)for(let j=0;j<3;j++)assert.ok(T.low[x][0][j]<=T.hat[x][0][j]&&T.high[x][0][j]>=T.hat[x][0][j]);
});
test("Observed mode is a separate fourth comparator and does not use test labels in decisions",()=>{
 const f=partialExampleDataset(300,42),c={...EXTRA_DEFAULTS,calibrationMode:"observed",trainFraction:.6},a=validateObservations(f,c);
 assert.equal(a.summary.length,4);assert.ok(a.partial.observed);assert.equal(a.certified,false);
 const b=validateObservations({...f,rows:f.rows.map((v,i)=>i<180?v:{...v,x:1-v.x})},c);
 assert.deepEqual(a.partial.observed,b.partial.observed);assert.deepEqual(a.trace.map(v=>v.action),b.trace.map(v=>v.action));
});
