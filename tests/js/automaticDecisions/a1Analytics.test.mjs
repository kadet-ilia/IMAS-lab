import test from "node:test";
import assert from "node:assert/strict";
import {decisionLedger,lossComponents,policyMatrix,signedMargin,policyRequirements,candidateDiagnostics,pairEffects,scenarioEffects,mcQuality} from "../../../gui/src/automaticDecisions/a1Analytics.js";
const c={b:6,f:2,d:.2,c:1,safeFN:.01,safeFP:.05,safeCoverage:.85,prior:.3,experiment:"safeDecision"};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+" != "+b);
test("A1 shared exact ledger balances mass, automation and loss; weighted matrix is not normalized",()=>{
 const m=[[.6,.04,.06],[.02,.24,.04]],l=decisionLedger(m,c,{kind:"exact",expectedLoss:.348,coverage:.9});
 close(l.total,1);close(l.automatic,.9);close(l.loss,.348);close(l.lossResidual,0);
 assert.equal(decisionLedger(m,c,{kind:"exact",expectedLoss:2}),null);
 assert.equal(decisionLedger([[.9,0,0],[0,.3,0]],c,{kind:"exact"}),null);
 close(decisionLedger([[.9,0,0],[0,.3,0]],c).total,1.2);
 assert.equal(lossComponents(c,[[null,0,0],[0,0,0]]),null);
});
test("A1 policy matrices use native histograms or identifiable class masses only",()=>{
 const row={policy:"M6",rep:0,N:100,fn:.1,fp:.2,escalation0:.1,escalation1:.2},record={summary:[row],hist:[[[56,7,7],[3,21,6]]]};
 const a=policyMatrix({...c,experiment:"alternatives"},row,record);assert.equal(a.kind,"empirical");close(a.matrix[0][0],.56);assert.equal(a.counts[1][2],6);
 const b=policyMatrix(c,row,record);assert.equal(b.kind,"exact");close(b.matrix[1][0],.03);close(b.matrix[0][1],.14);
 assert.equal(policyMatrix({...c,experiment:"jointSafe"},row,record),null);
 assert.equal(policyMatrix(c,{...row,escalation0:null},record),null);
});
test("A1 signed margins and gate counts preserve missingness and M13 error-only semantics",()=>{
 close(signedMargin(.02,.01,"upper"),-.01);close(signedMargin(.9,.85,"lower"),.05);assert.equal(signedMargin(.9,.85,"lower",false),null);
 assert.equal(policyRequirements(c,{errorOnly:true}).length,2);
 const record={candidates:[{id:0,fnUpper:.02,fpUpper:.03,coverageLower:.9,feasible:false,errorFeasible:false},{id:1,fnUpper:.005,fpUpper:.03,coverageLower:.8,feasible:false,errorFeasible:true}]};
 const a=candidateDiagnostics(c,{policy:"M13 — условные ошибки",candidate:1},record);assert.equal(a.nativePass,1);assert.equal(a.requirements.length,2);
 const b=candidateDiagnostics(c,{policy:"M14 — совместные ограничения"},record);assert.equal(b.nativePass,0);assert.equal(b.totals[2].fail,1);
 const bad=candidateDiagnostics(c,{policy:"M14"}, {candidates:[{id:0,fnUpper:null,fpUpper:.03,coverageLower:.9,feasible:false}]});assert.equal(bad.totals[0].unknown,1);
});
test("A1 event and joint diagnostics use the selected family and epoch",()=>{
 const b={fnUpper:.005,fpUpper:.03,coverageLower:.9,lossUpper:.4};
 const event=candidateDiagnostics({...c,experiment:"eventCertificates"},{policy:"M14-E: событийные границы",candidate:2},{compatible:true,candidates:[{id:2,bounds:[{...b,fnUpper:.2},b,b],feasible:[false,true,true]}]});assert.equal(event.nativePass,1);assert.equal(event.totals[0].fail,0);
 const jc={...c,experiment:"jointSafe",jcEndFN:.1,jcEndFP:.1,jcFail:.1,jcRisk:1};
 const row={policy:"Совместный",epoch:1,selected:2},fit={compatible:false,candidates:[{id:2,compatible:true,feasible:false,bounds:{...b,endFNUpper:.01,endFPUpper:.01,failureUpper:.01,totalUpper:.5}}]};
 const j=candidateDiagnostics(jc,row,{epochs:[{epoch:0,fit:{candidates:[]}},{epoch:1,fit}]});assert.equal(j.incompatible,1);assert.equal(j.requirements.length,7);
});
test("A1 CRC/PAC gate is a distinct calibration criterion, not automatic FN/FP",()=>{
 const d=candidateDiagnostics({...c,experiment:"alternatives",autoRiskTarget:.1},{guarantee:"pac_mean_risk",threshold:.5},{trace:[{threshold:.5,pacBound:.09,crcBound:.2}]});
 assert.equal(d.requirements.length,1);assert.equal(d.rows[0].selected,true);assert.equal(d.rows[0].cells[0].status,"pass");assert.equal(d.nativePass,null);
});
const raw=[{scenario:1,method:6,rep:0,coverage:.9,loss:.2},{scenario:1,method:3,rep:0,coverage:.9,loss:.3},{scenario:1,method:6,rep:1,coverage:.9,loss:.4},{scenario:1,method:3,rep:1,coverage:.9,loss:.2}];
test("A1 equal automation effects preserve both signs and reject unmatched repetitions",()=>{
 const e=pairEffects(raw,1,3,{requireEqual:true});assert.equal(e.better,1);assert.equal(e.worse,1);close(e.lossDelta,-.05);
 assert.equal(pairEffects([...raw,raw[0]],1,3),null);
 assert.equal(pairEffects(raw.map((r,i)=>i===1?{...r,coverage:.5}:r),1,3,{requireEqual:true}),null);
 assert.deepEqual(scenarioEffects(raw,[],3,{complete:false}),[]);
 const s=scenarioEffects(raw,[{scenario:1,baseline:3,reps:2,difference:-.05,lower:-.2,upper:.1}],3,{complete:true,series:"matched"});assert.equal(s[0].status,"unresolved");
 assert.equal(scenarioEffects(raw,[],3,{complete:true,series:"fixed"})[0].status,"descriptive");
});
test("A1 MC descriptive error and interval agreement have explicit independent denominators",()=>{
 const a=[{decisionMethod:6,algorithm:"MC",rep:0,loss:2,exactLoss:1,lossLow:1,lossHigh:3},{decisionMethod:6,algorithm:"MC",rep:1,loss:1,exactLoss:2,lossLow:0,lossHigh:1.5},{decisionMethod:6,algorithm:"MC",rep:2,loss:3,exactLoss:null,lossLow:4,lossHigh:1}];
 const q=mcQuality(a,"loss")[0];assert.equal(q.n,3);assert.equal(q.nExact,2);assert.equal(q.nInterval,2);assert.equal(q.nChecked,2);assert.equal(q.covered,1);close(q.rmse,1);close(q.meanError,0);
 const b=mcQuality([...a,a[0]],"loss")[0];assert.equal(b.valid,false);assert.equal(b.rmse,null);
});

import {DEFAULTS,compute,inspectCalibration} from "../../../gui/src/automaticDecisions/kernel.js";
test("A1 replay partitions actual escalation by request cause and by class without altering native results",()=>{
 const c={...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:1,series:"all",scenario:3};
 const record=compute(c,{s:3,rep:0,m:c.m,series:"all"}),snapshot=JSON.stringify(record);
 for(const [table,method] of [["fixed",6],["fixed",7],["fixed",9],["matched",3]]){
  const r=inspectCalibration(c,record,{table,method,mode:"likely"});
  const values=Object.values(r.rejectionReasonMass);
  close(values.reduce((s,v)=>s+v.mass,0),r.totals[2]);
  for(const v of values)close(v.benign+v.threat,v.mass);
  for(const cell of r.cells)close(Object.values(cell.rejectionReasons).reduce((s,v)=>s+v.mass,0),cell.escalate);
 }
 assert.equal(JSON.stringify(record),snapshot);
});
