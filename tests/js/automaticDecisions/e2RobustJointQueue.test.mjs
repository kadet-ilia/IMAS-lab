import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-robust-joint-campaign.mjs";
import {robustJointQueue,validateJointRobust} from "../../../gui/src/automaticDecisions/robustJointQueue.js";
test("Ten analytic controls: timing, budgets, conflicting laws, staffing, M15",()=>{for(let i=0;i<10;i++)assert.equal(runConfig(i,true).control,true);});
test("Constraints are not bypassed by queue and failure price",()=>{
 const c={...config(2,true),failureCost:1000,safeAction0:false,safeAction1:false};const r=robustJointQueue(c);assert.ok(r.summary.every(v=>v.coverage===0));
});
test("Deterministic replay and exact finite constrained front",()=>{
 const a=runConfig(0).result,b=robustJointQueue(a.appliedModel);assert.deepEqual(a.summary,b.summary);assert.equal(a.selected,b.selected);assert.ok(a.designs.every(v=>v.exact.status==="exact"));assert.ok(a.optimalityGap<=1e-7);
});
test("Strict conditions and permissive conditions evaluated separately",()=>{
 const r=runConfig(4).result;assert.ok(r.summary.every(v=>v.feasible===Object.values(v.gates).every(Boolean)));assert.ok(r.designs.every(d=>d.rectangularUpper>=d.lower-1e-8));
});
test("Invalid inputs fail closed",()=>{
 const c=config(0,true);
 for(const d of [{jqHorizon:7},{jqBudget:-1},{jqJobs:[]},{jqCalendar:[[1,true,true]]},{jqLaws:[]},{safeMinDelivered:2},{jqMaxNodes:0}])assert.throws(()=>validateJointRobust({...c,...d}));
});
