import test from "node:test";
import assert from "node:assert/strict";
import {pairedTrajectory,recoveryBounds,delayBoundary,certificateProfile,searchProfile,transitionAnalytics} from "../../../gui/src/automaticDecisions/dynamicsTransitionAnalytics.js";
import {buildDynamics} from "../../../gui/src/automaticDecisions/dynamicsResults.js";
import {buildDynamicsAnalytics,selectDynamics} from "../../../gui/src/automaticDecisions/dynamicsAnalytics.js";
test("pair losses use identical request blocks; gaps propagate",()=>{
 const a=[{start:0,end:2,loss:3},{start:2,end:5,loss:1}],b=[{start:0,end:2,loss:2},{start:2,end:5,loss:2}];
 assert.deepEqual(pairedTrajectory(a,b).map(v=>v.cumulativeExcess),[2,-1]);
 assert.equal(pairedTrajectory(a,[b[0]]).length,0);
 assert.equal(pairedTrajectory(a,[{...b[0],loss:null},b[1]])[1].cumulativeExcess,null);
});
test("confirmation bounds retain unknown episodes and do not pool repeated shifts",()=>{
 const a=[{rep:0,changeAt:10,horizon:20,status:"observed",confirmedAt:14},{rep:0,changeAt:30,horizon:40,status:"observed",confirmedAt:31},{rep:1,changeAt:10,horizon:15,status:"right_censored"},{rep:2,changeAt:10,horizon:20,status:"unavailable"}];
 const r=recoveryBounds(a);assert.equal(r.n,3);
 const at4=r.points.find(p=>p.t===4);assert.equal(at4.confirmed,1);assert.equal(at4.knownNotConfirmed,1);assert.equal(at4.unknown,1);
 assert.ok(Math.abs(at4.lower-1/3)<1e-12&&Math.abs(at4.upper-2/3)<1e-12);
 assert.equal(r.points.at(-1).upper,1);
});
test("boundary and sufficient radius are exact formula and tested grid, not extrapolated",()=>{
 assert.ok(Math.abs(delayBoundary()[2].critical-.6180339887498948)<1e-12);
 const r=certificateProfile({status:"exact",rows:[{actualCoverage:.8,certifiedMass:.2}],curve:[{errorNorm:0,certifiedMass:.9},{errorNorm:.1,certifiedMass:.5},{errorNorm:.2,certifiedMass:.1}]},.4);
 assert.equal(r.certifiedSampleRadius,.1);assert.ok(Math.abs(r.rows[0].coverageGap-.6)<1e-12);
 assert.equal(searchProfile([{lower:1,upper:2},{lower:2,upper:1}])[1].gap,null);
});
const c={experiment:"adaptive",steps:4,delay:1,shift:1,dynBlockSize:2,dynRecoveryWindow:2,dynRiskMax:1,dynCoverageMin:1,dynFNMax:0,dynFPMax:0};
const record=(rep,loss)=>({unit:{kind:"adaptive",rep},switchAt:2,summary:[{policy:"A",coverage:1,loss,miss:0,false:0},{policy:"B",coverage:1,loss:loss/2,miss:0,false:0}],events:[0,1,0,1].map((x,t)=>({t,x,actions:[x,x],totalLosses:[loss,loss/2],reveal:t+1,released:t})),trace:[]});
test("selected pair and recovery scope, incomplete policy blocked",()=>{
 const r=[record(0,2),record(1,4)],plan=r.map(v=>v.unit),d=buildDynamics(c,r,plan),a=buildDynamicsAnalytics(c,d,r,true),s=selectDynamics(a,c,r,d,1,a.policies[1].key,"all"),z=transitionAnalytics(c,d,r,s);
 assert.equal(z.aggregate.at(-1).cumulativeExcess,-6);
 const bad=structuredClone(r);bad[1].summary.pop();bad[1].events.forEach(e=>{e.actions.pop();e.totalLosses.pop();});
 const q=buildDynamics(c,bad,plan),b=buildDynamicsAnalytics(c,q,bad,true);assert.equal(b.policies[1].valid,false);
});
