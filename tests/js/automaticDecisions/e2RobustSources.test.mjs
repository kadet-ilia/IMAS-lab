import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {SOURCE_DEFAULTS,validateSources,huberInverse,inverseLabelPair,rankEnvelope,sourceFit,robustSourceStudy} from "../../../gui/src/automaticDecisions/robustSources.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,...SOURCE_DEFAULTS,groups:[2,2,2],m:3000,reps:1,seed:20261241};
const close=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
test("Huber inverse, label mixing and order statistics",()=>{
 const a=huberInverse(.3,.4,.1);close(a[0],.2/.9);close(a[1],.4/.9);
 const b=inverseLabelPair([[.2,.2],[.8,.8]],.1,.1);
 close(b[0][0],.125);close(b[0][1],.2);close(b[1][0],.8);close(b[1][1],.875);
 assert.deepEqual(rankEnvelope([[.1,.5],[.2,.6],[.9,1]],1),[.2,.6]);
 assert.throws(()=>validateSources({...c,sourceBadBudget:3}));
});
test("Common-source robust intervals, valid posterior and stress",()=>{
 const r=robustSourceStudy(c);assert.equal(r.scope,true);assert.equal(r.compatible,true);assert.deepEqual(r.included,[true,true,true]);
 const [,p,b,i,o]=r.summary;for(const z of [p,b,i]){close(z.posteriorMass,1);close(z.violation,0);close(z.unsafePreference,0);}
 assert.ok(i.coverage+1e-8>=Math.max(p.coverage,b.coverage));assert.ok(i.loss<=Math.min(p.loss,b.loss)+1e-8);assert.ok(o.loss<=i.loss+1e-8);
 assert.equal(r.invalid,1);assert.equal(r.counts[1][0][0].reduce((s,v)=>s+v,0),6000);
 const bad=robustSourceStudy({...c,sourceBadActual:3});assert.equal(bad.scope,false);assert.equal(bad.summary[3].certificateApplicable,"not_claimed");
});
test("Dispatcher and export",()=>{
 const raw={...EXTRA_DEFAULTS,...c,experiment:"robustSources"},plan=studyPlan("sensitivity",raw);
 assert.equal(plan.length,1);assert.equal(plan[0].kind,"robustSources");
 const r=evaluateUnit("sensitivity",raw,plan[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,5);assert.equal(o.aux.length,5);
});
