import test from "node:test";
import assert from "node:assert/strict";
import {CAPACITY_PROTOCOL,CAPACITY_CANDIDATES,CAPACITY_BASELINE,capacityPlan,capacityConfig,capacityLossCap,capacityGate,capacityPlanningN,evaluateCapacityUnit,summarizeCapacity} from "../../../gui/src/automaticDecisions/queueCapacityP2.js";
test("frozen plan and active configuration axes",()=>{
 const p=capacityPlan();assert.equal(p.length,1368);assert.equal(new Set(p.map(v=>JSON.stringify(v))).size,p.length);assert.equal(CAPACITY_CANDIDATES.length,16);assert.equal(p[0].root,202612101);assert.equal(capacityPlan(2,4)[0].root,202612091);assert.notEqual(p[0].root,capacityPlan(2,4)[0].root);
 const u=p[0],cfg=id=>capacityConfig(u,CAPACITY_CANDIDATES.find(v=>v.id===id));
 assert.equal(cfg("A/fixed-0.35").operatorSpec.length,1);assert.equal(cfg(CAPACITY_BASELINE).c,.65);assert.equal(cfg("ABR-reserve/deadline").operatorSpec.filter(v=>v.reserve).length,1);assert.equal(cfg("ABR-permanent/deadline").operatorSpec.filter(v=>v.reserve).length,0);
 assert.ok(capacityLossCap(u,CAPACITY_CANDIDATES.at(-1))>0);assert.throws(()=>capacityPlan(0,64));
});
test("gate fails closed on unknown, invalid range, incomplete and missing strict bound",()=>{
 assert.equal(capacityGate([.9,null],"slaSuccess",1,2,.1).empirical,null);assert.equal(capacityGate([1.2,.9],"slaSuccess",1,2,.1).bound,null);
 assert.equal(capacityGate([.9],"slaSuccess",1,2,.1).empirical,null);
 const g=capacityGate([.9,.9],"slaSuccess",1,2,.1);assert.equal(g.empirical,true);assert.equal(g.certified,false);
 assert.equal(capacityGate([.9,.9],"slaSuccess",1,2,null).certified,null);
 assert.equal(capacityPlanningN(0,1728,.025),null);assert.ok(capacityPlanningN(.05,1728,.025)>capacityPlanningN(.1,1728,.025));
});
test("production trajectory, same arrivals for all staffing candidates, independent arithmetic audit",()=>{
 const r=evaluateCapacityUnit(capacityPlan(2,2)[0],{raw:true});
 assert.equal(r.audit.policies,16);assert.equal(r.audit.events,16*r.N);
 assert.ok(r.policies.every(v=>v.metrics.N===r.N&&v.metrics.unsafe===0));
 const s=r.ledgers[0].fixture.stream;assert.ok(r.ledgers.every(v=>v.fixture.stream===s));
 const incomplete=summarizeCapacity([r,r],2,2);assert.equal(incomplete.complete,false);assert.equal(incomplete.completed,0);assert.ok(incomplete.decisions.every(v=>v.selected===null));
});
