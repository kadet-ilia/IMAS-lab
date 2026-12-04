import test from "node:test";
import assert from "node:assert/strict";
import {normalizeDynamicRow,traceKind,intervalLossTrace,recoveryTime,buildDynamics} from "../../../gui/src/automaticDecisions/dynamicsResults.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={experiment:"adaptive",steps:10,shift:.5};
const row={policy:"control",coverage:.8,loss:2,miss:.2,false:.1};
const rec={unit:{kind:"adaptive",rep:0},classCounts:[6,4],summary:[row,{...row,policy:"candidate",loss:1}],trace:[{t:4,staticLoss:3},{t:10,staticLoss:1}],switchAt:5};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify([a,b]));
test("joint masses, class conditional errors, correct and erroneous automatic decisions",()=>{
 const a=normalizeDynamicRow(rec,row,c);near(a.fn,.5);near(a.fp,1/6);near(a.correctAuto,.5);near(a.autoError,.375);assert.equal(a.cumulativeLoss,20);
 assert.equal(normalizeDynamicRow({...rec,classCounts:[10,0]},row,c).fn,null);
 assert.equal(normalizeDynamicRow({...rec,classCounts:null},row,c).fn,null);
 assert.equal(normalizeDynamicRow(rec,{...row,miss:0,false:0,coverage:0},c).autoError,null);
 assert.equal(normalizeDynamicRow(rec,{...row,totalLoss:3,unsafe:7},c).loss,3);
 assert.equal(normalizeDynamicRow(rec,{...row,unsafe:7},c).violation,null);
 assert.equal(normalizeDynamicRow(rec,row,{...c,experiment:"pomdp",prior:.4}).fn,null);
});
test("cumulative loss conversion respects unequal interval lengths",()=>{
 const a=intervalLossTrace([{t:4,aLoss:2},{t:10,aLoss:3}],"cumulative");
 near(a[1].aLoss,22/6);near(a.reduce((s,v)=>s+v.n*v.aLoss,0),30);
 assert.throws(()=>intervalLossTrace([{t:4},{t:4}],"interval"));
 assert.equal(traceKind({experiment:"pomdp"}),"not_time_series");
 assert.equal(traceKind({experiment:"regroup",structGate:"pareto_safe"}),"cumulative");
});
test("policy and scenario aggregation, paired control and incomplete/duplicate plans",()=>{
 const c1={...c,experiment:"weighted"};
 const a={...rec,unit:{kind:"weighted",rep:0,shift:0}},b={...rec,unit:{kind:"weighted",rep:0,shift:.5}};
 const plan=[a.unit,b.unit];const r=buildDynamics(c1,[a,b],plan);
 assert.equal(r.complete,true);assert.equal(r.policies.length,4);assert.equal(r.traces.length,2);
 assert.equal(r.policies.find(v=>v.policy==="candidate").pairedGain,1);
 assert.equal(buildDynamics(c1,[a],plan).complete,false);
 assert.equal(buildDynamics(c1,[a,a],plan).complete,false);
});
test("functional recovery requires contiguous measured blocks, not one favorable point",()=>{
 const limits={loss:{direction:"max",value:.8},coverage:{direction:"min",value:.3}};
 const a=[{start:0,end:2,loss:1,coverage:.8},{start:2,end:4,loss:.6,coverage:.5},{start:4,end:6,loss:.7,coverage:.4}];
 assert.deepEqual(recoveryTime(a,0,4,limits,6),{status:"observed",time:2,confirmedAt:6,window:4});
 assert.equal(recoveryTime(a,0,5,limits,6).status,"right_censored");
 assert.equal(recoveryTime(a.map(v=>({...v,coverage:null})),0,4,limits,6).status,"unavailable");
 assert.equal(recoveryTime([a[0],a[2]],0,4,limits,6).status,"unavailable");
});
test("base dynamic modes: repeat plan, deterministic first seed, common class denominators",()=>{
 for(const experiment of ["adaptive","sequential"]){
  const cfg={...EXTRA_DEFAULTS,experiment,groups:[2],u:[[.2],[.8]],rho:[0],m:100,steps:100,window:20,updateEvery:20,reps:2,delay:5,rounds:2};
  const plan=studyPlan("dynamics",cfg);assert.equal(plan.length,2);
  const records=plan.map(u=>evaluateUnit("dynamics",cfg,u,plan.length));
  assert.notEqual(records[0].testSeed,records[1].testSeed);
  for(const r of records)assert.equal(r.classCounts.reduce((a,b)=>a+b),100);
  const result=summarizeStudy("dynamics",cfg,records).dynamics;
  assert.equal(result.complete,true);assert.equal(result.policies.length,3);
  assert.ok(result.policies.every(v=>v.reps===2));
 }
});
