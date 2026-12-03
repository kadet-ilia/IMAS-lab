import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,METHODS,compute,metrics} from "../../../gui/src/automaticDecisions/kernel.js";
import {deriveMetrics,summarize} from "../../../gui/src/automaticDecisions/statistics.js";
import {METHOD_CATALOG,resolveGeneralContext} from "../../../gui/src/automaticDecisions/generalResults.js";
const c={...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:2,series:"all",scenario:3};
const records=[0,1].map(rep=>compute(c,{s:3,rep,m:c.m,series:"all"}));
records.push(compute(c,{s:3,rep:0,m:500,series:"sensitivity"}));
const result=summarize(records,c.alpha);
const ctx=(series,other={},r=result,rs=records,config=c)=>resolveGeneralContext(r,rs,{series,scenario:3,method:6,rep:null,point:null,...other},config);
test("registry preserves article IDs and sequential display order",()=>{
 assert.deepEqual(METHOD_CATALOG.filter(m=>m.scope!=="extended").map(m=>m.id),METHODS);
 assert.deepEqual(METHOD_CATALOG.map(m=>m.ordinal),METHOD_CATALOG.map((m,i)=>i+1));
});
test("selected series never uses a fixed fallback; only available methods and scenarios",()=>{
 const a=ctx("matched",{method:7,scenario:8});
 assert.equal(a.scenario,3);assert.equal(a.method,6);assert.ok(!a.methods.includes(7));
 assert.equal(a.kpi.loss,result.tables.matched.find(r=>r.method===6).loss);
 const b=ctx("matched",{method:3});
 assert.equal(b.kpi.loss,result.tables.matched.find(r=>r.method===3).loss);
 assert.equal(ctx("paired").kpi,null);assert.deepEqual(ctx("paired").comparison,[]);
 assert.equal(ctx("nonexistent").kpi,null);
});
test("cost and calibration volume are explicit, no unrelated certificate or sample",()=>{
 const a=ctx("cost",{method:7,point:2,rep:0});
 assert.equal(a.kpi.loss,result.raw.cost.find(r=>r.cost===2&&r.method===7&&r.rep===0).loss);
 assert.equal(a.certificate,null);assert.equal(a.sample.cost,2);assert.equal(a.sample.method,7);
 const b=ctx("sensitivity",{rep:0});
 assert.equal(b.point,500);assert.equal(b.sample.n,500);assert.ok(b.certificate);
});
test("representative sample follows series, method and calibration including randomized admission",()=>{
 assert.equal(ctx("fixed").sample,null);
 for(const series of ["fixed","matched","validation"])for(const method of [3,4,6,8,11]){
  const a=ctx(series,{method,rep:1});
  assert.equal(a.sample.table,series);assert.equal(a.sample.method,method);assert.equal(a.sample.rep,1);
  assert.ok(a.sample.admissionProbability>=0&&a.sample.admissionProbability<=1);
  if(method!==6)assert.equal(a.certificate,null);
 }
});
test("certificate is conditional, stress cannot borrow nominal certificate",()=>{
 const a=ctx("fixed",{rep:0});assert.equal(a.certificate.status,"conditional_on_calibration_event");
 assert.equal(a.certificate.diagnosticStatus,"not_tested");
 const s=compute({...c,scenario:4},{s:4,rep:0,m:c.m,series:"fixed"});
 const b=ctx("fixed",{scenario:4,rep:0},summarize([s]),[s],{...c,scenario:4});
 assert.equal(b.certificate.status,"not_claimed");assert.equal(b.certificate.targetCount,null);
 assert.equal(ctx("fixed",{method:3}).certificate,null);
});
test("metrics use correct denominators and undefined ratios",()=>{
 const row=deriveMetrics(metrics({...c,prior:.25},[[.8,.2],[.4,.6]],[0,1]));
 assert.ok(Math.abs(row.correct_auto-.75)<1e-12);
 assert.ok(Math.abs(row.error_given_auto-.25)<1e-12);
 assert.ok(Math.abs(row.miss_given_threat-.4)<1e-12);
 assert.ok(Math.abs(row.false_given_no_threat-.2)<1e-12);
 const none=deriveMetrics(metrics(c,[[1],[1]],[2]));assert.equal(none.error_given_auto,null);assert.equal(none.escalation,1);
 const a=ctx("fixed");assert.ok(Math.abs(a.kpi.error_given_auto-(a.kpi.miss+a.kpi.false)/a.kpi.coverage)<1e-12||a.kpi.error_given_auto===null);
});
test("effects compare only identical series and repeats",()=>{
 const a=ctx("matched",{method:6,rep:0});
 assert.equal(a.effects.loss_reduction_vs_m3,result.raw.matched.find(r=>r.rep===0&&r.method===3).loss-a.kpi.loss);
 assert.equal(ctx("cost").effects.loss_reduction_vs_m3,null);
 assert.equal(ctx("validation").effects.loss_gap_vs_m10,null);
});

test("certificate diagnostics follow the exact policy and event, including failed inclusion",()=>{
 const a=ctx("fixed",{rep:0});
 assert.equal(a.certificate.posterior_mass,records[0].rows.validity[0].posterior_mass);
 const altered={...records[0],certificateContext:{...records[0].certificateContext,calibration_included:0}};
 const b=ctx("fixed",{rep:0},summarize([altered]),[altered]);
 assert.equal(b.certificate.calibrationIncluded,0);
 assert.equal(b.certificate.verifiedTargetCount,0);
});
test("pooled ratio does not average ratios of unequal denominators",()=>{
 const r=[{...metrics(c,[[1],[1]],[2]),scenario:3,method:6,rep:0},{...metrics(c,[[1],[1]],[0]),scenario:3,method:6,rep:1}];
 const s=summarize([{rows:{fixed:r}}]);
 assert.equal(s.raw.fixed[0].error_given_auto,null);
 assert.ok(Math.abs(s.tables.fixed[0].error_given_auto-c.prior)<1e-12);
});
