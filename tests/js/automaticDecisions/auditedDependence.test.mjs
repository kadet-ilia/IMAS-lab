import test from "node:test";
import assert from "node:assert/strict";
import {jointCalibration,jointLikelihood,jointIndex,jointState} from "../../../gui/src/automaticDecisions/jointCalibration.js";
import {concordance,fairChange,pairedDependenceMonitor} from "../../../gui/src/automaticDecisions/dependenceMonitor.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
test("Joint TV: known diagonal, class-specific radius, exact constants and indexing",()=>{
 const shape=[2,2],laws=jointCalibration(shape,[[5000,0,0,5000],[2500,2500,2500,2500]],.05);
 assert.equal(laws[0].empiricalTV,.5);assert.equal(laws[1].empiricalTV,0);
 assert.ok(laws[0].residualUpper>.5);assert.equal(jointCalibration([2],[[5,5],[5,5]],.05)[0].residualUpper,0);
 const a=jointLikelihood([1,0,0,0],laws[0]);assert.ok(Math.abs(a[0]-(.5-laws[0].radius))<1e-10);assert.ok(Math.abs(a[1]-(.5+laws[0].radius))<1e-10);
 assert.deepEqual(jointLikelihood([1,1,1,1],laws[0]),[1,1]);
 for(let i=0;i<6;i++)assert.equal(jointIndex([2,3],jointState([2,3],i)),i);
 assert.throws(()=>jointCalibration(shape,[[0,0,0,0],[1,1,1,1]],.05));
});
test("Fair sign: exact enumeration with unequal marginals and ties",()=>{
 const A=[.1,.2,.7],B=[.8,.2];let pos=0,neg=0;
 for(let a=0;a<3;a++)for(let b=0;b<2;b++)for(let c=0;c<3;c++)for(let d=0;d<2;d++){
 const v=concordance([a,b],[c,d],0,1),p=A[a]*B[b]*A[c]*B[d];if(v===1)pos+=p;if(v===0)neg+=p;
 }assert.ok(pos>0&&Math.abs(pos-neg)<1e-15);
 const m=fairChange(500,.01);assert.ok(Math.abs(m.push(1).logE)<1e-12);
 for(let i=0;i<100;i++)m.push(1);assert.ok(m.push(1).hit);
});
test("Pair audit: disjoint class-specific observations and latched alarm",()=>{
 const m=pairedDependenceMonitor([2,2],1000,.025);
 for(let i=0;i<200;i++){m.push(0,[0,0],2*i);m.push(0,[2,2],2*i+1);}
 const s=m.summary();assert.equal(s.tests[0].n,200);assert.equal(s.tests[1].n,0);assert.ok(s.alarm!==null);
});
test("Stationary joint study adds distinct calibrated policy, never changes original baseline",()=>{
 const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:2000,reps:1,depBound:.4,stress:"dependenceRobust",levels:3,depCalibration:"joint"};
 const units=studyPlan("robustness",c),r=evaluateUnit("robustness",c,units[2],units.length),old=evaluateUnit("robustness",{...c,depCalibration:"fixed"},units[2],units.length);
 assert.equal(r.summary.length,3);assert.equal(r.jointCounts[0].reduce((a,b)=>a+b),c.m);assert.deepEqual(r.counts,old.counts);
 assert.deepEqual(r.summary.slice(0,2).map(v=>v.loss),old.summary.map(v=>v.loss));assert.equal(r.summary[2].assumptionsValid,true);
 assert.ok(r.summary[2].posteriorMass>0.999999);
});
