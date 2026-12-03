import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,compute,units,validate} from "../../../gui/src/automaticDecisions/kernel.js";
import {resolveGeneralContext} from "../../../gui/src/automaticDecisions/generalResults.js";
import {auditRecord,scopeEvidence,runEvidence,presentationResults,scientificConclusions} from "../../../gui/src/automaticDecisions/generalAcceptance.js";
const c=validate({...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:2,series:"matched",scenario:3});
const plan=units(c),records=plan.map(u=>compute(c,u));
function conclusions(rs,phase,selection={}){
 const evidence=runEvidence(c,rs,phase),result=presentationResults(rs,c.alpha,evidence);
 const active=resolveGeneralContext(result,rs,{series:"matched",scenario:3,method:6,rep:null,point:null,...selection},c);
 return {evidence,result,findings:scientificConclusions({result,active,config:c,evidence}).findings};
}
test("P2 validates plan prefix and keeps partial inference disabled",()=>{
 const a=conclusions(records.slice(0,1),"running");assert.equal(a.evidence.completed,1);assert.equal(a.evidence.complete,false);assert.equal(a.result.tables.paired,undefined);assert.ok(a.findings.some(f=>f.status==="preliminary"));assert.ok(!a.findings.some(f=>f.status==="statistical"||f.status==="conditional"));
 const b=conclusions(records.slice(0,1),"stopped");assert.equal(b.evidence.status,"stopped");assert.equal(b.result.tables.paired,undefined);
 const d=conclusions(records,"running");assert.equal(d.evidence.complete,false);assert.equal(d.result.tables.paired,undefined);
 const full=conclusions(records,"complete");assert.equal(full.evidence.complete,true);assert.ok(full.result.tables.paired.length);assert.equal(full.evidence.scientificAcceptance,false);
});
test("P2 rejects reorder, duplicate, missing tables and broken mass balance",()=>{
 for(const bad of [[{...records[0],rows:{matched:[null,...records[0].rows.matched.slice(1)]}}],[records[1]],[records[0],records[0]],[{...records[0],rows:{}}],[{...records[0],rows:{matched:records[0].rows.matched.map((r,i)=>i===0?{...r,loss:r.loss+1}:r)}}]]){
  const e=runEvidence(c,bad,"running");assert.equal(e.integrity,false);assert.equal(presentationResults(bad,c.alpha,e),null);
 }
 assert.equal(runEvidence(c,records.slice(0,1),"complete").status,"invalid");
});
test("P2 validates every series of the real custom kernel",()=>{
 for(const series of ["fixed","validity","matched","validation","cost","sensitivity","control","all"]){
  const config={...c,series,reps:1},p=units(config);for(const unit of p){const rec=compute(config,unit);assert.equal(auditRecord(config,rec,unit).valid,true,series);}
 }
});
test("P2 never claims infeasibility or field validation from a missing certificate",()=>{
 const a=conclusions(records,"complete",{method:3});assert.ok(a.findings.some(f=>f.id==="certificate"&&f.status==="unknown"));assert.ok(a.findings.some(f=>f.id==="field"&&f.status==="unknown"));
 const b=conclusions(records,"complete",{rep:0});assert.ok(!b.findings.some(f=>f.id.startsWith("contrast-")));
});
test("P2 reports both directions of paired contrasts and unresolved intervals",()=>{
 const active={series:"matched",scenario:3,method:6,rep:null,kpi:{coverage:.9,loss:.2},certificate:null};
 const evidence={complete:true,integrity:true,errors:[]};
 const result={tables:{paired:[{scenario:3,baseline:3,difference:.2,lower:.1,upper:.3,reps:30,family:4},{scenario:3,baseline:4,difference:-.2,lower:-.3,upper:-.1,reps:30,family:4},{scenario:3,baseline:8,difference:0,lower:-.1,upper:.1,reps:30,family:4}]}};
 const f=scientificConclusions({result,active,config:c,evidence}).findings;
 assert.ok(f.find(x=>x.id==="contrast-3").statement.includes("меньшие"));assert.ok(f.find(x=>x.id==="contrast-4").statement.includes("уступает"));assert.equal(f.find(x=>x.id==="contrast-8").status,"unknown");
});

test("P2 scope denominator comes from the original plan, not completed records",()=>{
 const active={series:"matched",scenario:3,method:6,rep:null,pointKey:null};
 assert.deepEqual(scopeEvidence(c,records.slice(0,1),active),{completed:1,total:2});
 assert.deepEqual(scopeEvidence(c,records.slice(0,1),{...active,rep:1}),{completed:0,total:1});
 const all={...c,series:"all"};
 const p=units(all),prefix=p.slice(0,1).map(u=>compute(all,u));
 assert.deepEqual(scopeEvidence(all,prefix,{series:"fixed",scenario:3,method:6,rep:null}),{completed:0,total:2});
 assert.deepEqual(scopeEvidence(all,prefix,{series:"sensitivity",scenario:3,method:6,rep:null,pointKey:"n",point:500}),{completed:1,total:2});
});
test("P2 paired view uses the full family and failed records never confirm the plan",()=>{
 const full=conclusions(records,"complete",{series:"paired"});
 assert.ok(full.findings.some(f=>f.id.startsWith("contrast-")));
 assert.equal(conclusions(records,"failed").evidence.complete,false);
 assert.equal(conclusions(records,"failed").result.tables.paired,undefined);
 const bad={...records[0],unit:{...records[0].unit,rep:"0"}};
 assert.equal(runEvidence(c,[bad],"running").integrity,false);
});
test("P2 detects a well-normalized but unequal matched policy",()=>{
 const record=records[0],old=record.rows.matched.find(r=>r.method===3);
 const altered={...old,coverage:0,miss:0,false:0,true_positive:0,true_negative:0,loss:c.c};
 const m6=record.rows.matched.find(r=>r.method===6);
 if(m6.coverage>1e-8){
  const bad={...record,rows:{...record.rows,matched:record.rows.matched.map(r=>r.method===3?altered:r)}};
  assert.ok(auditRecord(c,bad,plan[0]).errors.some(e=>e.includes("равная автоматизация")));
 }else{
  const alternative={...old,coverage:1,miss:c.prior,false:0,true_positive:0,true_negative:1-c.prior,loss:c.b*c.prior};
  const bad={...record,rows:{...record.rows,matched:record.rows.matched.map(r=>r.method===3?alternative:r)}};
  assert.ok(auditRecord(c,bad,plan[0]).errors.some(e=>e.includes("равная автоматизация")));
 }
});
