import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {boundedPolicy,constraints,STATIC_METHODS,structureBounds} from "../../../gui/src/automaticDecisions/optimizationP0.js";
const c={...EXTRA_DEFAULTS,experiment:"grid",groupsMin:1,groupsMax:1,agentsMin:2,agentsMax:3,m:500,requiredCoverage:0,riskLimit:1000,optFNMax:1,optFPMax:1,optReps:2,optMethods:STATIC_METHODS};
test("Independent planned repeats and complete finite bound objective; oracle never selected",()=>{
 const p=studyPlan("optimization",c);assert.equal(p.length,4);
 const r=p.map(u=>evaluateUnit("optimization",c,u));assert.notEqual(r[0].seed,r[1].seed);
 const result=summarizeStudy("optimization",c,r);assert.equal(result.rows.length,16);assert.ok(result.optimization.fullSearch);assert.equal(result.optimization.objectiveGap,0);assert.equal(result.optimization.trueRiskGap,null);
 assert.ok(result.rows.filter(v=>v.method===10).every(v=>v.status==="oracle"&&!v.pareto));
 assert.ok(!result.optimization.bestId.endsWith(":10"));assert.equal(summarizeStudy("optimization",c,r.slice(0,-1)).optimization.objectiveGap,null);
 assert.equal(summarizeStudy("optimization",c,[...r,r[0]]).optimization.complete,false);
 assert.equal(summarizeStudy("optimization",c,[...r,{...r[0],unit:{...r[0].unit,rep:99}}]).optimization.bestId,null);
});
test("Conditional errors use class denominators; TV monotone; hard gates fail closed",()=>{
 const conf={...c,prior:.2,requiredCoverage:.5,riskLimit:1,optFNMax:.3,optFPMax:.2};
 const r={method:6,cost:5,miss:.02,false:.04},nom={coverage:.9,loss:.2,miss:.02,false:.04};
 const a=boundedPolicy(conf,r,nom,[.01,.02]),b=boundedPolicy({...conf,optTV:.2},r,nom,[.01,.02]);
 assert.ok(Math.abs(a.fn-.1)<1e-12&&Math.abs(a.fp-.05)<1e-12);
 assert.ok(b.fnUpper>=a.fnUpper&&b.fpUpper>=a.fpUpper&&b.tight<=a.tight&&b.upperRisk>=a.upperRisk);
 assert.equal(constraints({...conf,optFNMax:0},a).status,"not_certified");
 assert.equal(constraints({...conf,optRequireTechnical:true},a).status,"not_certified");
 assert.equal(constraints({...conf,optRequireStability:true},a).status,"not_certified");
 assert.equal(constraints({...conf,optRequireDeadline:true},a).status,"not_certified");
 assert.equal(constraints({...conf,optRequirePointwise:true},b).status,"not_certified");
});
test("Skipped points do not establish completeness and limits cannot be bypassed",()=>{
 const z={...c,groupsMin:8,groupsMax:8,agentsMin:20,agentsMax:20,optReps:1,optMethods:[6],approxLarge:false};
 const p=studyPlan("optimization",z),r=p.map(u=>evaluateUnit("optimization",z,u));
 assert.equal(r[0].status,"not_evaluated");assert.equal(summarizeStudy("optimization",z,r).optimization.fullSearch,false);
 assert.throws(()=>studyPlan("optimization",{...c,optTV:-.1}));assert.throws(()=>studyPlan("optimization",{...c,optMethods:[15]}));
});
test("Structure validation uses actual class counts and fails closed on empty class",()=>{
 const z={...c,prior:.1,requiredCoverage:.2,riskLimit:1000};
 const row={cost:10,N:100,N0:90,N1:10,coverage:.8,loss:.2,fn:.1,fp:.03};
 const a=structureBounds(z,row,15,.025),b=structureBounds({...z,optTV:.1},row,15,.025);
 assert.ok(a.fnUpper>a.fpUpper&&a.fnUpper>=a.fn&&b.fnUpper>=a.fnUpper&&b.upperRisk>=a.upperRisk);
 assert.equal(structureBounds(z,{...row,N1:0,N0:100,fn:null},15,.025).status,"not_certified");
});
test("Stress diagnostics preserve calibration and alpha budget",()=>{
 const z={...c,optMethods:[6],optReps:1,stress:"drift",eta:.6},u=studyPlan("optimization",z)[0],r=evaluateUnit("optimization",z,u),q=evaluateUnit("optimization",{...z,stress:"none",eta:0},u);
 assert.deepEqual(r.counts,q.counts);assert.equal(r.upperRisk,q.upperRisk);assert.ok(Number.isFinite(r.policies[0].stressLoss));
});
test("Large-space all-method MC and independent test budgets",()=>{
 const z={...c,optReps:1,groupsMin:4,groupsMax:4,agentsMin:20,agentsMax:20,mcN:1000,optConfirmN:100,approxLarge:true};
 const p=studyPlan("optimization",z),r=evaluateUnit("optimization",z,p[0]);
 assert.equal(r.policies.length,8);assert.ok(r.policies.filter(v=>v.method!==10).every(v=>v.algorithm==="mc_certificate"&&v.testN===100));
 assert.equal(r.policies.find(v=>v.method===10).status,"oracle");
 assert.ok(Math.abs(r.alphaCal+r.alphaMC+r.alphaTest-z.alpha)<1e-12);assert.notEqual(r.nomSeed,r.testSeed);
 assert.ok(summarizeStudy("optimization",z,[r]).optimization.fullSearch);
 const q=evaluateUnit("optimization",{...z,optConfirmN:200},p[0]);assert.deepEqual(r.counts,q.counts);
 assert.deepEqual(r.policies.map(v=>v.upperRisk),q.policies.map(v=>v.upperRisk));
});

test("missing policy is not a complete plan and no final choice is emitted",()=>{
 const z={...c,optMethods:[3,6],optReps:1},p=studyPlan("optimization",z),records=p.map(u=>evaluateUnit("optimization",z,u));
 records[0]={...records[0],policies:records[0].policies.filter(v=>v.method!==3)};
 const o=summarizeStudy("optimization",z,records).optimization;
 assert.equal(o.complete,false);assert.equal(o.missingPolicies,1);assert.equal(o.bestId,null);assert.equal(o.objectiveGap,null);assert.equal(o.status,"incomplete");
});
test("inconsistent validation class counts and absent conditional evidence are rejected",()=>{
 const v={N:100,N0:90,N1:10,coverage:.8,loss:.2,fn:.1,fp:.03,cost:10};
 assert.throws(()=>structureBounds(c,{...v,N0:91},1,.025));
 assert.throws(()=>structureBounds(c,{...v,fn:null},1,.025));
});
