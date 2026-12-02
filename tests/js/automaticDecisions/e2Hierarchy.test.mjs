import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {HIER_DEFAULTS,fitHierarchy,hierarchyLikelihood,validateHierarchy,hierarchicalStudy} from "../../../gui/src/automaticDecisions/hierarchicalDependence.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,...HIER_DEFAULTS,groups:[2,2,2],m:5000,reps:1,seed:20261239};
const close=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
test("Known factor weights and likelihood, constant kernel, zero audit regime",()=>{
 const L={weights:[.25,.75],weightRadius:0,laws:[[[.8,.2],[.6,.4]],[[.1,.9],[.3,.7]]],radii:[[0,0],[0,0]]};
 const [l,h]=hierarchyLikelihood([[0,1],[0,1]],L,0);
 close(l,.25*.2*.4+.75*.9*.7);close(h,l);
 assert.deepEqual(hierarchyLikelihood([[1,1],[.5,.5]],L,.9,.9),[.5,.5]);
 const w=hierarchyLikelihood([[0,1],[0,1]],L,.1,.2);assert.ok(w[0]<=l&&w[1]>=h);
 const fit=fitHierarchy([2,2],[[[100,0,0,0],[0,0,0,0]],[[0,0,0,0],[0,0,0,100]]],.025);
 assert.deepEqual(fit[0].radii[1],[1,1]);assert.deepEqual(fit[1].radii[0],[1,1]);
 assert.throws(()=>validateHierarchy({...c,groups:[9,7,5]}));
});
test("Equal audit and simultaneous envelope, shift validity",()=>{
 const r=hierarchicalStudy(c);
 assert.equal(r.scope,true);assert.equal(r.fitIncluded,true);assert.equal(r.jointIncluded,true);
 assert.equal(r.summary.length,6);assert.equal(r.trace.length,4);assert.ok(r.probes.length>=1);
 for(const q of r.counts)assert.equal(q.flat().reduce((s,v)=>s+v,0),c.m);
 const [,,j,h,i,o]=r.summary;
 for(const v of [j,h,i]){close(v.posteriorMass,1);close(v.violation,0);close(v.unsafePreference,0);}
 assert.ok(i.width<=Math.min(j.width,h.width)+1e-8);assert.ok(i.coverage+1e-8>=Math.max(j.coverage,h.coverage));
 assert.ok(o.loss<=Math.min(j.loss,h.loss,i.loss)+1e-8);
 assert.ok(r.actualTransfer<=r.shiftTransfer+1e-8);
 const bad=hierarchicalStudy({...c,hierResidual:.3,hierResidualBound:0,hierShift:.2,hierShiftBound:0});
 assert.equal(bad.scope,false);assert.ok(bad.summary.slice(2,5).every(v=>v.certificateApplicable==="not_claimed"));
});
test("Dispatcher and output",()=>{
 const raw={...EXTRA_DEFAULTS,...c,experiment:"hierarchy"};
 const plan=studyPlan("sensitivity",raw);assert.equal(plan.length,1);assert.equal(plan[0].kind,"hierarchy");
 const v=evaluateUnit("sensitivity",raw,plan[0],1),o=summarizeStudy("sensitivity",raw,[v]);
 assert.equal(o.rows.length,6);assert.equal(o.aux.length,4);
});
