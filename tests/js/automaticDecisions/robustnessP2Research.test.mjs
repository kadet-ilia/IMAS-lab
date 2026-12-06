import test from "node:test";
import assert from "node:assert/strict";
import {RESEARCH_BASE,powerPlan,criterionPowerPlan,admissibleRegion,lawMetrics,uncertainPriorBounds,compressedLaw,priorResearch,factorialResearch,graphJointUnit,externalAudit,monitorResearch} from "../../../gui/src/automaticDecisions/robustnessResearchP2.js";
const c={...RESEARCH_BASE,prior:.35};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,JSON.stringify([x,y]));
test("power grows with family size and precision; no adaptive stop",()=>{
 assert.ok(powerPlan(120,.0125,.2,.025).sufficientN>powerPlan(120,.0125,.2,.05).sufficientN);
 assert.ok(powerPlan(120,.0125,.2,.05).sufficientN>powerPlan(20,.0125,.2,.05).sufficientN);
 const plan=criterionPowerPlan(c,120,.0125);
 assert.equal(plan.perMetric.find(v=>v.metric==="violation").normalizedTargetMargin,.005);
 assert.ok(plan.allCriteriaSufficientN>plan.precisionBenchmark.sufficientN);
});
test("anchored grid does not bridge unknown, missing or violated nodes",()=>{
 const a=[0,1,2,3].map(caseId=>({case:caseId,values:[caseId%2,Math.floor(caseId/2)],complete:true,status:caseId===1?"unknown":"admissible"}));
 assert.deepEqual(admissibleRegion(a,2,2).maximalAnchoredBoxes,[[0,1]]);
 assert.equal(admissibleRegion(a.slice(0,3),2,2).counts.missing,1);
 assert.throws(()=>admissibleRegion([...a,a[0]],2,2),/duplicate/);
});
test("fixed action prior shift exact linear endpoints; nonlinear bound conservative",()=>{
 const law={joint:[[.6,.05,0],[.03,.30,.02]],actions:[0,1,2]},r=uncertainPriorBounds(c,law,.2,.6,[0,0]),v=lawMetrics(c,law,.35);
 near(v.fn,.03/.35);near(v.fp,.05/.65);
 near(r.bounds.fn,v.fn);near(r.bounds.fp,v.fp);
 for(const p of [.2,.3,.4,.5,.6]){const a=lawMetrics(c,law,p);assert.ok(a.loss<=r.bounds.loss+1e-9&&a.coverage>=r.bounds.coverage-1e-9&&a.violation<=r.bounds.violation+1e-9);}
 assert.equal(compressedLaw(c,law).attainable.length,3);
 const e=uncertainPriorBounds(c,law,.35,.35,[0,0]);near(e.bounds.loss,v.loss);near(e.bounds.violation,v.violation);
 assert.equal(uncertainPriorBounds({...c,robustFNMax:.001},law,.35,.35,[0,0]).status,"violated");
});
test("factorial predeclared family excludes oracle and complete means",()=>{
 const r=factorialResearch(c,2);assert.equal(r.units,16);assert.equal(r.K,120);assert.equal(r.J,15);assert.equal(r.cells.length,24);
 assert.ok(r.cells.every(v=>v.complete&&v.method!==10&&v.bounds.every(b=>b.low<=b.mean+1e-9&&b.mean<=b.high+1e-9)));
});
test("graph and joint share actual rows and sample budget",()=>{
 const r=graphJointUnit({...c,groups:[1,1,1],u:[[.1,.2,.15],[.9,.8,.85]],rho:[0,0,0],m:100},.5,"chain",0);
 assert.equal(r.budget.discovery+r.budget.fit+r.budget.audit,r.budget.joint);assert.equal(r.budget.sharedSamples,true);
 for(const v of Object.values(r.metrics))assert.ok(v.coverage>=0&&v.coverage<=1+1e-9);
});
test("prior evidence and monitoring integration",()=>{
 const p=priorResearch(c,1);assert.equal(p.rows.length,9);assert.equal(p.witnesses.length,1);
 const r=monitorResearch({...c,groups:[1],u:[[.1],[.9]],rho:[0]},1,[2000]);assert.equal(r.summary[0].epochs,6);
});
test("external holdout rejects leakage and never claims operational approval",()=>{
 const m={schema:"robustness-external-audit-1",source:"synthetic negative control",policySha256:"a".repeat(64),actions:[0,1],trainingIds:["train"],sampling:"iid_class_conditional",priorProvenance:"declared test prior",frozenBeforeHoldout:true,records:[{id:"test0",label:0,observation:0},{id:"test1",label:1,observation:1}]};
 const r=externalAudit(c,m);assert.equal(r.operationalApproval,false);assert.equal(r.scientificAcceptance,false);
 assert.throws(()=>externalAudit({...c,prior:undefined},m),/explicit prior/);
 assert.throws(()=>externalAudit(c,{...m,records:[...m.records,{id:"train",label:0,observation:0}]}),/leaked/);
});
