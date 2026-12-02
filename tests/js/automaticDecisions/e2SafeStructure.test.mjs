import test from "node:test";
import assert from "node:assert/strict";
import {campaignConfig,runConfig} from "../../../gui/scripts/e2-safe-structure-campaign.mjs";
import {fitStructurePolicy,validateStructurePolicy,pairedStructureBounds,operatingStructure,safeStructureFront,rawObservationId} from "../../../gui/src/automaticDecisions/safeStructure.js";
const c=campaignConfig(0,true);
test("Strict grouped decisions, structural errors, TV widening and technical fail closed",()=>{
 const rows=Array.from({length:4000},(_,i)=>({time:i,x:i%2,observed:[i%2,i%2]}));
 const m=fitStructurePolicy(c,[[0],[1]],rows,.01);
 assert.equal(m.rawActions[rawObservationId([0,0])],0);
 assert.equal(m.rawActions[rawObservationId([1,1])],1);
 const g=validateStructurePolicy(c,m,rows,.001);assert.ok(g.feasible);
 const prohibited=fitStructurePolicy({...c,safeAction0:false,safeAction1:false},[[0],[1]],rows,.01);
 assert.ok(prohibited.rawActions.every(a=>a===2));assert.equal(validateStructurePolicy(c,prohibited,rows,.001).feasible,false);
 const drift=fitStructurePolicy({...c,structSafeTV:.5},[[0],[1]],rows,.01);assert.ok(drift.rawActions.every((a,i)=>a===2||a===m.rawActions[i]));
 const full=fitStructurePolicy({...c,structSafeTV:1},[[0],[1]],rows,.01);assert.ok(full.rawActions.every(a=>a===2));
 const b=pairedStructureBounds(c,m,m,rows,.001);assert.equal(b.lower,0);assert.equal(b.upper,0);
});
test("Pareto front never compensates infeasibility with cost",()=>{
 const rows=[{p:[[0],[1]],feasible:true,riskUpper:.2,coverageLower:.8,dependence:.2,operating:operatingStructure(c,[[0],[1]])},{p:[[0,1]],feasible:false,riskUpper:0,coverageLower:1,dependence:0,operating:operatingStructure(c,[[0,1]])}];
 const f=safeStructureFront(c,rows,[[0],[1]]);assert.equal(f.length,1);assert.equal(f[0].pareto,true);
});
test("Prospective controls: positive NPV, technical refusal, negative economy and chronology",()=>{
 for(let i=0;i<3;i++){
  const {runs}=runConfig(i,true);
  for(const r of runs){
   for(const e of r.epochs)for(const g of e.checks){
    assert.ok((e.trainTimes||[]).every(t=>t<e.freeze));
    assert.ok(g.validationTimes.every(t=>t>=e.validationStart&&r.events[t].reveal<=g.t&&r.events[t].audited));
   }
   for(const z of r.commits){
    assert.ok(z.endExclusive>z.start);assert.ok(z.endExclusive-z.start<=1000);
    if(z.comparison)assert.ok(z.comparison.lowerNPV>c.structEconomyMinNPV);
   }
   for(let j=1;j<5;j++)for(const v of r.events)if(!r.commits.some(z=>z.policy===j&&v.t>=z.start&&v.t<z.endExclusive))assert.equal(v.actions[j],2);
  }
 }
});
