import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-long-pomdp-campaign.mjs";
import {longPomdp,longModels,oracleGrid,validateLongPomdp} from "../../../gui/src/automaticDecisions/longPomdp.js";
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,a+" != "+b);
test("Fixed models normalize; common initial mixture is reconstructed",()=>{
 const c=validateLongPomdp({...config(0,true),longShift:.3,pomdpRegimeRadius:.4}),M=longModels(c);
 assert.equal(M.scenarios.length,4);near(M.nominal.reduce((a,b)=>a+b,0),1);
 for(const m of M.models)for(const a of m.actions)for(const row of [...a.T,...a.O])near(row.reduce((x,y)=>x+y,0),1);
 near(M.models[1].actions[0].T[0][1],.3);
});
test("Oracle lower bound keeps hidden X and query resources",()=>{
 const c=validateLongPomdp(config(0,true)),M=longModels(c),O=oracleGrid(c,M.A);
 near(O.V[3][0][0][8],.5);near(O.V[3][1][0][8],.02);near(O.F[3][0],0);
});
test("Eight analytic and fail-closed controls, including H=30 and exact front",()=>{
 for(let i=0;i<8;i++){const r=runConfig(i,true);assert.ok(r.large.lowerBound<=r.large.upperBound+1e-7);assert.ok(r.large.summary.every(v=>v.unsafe===0));}
});
test("Same model, nested budget and deterministic replay",()=>{
 const a=runConfig(17),b=longPomdp(a.large.appliedModel);near(a.large.upperBound,b.upperBound);near(a.large.lowerBound,b.lowerBound);assert.deepEqual(a.large.plans,b.plans);assert.ok(a.large.long.searches.every(s=>s.proof===null||Array.isArray(s.proof)));
});
test("Reject invalid grid, invalid shift, invalid node budget",()=>{
 const c=config(0,true);for(const d of [{longGrid:1},{longShift:1.1},{longNodes:1}])assert.throws(()=>validateLongPomdp({...c,...d}));
});
