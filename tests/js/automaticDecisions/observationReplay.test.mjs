import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,compute,inspectCalibration} from "../../../gui/src/automaticDecisions/kernel.js";
const c={...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:2,series:"all",scenario:3};
const records=[compute(c,{s:3,rep:0,m:c.m,series:"all"}),compute(c,{s:3,rep:0,m:500,series:"sensitivity"})];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);
test("P1 replay matches all available methods, costs, and calibration masses",()=>{
 for(const table of ["fixed","matched","validation","validity","cost","sensitivity"]){
  const record=table==="sensitivity"?records[1]:records[0],point=table==="cost"?2:table==="sensitivity"?500:null;
  for(const row of record.rows[table].filter(r=>table!=="cost"||r.cost===point)){
   const a=inspectCalibration(c,record,{table,method:row.method,point,mode:"likely"});
   close(a.totals[0],1);close(a.totals[1],row.coverage);close(a.totals[2],1-row.coverage);
   const p=record.samples.find(r=>r.table===table&&r.method===row.method&&(table!=="cost"||r.cost===point));
   assert.deepEqual(a.sample.pairs,p.pairs);close(a.sample.lo,p.lo);close(a.sample.admissionProbability,p.admissionProbability);assert.equal(a.sample.action,p.action);
  }
 }
});
test("P1 replay arbitrary index, boundary selection and invalid index",()=>{
 const a=inspectCalibration(c,records[0],{table:"matched",method:3,mode:"index",index:12});
 assert.equal(a.sample.index,12);assert.ok(a.comparison.some(s=>s.method===6));assert.ok(a.cells.every(x=>x.x<=x.y));
 const b=inspectCalibration(c,records[0],{table:"fixed",method:6,mode:"boundary"});assert.ok(b.sample.mass>0);
 assert.throws(()=>inspectCalibration(c,records[0],{table:"fixed",method:6,mode:"index",index:-1}));
 assert.throws(()=>inspectCalibration(c,records[0],{table:"cost",method:3,point:2,mode:"likely"}));
});
test("P1 detects replay evidence mismatch instead of visualizing unrelated results",()=>{
 const r={...records[0],rows:{...records[0].rows,fixed:records[0].rows.fixed.map(v=>v.method===6?{...v,loss:v.loss+1}:v)}};
 assert.throws(()=>inspectCalibration(c,r,{table:"fixed",method:6,mode:"likely"}));
});

test("P1 strict decision regions use the risk and preference thresholds",()=>{
 const a=inspectCalibration(c,records[0],{table:"fixed",method:6,mode:"likely"});
 close(a.strictRegion.observeMax,Math.min(a.threshold,c.c/c.b));close(a.strictRegion.respondMin,Math.max(a.threshold,(c.f-c.c)/(c.f-c.d)));
 assert.equal(inspectCalibration(c,records[0],{table:"fixed",method:7,mode:"likely"}).strictRegion,null);
});
