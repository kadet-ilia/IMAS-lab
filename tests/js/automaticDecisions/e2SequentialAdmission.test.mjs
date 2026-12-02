import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {boundedRegretAction,capMonitor,sequentialAdmissionStudy,ADMISSION_DEFAULTS,fitAdmission,validateAdmissionFit} from "../../../gui/src/automaticDecisions/sequentialAdmission.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,...ADMISSION_DEFAULTS,groups:[2,2],u:[[.04,.04],[.96,.96]],rho:[.04,.04],prior:.5,drop:.04,b:6,f:2,d:.1,c:1.25,seed:20261247,steps:20000,delay:20,updateEvery:100,changeAt:.15,admissionSecond:true,admissionStress:"mnar",admissionTrain:1000,admissionValidation:1600,admissionAttempts:4,admissionAudit:1,admissionRegret:.05,safeFN:.05,safeFP:.1,safeCoverage:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05};
test("Weak preference resolves exact tie without relaxing risk",()=>{
 const a={b:6,f:2,d:0,c:2,safeRiskCap:2};
 assert.equal(boundedRegretAction(a,.25,.25,0),0);
 assert.equal(boundedRegretAction(a,.24,.26,0),2);
 assert.equal(boundedRegretAction(a,.24,.26,.081),1);
 assert.equal(boundedRegretAction({...a,safeRiskCap:1.4},.25,.25,1),2);
});
test("Finite horizon e-process, degenerate nulls and persistent signal",()=>{
 const a=capMonitor(.05,100,.01);let v;
 for(let i=0;i<100;i++){v=a.push(0);assert.equal(v.hit,false);}
 assert.throws(()=>a.push(0));
 const b=capMonitor(.05,100,.01);for(let i=0;i<100;i++)v=b.push(1);assert.equal(v.hit,true);
 assert.equal(capMonitor(0,10,.05).push(1).hit,true);
 assert.equal(capMonitor(1,10,.05).push(1).hit,false);
});
test("Two changes, two revocations, independent chronological blocks",()=>{
 const r=sequentialAdmissionStudy(c,{kind:"admission",rep:0,shift:1});
 assert.deepEqual(r.alarms.map(v=>v.t),[3062,11571]);
 assert.deepEqual(r.attempts.map(v=>v.at),[0,8328,16892]);
 assert.equal(r.summary[2].admissions,3);
 assert.equal(r.summary[2].finalPhase,"active");
 for(const v of r.events)if(v.phase!=="active")assert.equal(v.actions[2],2);
 for(const a of r.attempts.filter(v=>!v.initial)){
  assert.equal(a.trainTimes[0].length,c.admissionTrain);assert.equal(a.trainTimes[1].length,c.admissionTrain);
  assert.equal(a.valTimes[0].length,c.admissionValidation);assert.equal(a.valTimes[1].length,c.admissionValidation);
  const t=a.trainTimes.flat(),v=a.valTimes.flat();assert.ok(Math.max(...t)+c.delay<=Math.min(...v));assert.ok(Math.max(...v)+c.delay<=a.at);
  for(const z of [...t,...v])assert.ok(r.events[z].audited);
 }
});
test("Technical prohibition remains fail-closed, dispatcher and budget",()=>{
 const raw={...EXTRA_DEFAULTS,...c,steps:200,admissionTrain:100,admissionValidation:100,admissionAttempts:1,adaptiveReps:1,experiment:"admission",shift:0,safeAction0:false,safeAction1:false};
 const plan=studyPlan("dynamics",raw);assert.equal(plan.length,1);
 const r=evaluateUnit("dynamics",raw,plan[0],1),o=summarizeStudy("dynamics",raw,[r]);
 assert.equal(o.rows.length,3);assert.equal(r.attempts.length,1);assert.equal(r.attempts[0].selected,null);
 assert.equal(r.summary[2].finalPhase,"exhausted");assert.ok(r.events.every(v=>v.actions.every(a=>a===2)));
 assert.equal(r.epochAlpha,raw.alpha);assert.equal(r.guardAlpha,raw.alarmAlpha);
});

test("Strict recovery: training-only subsets, simultaneous validation, explicit infeasibility",()=>{
 const z={...c,admissionFullFamily:"strict_grid",safeFN:.05,safeFP:.05,safeCoverage:.85,admissionTrain:1000,admissionValidation:1600};
 const train=[Array(z.admissionTrain).fill(7),Array(z.admissionTrain).fill(35)],val=[Array(z.admissionValidation).fill(7),Array(z.admissionValidation).fill(35)];
 const a=fitAdmission(z,train,.005),full=a.candidates.find(v=>v.name==="strict");
 assert.ok(full);assert.equal(new Set(a.candidates.map(v=>v.actions.join(","))).size,a.candidates.length);
 for(const q of a.candidates){assert.equal(q.tol,null);assert.ok(q.actions.every((v,i)=>v===2||v===full.actions[i]));}
 const r=validateAdmissionFit(z,a,val,.005);
 assert.equal(r.level,.005/(10*a.candidates.length));assert.ok(r.selected);assert.equal(r.diagnosis.status,"certified");
 const onlyOne=r.candidates.find(v=>!v.actions.includes(0));
 if(onlyOne)assert.equal(onlyOne.fnUpper,0);
 const forbidden=fitAdmission({...z,safeAction0:false,safeAction1:false},train,.005);
 const bad=validateAdmissionFit(z,forbidden,val,.005);
 assert.equal(bad.selected,null);assert.equal(bad.diagnosis.status,"eligible_region_too_small");
 const tiny={...z,admissionValidation:100,safeFN:.0001,safeFP:.0001};
 const lowN=validateAdmissionFit(tiny,a,[Array(100).fill(7),Array(100).fill(35)],.005);
 assert.equal(lowN.selected,null);assert.ok(lowN.candidates.every(v=>v.populationExcluded||v.sampleLimited));
});
