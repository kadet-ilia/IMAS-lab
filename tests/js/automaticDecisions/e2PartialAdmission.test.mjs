import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {ADMISSION_DEFAULTS,fitPartialAdmission,sequentialAdmissionStudy,partialLookSizes,partialLifetime} from "../../../gui/src/automaticDecisions/sequentialAdmission.js";
const c={...BASE,...ADMISSION_DEFAULTS,groups:[2,2],u:[[.04,.04],[.96,.96]],rho:[.04,.04],prior:.5,drop:.04,b:6,f:2,d:.1,c:1.25,seed:20261247,steps:20000,delay:20,updateEvery:100,changeAt:.15,admissionSecond:true,admissionStress:"mnar",admissionTrain:1000,admissionValidation:1600,admissionAttempts:4,admissionAudit:1,admissionRegret:.05,safeFN:.05,safeFP:.1,safeCoverage:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05,admissionResponse:"staged",admissionPartialN:400,admissionPartialCoverage:.1,admissionPartialTTL:4000};
test("Partial gate retains only individually confirmed old a1, technical exclusion",()=>{
 const old=Array(36).fill(2);old[35]=1;
 const block=[Array(400).fill(0),Array(400).fill(35)];
 for(const method of ["cells","events"]){
  const g=fitPartialAdmission({...c,admissionPartialMethod:method},old,block,.005);
  assert.equal(g.feasible,true);assert.equal(g.actions[35],1);assert.equal(g.fnUpper,0);
  assert.ok(g.fpUpper<=c.safeFP&&g.coverageLower>=c.admissionPartialCoverage);
  assert.equal(g.actions.filter(a=>a===1).length,1);
  assert.equal(fitPartialAdmission({...c,safeAction1:false,admissionPartialMethod:method},old,block,.005).feasible,false);
  assert.equal(fitPartialAdmission({...c,admissionPartialMethod:method},old,[block[1],block[0]],.005).feasible,false);
 }
});
test("Chronological staged recovery and hard expiry on the paired cross scenario",()=>{
 const r=sequentialAdmissionStudy({...c,steps:10000,changeAt:.25,admissionSecond:false,admissionStress:"cross",admissionAttempts:3,admissionPartialTTL:500},{kind:"admission",rep:0,shift:1});
 assert.ok(r.partialGates.some(g=>g.feasible));
 assert.ok(r.partialEnds.some(g=>g.reason==="expiry"));
 for(const v of r.events){
  if(v.partialActive){const g=r.partialGates.find(z=>z.epoch===v.epoch&&z.feasible);assert.ok(g.feasible&&v.t>=g.at&&v.t<g.at+500);assert.equal(v.actions[2],g.actions[v.i]);assert.notEqual(v.actions[2],0);assert.equal(v.certificateStatus,"partial");}
  else if(v.phase!=="active")assert.equal(v.actions[2],2);
 }
 for(const g of r.partialGates){assert.equal(g.alpha,r.epochAlpha/3);const t=g.trainTimes.flat();assert.ok(t.every(i=>r.events[i].audited&&r.events[i].reveal<=g.at));}
 assert.equal(r.summary[2].partialCertified,r.events.filter(v=>v.partialActive).length/r.events.length);
});

test("Predeclared schedules retain endpoints and ordered unique sizes",()=>{
 const a={...c,admissionPartialLooks:4,admissionPartialN:400,admissionTrain:1000};
 assert.deepEqual(partialLookSizes({...a,admissionPartialSchedule:"linear"}),[400,600,800,1000]);
 assert.deepEqual(partialLookSizes({...a,admissionPartialSchedule:"early"}),[400,467,667,1000]);
 assert.deepEqual(partialLookSizes({...a,admissionPartialSchedule:"late"}),[400,734,934,1000]);
 assert.deepEqual(partialLookSizes({...a,admissionPartialN:1000}),[1000]);
});
test("External class-law drift reduces certified lifetime without relaxing caps",()=>{
 const cfg={...c,admissionPartialTTL:100,admissionPartialDrift0:0,admissionPartialDriftRate:.01,safeFP:.05,admissionPartialCoverage:.1};
 const option={ids:[1],fpUpper:.025,coverageLower:.45,feasible:true};
 const boxes=new Map([[1,[[0,.025],[.8,1]]]]);
 const z=partialLifetime(cfg,option,boxes);
 assert.equal(z.ttl,3);
 assert.ok(z.forecastFPUpper<=cfg.safeFP&&z.forecastCoverageLower>=cfg.admissionPartialCoverage);
 assert.ok(z.forecastRiskUpper<=Math.min(cfg.c,cfg.safeRiskCap)&&z.forecastRegretUpper<=cfg.admissionRegret);
 assert.ok(Math.abs(z.certifiedVolume-(.45+.44+.43))<1e-10);
 assert.equal(partialLifetime({...cfg,admissionPartialDrift0:.1},option,boxes).ttl,0);
 assert.equal(partialLifetime({...cfg,admissionPartialDriftRate:0},option,boxes).ttl,100);
});
