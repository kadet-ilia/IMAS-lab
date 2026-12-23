import test from "node:test";
import assert from "node:assert/strict";
import {advisoryTrimT3} from "../../gui/src/trustT3/advisory.js";
import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
test("advisory interval encloses every honest subset and trim stays inside honest range",()=>{
 const values=[-2,-.8,.1,.4,1,1.9],rows=values.map((value,i)=>({id:"a"+i,value,available:true})),r=advisoryTrimT3(rows,{badBound:2});
 for(let mask=0;mask<64;mask++){const honest=values.filter((_,i)=>!(mask>>i&1));if(honest.length<4)continue;const mean=honest.reduce((a,b)=>a+b,0)/honest.length;
  assert.ok(mean>=r.honestMeanInterval[0]-1e-12&&mean<=r.honestMeanInterval[1]+1e-12);
  assert.ok(r.value>=Math.min(...honest)&&r.value<=Math.max(...honest));}
 assert.equal(r.operationalAuthorization,false);assert.equal(r.operatorReviewRequired,true);
 assert.equal(advisoryTrimT3(rows.slice(0,4),{badBound:2}).available,false);assert.throws(()=>advisoryTrimT3([rows[0],rows[0]],{badBound:0}));
});
test("degraded recommendation never grants eligibility or replaces strict collective decision",()=>{
 const n=7,options={n,horizon:60,badBound:1,policy:{qualificationMode:"sequential"}},a=createT3SimulationController(options),b=createT3SimulationController({...options,advisory:true});
 const f={values:Array(n).fill(.6),available:Array(n).fill(true),evidence:Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?NaN:1))};
 let offered=0,strict=0;
 for(let t=1;t<=60;t++){const x=a.advance(f),y=b.advance(f);assert.deepEqual(y.admitted,x.admitted);assert.deepEqual(y.full,x.full);if(y.advisory?.available)offered++;if(y.full.available){strict++;assert.equal(y.advisory,null);}}
 assert.ok(offered>0&&strict>0);
});
