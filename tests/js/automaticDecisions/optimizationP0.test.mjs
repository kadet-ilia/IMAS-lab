import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {boundedPolicy,constraints,STATIC_METHODS} from "../../../gui/src/automaticDecisions/optimizationP0.js";
const c={...EXTRA_DEFAULTS,experiment:"grid",groupsMin:1,groupsMax:1,agentsMin:2,agentsMax:3,m:500,requiredCoverage:0,riskLimit:1000,optFNMax:1,optFPMax:1,optReps:2,optMethods:STATIC_METHODS};
test("Independent planned repeats and complete finite bound objective; oracle never selected",()=>{
 const p=studyPlan("optimization",c);assert.equal(p.length,4);
 const r=p.map(u=>evaluateUnit("optimization",c,u));assert.notEqual(r[0].seed,r[1].seed);
 const result=summarizeStudy("optimization",c,r);assert.equal(result.rows.length,16);assert.ok(result.optimization.fullSearch);assert.equal(result.optimization.objectiveGap,0);assert.equal(result.optimization.trueRiskGap,null);
 assert.ok(result.rows.filter(v=>v.method===10).every(v=>v.status==="oracle"&&!v.pareto));
 assert.ok(!result.optimization.bestId.endsWith(":10"));assert.equal(summarizeStudy("optimization",c,r.slice(0,-1)).optimization.objectiveGap,null);
 assert.equal(summarizeStudy("optimization",c,[...r,r[0]]).optimization.complete,false);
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
 assert.equal(constraints({...conf,optRequirePointwise:true},b).status,"not_certified");
});
test("Skipped points do not establish completeness and limits cannot be bypassed",()=>{
 const z={...c,groupsMin:8,groupsMax:8,agentsMin:20,agentsMax:20,optReps:1,optMethods:[6],approxLarge:false};
 const p=studyPlan("optimization",z),r=p.map(u=>evaluateUnit("optimization",z,u));
 assert.equal(r[0].status,"not_evaluated");assert.equal(summarizeStudy("optimization",z,r).optimization.fullSearch,false);
 assert.throws(()=>studyPlan("optimization",{...c,optTV:-.1}));assert.throws(()=>studyPlan("optimization",{...c,optMethods:[15]}));
});
