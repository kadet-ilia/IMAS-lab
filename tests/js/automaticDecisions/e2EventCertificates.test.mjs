import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {SOURCE_DEFAULTS} from "../../../gui/src/automaticDecisions/robustSources.js";
import {SAFE_DEFAULTS} from "../../../gui/src/automaticDecisions/safeDecision.js";
import {EVENT_DEFAULTS,validateEvent,eventWeights,rectangularUpper,empiricalUpper,combineBounds,eventCertificateStudy} from "../../../gui/src/automaticDecisions/eventCertificates.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,...SOURCE_DEFAULTS,...SAFE_DEFAULTS,...EVENT_DEFAULTS,groups:[2,2,2],m:5000,reps:1,seed:20261242,safeLevels:3,safeValidationN:5000,safeFN:.2,safeFP:.2,safeCoverage:.25};
const close=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b,t]));
test("Rectangular event relaxation, constants, and Bernstein",()=>{
 const b=[[.2,.4],[.6,.8]];
 close(rectangularUpper([1,0,0,1],[b,b]),.72);
 close(rectangularUpper([.4,.4,.4,.4],[b,b]),.4);
 close(rectangularUpper([0,0,0,0],[b,b]),0);
 close(eventWeights(.35).reduce((a,b)=>a+b,0),1);
 const e=empiricalUpper([80,20],[0,1],.01);
 close(e.mean,.2);close(e.variance,16/99);
 assert.ok(e.upper>=.2&&e.upper<=1);
 assert.throws(()=>validateEvent({...c,eventFNWeight:.95}));
});
test("Nested bounds, common independent validation and technical gate",()=>{
 const r=eventCertificateStudy(c);
 assert.equal(r.scope,true);assert.equal(r.compatible,true);assert.equal(r.calibrationIncluded,true);
 assert.equal(r.candidates.length,10);assert.notEqual(r.calibrationSeed,r.validationSeed);
 close(r.equal.reduce((a,b)=>a+b,0)*r.candidates.length,c.alpha/4);
 close(r.weighted.reduce((a,b)=>a+b,0)*r.candidates.length,c.alpha/4);
 assert.ok(r.feasibleCounts[0]<=r.feasibleCounts[1]&&r.feasibleCounts[1]<=r.feasibleCounts[2]);
 assert.ok(r.feasibleCounts[2]>0);
 for(const v of r.candidates){
  for(const a of v.H)assert.equal(a.reduce((s,n)=>s+n,0),c.safeValidationN);
  for(let j=1;j<3;j++){const a=v.bounds[j-1],b=v.bounds[j];assert.ok(b.fnUpper<=a.fnUpper+1e-12&&b.fpUpper<=a.fpUpper+1e-12&&b.coverageLower>=a.coverageLower-1e-12&&b.lossUpper<=a.lossUpper+1e-12);}
  close(v.actual.technicalViolation,0);close(v.actual.violation,0);
 }
 assert.equal(r.mismatches.length,0);
 const forbidden=eventCertificateStudy({...c,safeAction0:false,safeAction1:false});assert.deepEqual(forbidden.choices,[null,null,null]);assert.equal(forbidden.summary[0].coverage,0);
 const stress=eventCertificateStudy({...c,sourceBadActual:3});assert.equal(stress.scope,false);assert.ok(stress.summary.slice(1).every(v=>v.status!=="certified_candidate_conditional"));
});
test("Dispatcher and export",()=>{
 const raw={...EXTRA_DEFAULTS,...c,experiment:"eventCertificates"},plan=studyPlan("sensitivity",raw);assert.equal(plan.length,1);assert.equal(plan[0].kind,"eventCertificates");
 const r=evaluateUnit("sensitivity",raw,plan[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,4);assert.equal(o.aux.length,10);
});
