import test from "node:test";
import assert from "node:assert/strict";
import {finiteSensitivity,tornadoRows,thresholdBrackets,pointStatus,criticalCost} from "../../../gui/src/automaticDecisions/sensitivityAnalytics.js";
import {BASE,exactExt} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...EXTRA_DEFAULTS,...BASE,groups:[2,2,2],m:100,reps:2,seed:42,experiment:"grid",factor:"c",from:0,to:2,levels:3};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,JSON.stringify([a,b]));
test("P1 finite sensitivity uses paired replicates and undefined elasticity at zero",()=>{
 const r=(rep,loss)=>({unit:{rep},comparison:[{method:6,loss}]});
 const s=finiteSensitivity([r(0,1),r(1,2)],[r(0,3),r(1,4),r(2,99)],6,"loss","c",1,2,.05,3);
 near(s.effect,2);near(s.slope,2);near(s.elasticity,4/3);assert.equal(s.n,2);assert.equal(s.complete,false);
 assert.equal(finiteSensitivity([r(0,0)],[r(0,1)],6,"loss","c",0,1,.05,1).elasticity,null);
});
test("P1 diagnostic brackets and conditional status never upgrade missing FN/FP bounds",()=>{
 assert.deepEqual(thresholdBrackets([{x:0,loss:0,complete:true},{x:1,loss:2,complete:true}],"loss",1),[{from:0,to:1,kind:"sample_sign_change"}]);
 const r={comparison:[{method:6,coverage:.8,loss:.1,fn:.02,fp:.02,tight:.75,upperRisk:.2,certificateScope:"conditional_pointwise"}]},l={coverage:.7,loss:.3,fn:.1,fp:.1};
 assert.equal(pointStatus([r],6,l,1),"conditional_coverage_loss");assert.equal(pointStatus([r],6,l,2),"incomplete");assert.equal(pointStatus([r],6,{...l,fn:0},1),"observed_violation");near(criticalCost(c),12/7.4);
});
test("P1 same-coverage exact metrics and switching on fixed baseline law",()=>{
 const a=exactExt(c,null,false,true,{baseline:c});for(const v of a.analytical.matched)near(v.coverage,a.coverage);
 near(a.analytical.switching.mass,0);near(a.analytical.switching.matrix.flat().reduce((s,v)=>s+v,0),1);
});
test("P1 grid retains P0 results, tornado has common baseline and five factors",()=>{
 const p=studyPlan("sensitivity",c),r=p.map(u=>evaluateUnit("sensitivity",c,u,p.length)),s=summarizeStudy("sensitivity",c,r);
 assert.equal(s.comparison.length,24);assert.ok(s.analytics.effects.some(v=>v.method===6&&v.metric==="loss"&&v.complete));
 assert.ok(s.analytics.matched.every(v=>v.n===2));assert.equal(s.analytics.switching.length,3);
 const t={...c,experiment:"tornado",reps:1},q=studyPlan("sensitivity",t);assert.equal(q.length,11);
 const raw=q.map(u=>({unit:u,comparison:[{method:6,loss:2+(u.axis==="c"?u.x:0)}],modelConfig:t}));
 const z=summarizeStudy("sensitivity",t,raw);assert.equal(tornadoRows(z.analytics.effects,6,"loss").length,5);
});

test("P1 switch baseline is independent of point order; all matched losses obey action decomposition",()=>{
 const z={...c,experiment:"two",factor:"rhoScale",factor2:"drop",from:0,to:1,levels:2,from2:0,to2:.5,levels2:2,reps:1},p=studyPlan("sensitivity",z),r=p.map(u=>evaluateUnit("sensitivity",z,u,p.length));
 for(const v of r){const a=v.analytical;near(a.switching.matrix.flat().reduce((s,x)=>s+x,0),1);near(a.switching.mass,a.switching.matrix.flat().reduce((s,x,i)=>s+(i%4===0?0:x),0));for(const m of a.matched){near(m.coverage,a.target);near(m.loss,z.b*m.miss+z.f*m.false+z.d*m.true_positive+z.c*(1-m.coverage));}}
 const s=summarizeStudy("sensitivity",z,r),q=summarizeStudy("sensitivity",z,r.slice().reverse());assert.deepEqual(s.analytics.switching,q.analytics.switching);
});
