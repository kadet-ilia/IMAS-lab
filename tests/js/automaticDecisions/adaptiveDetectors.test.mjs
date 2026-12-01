import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {createDetectorBank,createBOCPD,calibratedThreshold,binomialOneSided,effectiveCalibration,detectorStudy,shiftFraction,DETECTORS} from "../../../gui/src/automaticDecisions/adaptiveDetectors.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.1,.2],[.95,.8]],rho:[.05,.1],steps:400,window:80,shortWindow:20,adaptiveMinN:10,adaptiveTargetRadius:1.9,delay:5,updateEvery:10,changeAt:.25,prior:.5,detectorNullRuns:19,detectorRunCap:12,adaptiveReps:1,experiment:"weighted",adaptiveWindowMode:"detectors",detectorGateN:20,shift:1};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" != "+b);
test("Rank calibration is conservative, ties never alarm, insufficient runs disable threshold",()=>{
 assert.equal(calibratedThreshold([1,2,3,4,5,6,7,8,9],.05).threshold,null);
 const q=calibratedThreshold(Array.from({length:19},(_,i)=>i),.05);
 assert.equal(q.rank,19);assert.equal(q.threshold,18);near(q.level,.05);
 const t=calibratedThreshold(Array(19).fill(3),.05);assert.equal(t.threshold,3);
});
test("Exact one-sided binomial bounds reproduce boundary cases",()=>{
 const a=.01;near(binomialOneSided(30,30,a)[0],a**(1/30));near(binomialOneSided(0,30,a)[1],1-a**(1/30));
 const v=binomialOneSided(12,30,a);assert.ok(v[0]<.4&&v[1]>.4);
});
test("Rolling ADWIN scan and categorical MMD equal direct window calculations",()=>{
 const z={...c,window:20,shortWindow:5},ref=Array.from({length:20},(_,i)=>i%3),bank=createDetectorBank(2,ref,z),history=ref.slice();
 for(let t=0;t<70;t++){
  const j=t%7===0?0:2;history.push(j);const score=bank.push(j),win=history.slice(-20);let ad=0;
  for(let n=5;n<=15;n*=2){const a=win.slice(0,-n),b=win.slice(-n),avg=v=>v.reduce((s,j)=>s+j/2,0)/v.length;ad=Math.max(ad,Math.abs(avg(a)-avg(b))/Math.sqrt(1/a.length+1/b.length));}
  const freq=(a,j)=>a.filter(v=>v===j).length/a.length,mmd=[0,1,2].reduce((s,k)=>s+(freq(win.slice(-5),k)-freq(ref,k))**2,0)/(1/20+1/5);
  near(score[2],ad);near(score[4],mmd);
 }
});
test("Categorical BOCPD preserves mass with forced restarts",()=>{
 const b=createBOCPD(3,8,.1);
 for(let t=0;t<40;t++){const q=b.push(t%3),p=b.state();near(p.reduce((a,v)=>a+v,0),1);assert.ok(q>=0&&q<=1+1e-12);assert.ok(p.every(v=>v>=0));}
});
test("Effective sample control respects target, delayed ages and drift",()=>{
 const history=[0,1].map(x=>Array.from({length:60},(_,i)=>({time:i,full:[x*2,x*2]})));
 const a=effectiveCalibration(c,history,80);assert.ok(a.feasible);assert.ok(a.selected.flat().every(n=>n>=c.adaptiveMinN&&n<=60));
 const b=effectiveCalibration({...c,adaptiveDriftTV:1},history,80);assert.equal(b.feasible,false);assert.ok(b.model.radii.flat().every(v=>v===2));
 const d=effectiveCalibration(c,[[],[]],80);assert.equal(d.feasible,false);assert.ok(d.selected.flat().every(n=>n===0));
});
test("Four drift modes define correct timing",()=>{
 assert.equal(shiftFraction(c,99,1),0);assert.equal(shiftFraction(c,100,1),1);
 assert.ok(shiftFraction({...c,detectorStress:"gradual"},100,1)<1);
 assert.equal(shiftFraction({...c,detectorStress:"recurrent"},300,1),0);
});
test("Common streams, disjoint seed domains and no future audits",()=>{
 validateStudy("dynamics",c);const plan=studyPlan("dynamics",c);assert.equal(plan.length,2);
 const a=evaluateUnit("dynamics",c,plan[0]),b=evaluateUnit("dynamics",c,plan[1]),d=detectorStudy(c,{kind:"weighted",rep:1,shift:0});
 assert.deepEqual(a.thresholds,b.thresholds);assert.deepEqual(a.nullRuns,b.nullRuns);assert.deepEqual(a.events.slice(0,a.switchAt).map(v=>[v.x,v.ix]),b.events.slice(0,a.switchAt).map(v=>[v.x,v.ix]));
 const seeds=r=>[r.seed,r.testSeed,...r.nullSeeds];assert.equal(new Set([...seeds(a),...seeds(d)]).size,2*seeds(a).length);
 assert.equal(b.summary.length,6);assert.equal(b.released,c.steps-c.delay);
 for(const r of [a,b])for(const v of r.events){assert.equal(v.released,Math.max(0,v.t-c.delay+1));for(let i=0;i<5;i++){if(v.phases[i]!=="nominal"&&v.phases[i]!=="admitted")assert.equal(v.actions[i+1],2);}}
 for(const z of b.detectors){if(z.fitAt!==null)assert.ok(z.fitAt>z.alarm);if(z.gateAt!==null){assert.ok(z.gateAt>z.fitAt);assert.equal(z.gate.length,c.detectorGateN);}}
 const summary=summarizeStudy("dynamics",c,[a,b]);assert.equal(summary.rows.length,12);assert.ok(summary.rows.filter(v=>v.powerLower!==null).every(v=>v.powerLower<=v.detectionRate));
});
test("Variance change has no claim for singleton group",()=>assert.throws(()=>validateStudy("dynamics",{...c,groups:[1,2],detectorStress:"variance"})));
