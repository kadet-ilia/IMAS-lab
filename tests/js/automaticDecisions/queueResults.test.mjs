import test from "node:test";
import assert from "node:assert/strict";
import {occupationLedger,eventQueueMetrics,runStats,buildQueueResults,queueAdmissibility} from "../../../gui/src/automaticDecisions/queueResults.js";
import {erlang,simulateQueue} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test("finite window ledger: left and right censoring",()=>{
 const r=occupationLedger([{t:0,start:3},{t:2,start:6},{t:4,start:4}],1,4);
 close(r.area,4);close(r.carryIn,2);close(r.carryOut,2);close(r.cohortDuration??r.cohortMean*r.arrivals,4);close(r.residual,0);assert.equal(r.valid,true);assert.equal(r.arrivals,1);
});
test("M/M/1 W, L, P0 and overloaded boundary",()=>{
 const r=erlang(2,4,1);close(r.W,.5);close(r.L,1);close(r.P0,.5);assert.equal(erlang(4,4,1).stable,false);
 const s=simulateQueue(2,4,1,1000,100,.5,123);assert.equal(s.windowLedger.valid,true);assert.equal(s.systemLedger.valid,true);assert.equal(s.waitStats.n,900);
});
const events=[
 {id:0,t:0,finish:0,x:1,outcome:"automatic",action:0,wait:0,slaDeadline:1},
 {id:1,t:0,finish:.2,x:0,outcome:"served",action:1,wait:.1,slaDeadline:1},
 {id:2,t:0,finish:.5,x:1,outcome:"timeout",wait:.5,slaDeadline:1},
 {id:3,t:0,finish:.3,x:1,xArrival:0,outcome:"served",action:1,wait:0,slaDeadline:1}];
const c={queueHorizon:2,queueWarmup:0,operators:1,service:4,queueJointMode:true,queueExperiment:"acquisitionQueue",queueReps:2,alpha:.05};
test("class denominators, distinct failure rates and SLA",()=>{
 const r=eventQueueMetrics(c,{N:4,rho:.5,meanStaff:1,meanAvailableStaff:.75},events,"acquisitionQueue");
 assert.equal(r.valid,true);close(r.autoFN,1/3);close(r.endFN,2/3);close(r.endFP,1);close(r.arrivalEndFN,1);close(r.arrivalEndFP,1);close(r.failureAll,.25);close(r.failureOperator,1/3);close(r.slaSuccess,.75);close(r.timelyCorrect,.25);close(r.utilizationAvailable,2/3);assert.equal(r.timelyCorrectSafe,null);
});
test("unknown operator decision cannot imply zero end-to-end errors",()=>{
 const e=events.map(v=>v.outcome==="served"?{...v,action:2}:v);
 const r=eventQueueMetrics(c,{N:4},e,"closed");assert.equal(r.endFN,null);assert.equal(r.slaSuccess,null);assert.equal(r.autoFP,0);
 assert.equal(eventQueueMetrics(c,{N:4},[...e.slice(0,3),e[0]],"closed").valid,false);
});
test("run-level inference and no interval for one observation",()=>{
 assert.equal(runStats([1,null]).low,null);close(runStats([1,3]).mean,2);assert.equal(runStats([null]).n,0);
 const unit={kind:"heterogeneousQueue",rep:0},r={unit,summary:[{N:4,policy:"A"}],outcomes:[{policy:"A",events}]};
 const result=buildQueueResults(c,[r],[unit,{...unit,rep:1}]);assert.equal(result.complete,false);assert.equal(result.groups[0].metrics.endFN.n,1);
});
test("M15 states are not simulation intervals",()=>{
 const unit={kind:"robustJoint"},r=buildQueueResults({...c,queueExperiment:"robustJoint"},[{unit,status:"no_feasible_candidate",summary:[],designs:[]}],[unit]);
 assert.equal(r.status,"no_feasible_candidate");assert.equal(r.operationalApproval,false);
});

test("admissibility fails closed for missing SLA and violations",()=>{
 const c={requiredCoverage:.5,riskLimit:2,failureLimit:.2,queueEndFNMax:.1,queueEndFPMax:.1,queueSLAMin:.9};
 const metrics=Object.fromEntries([["coverage",.8],["loss",1],["failureAll",.1],["endFN",.02],["endFP",.03]].map(([k,mean])=>[k,{mean,n:2}]));
 const g={complete:true,reps:2,metrics},runs=[{metrics:{unsafe:0}},{metrics:{unsafe:0}}];
 assert.equal(queueAdmissibility(c,g,runs).status,"unresolved");
 metrics.slaSuccess={mean:.96,n:2};
 assert.equal(queueAdmissibility(c,g,runs).status,"empirical_pass");
 metrics.endFN.mean=.2;
 assert.equal(queueAdmissibility(c,g,runs).status,"empirical_violation");
});
test("calendar throughput is separate from completed cohort rate",()=>{
 const r=eventQueueMetrics(c,{N:4,calendarServed:1,calendarEscalated:2,loss:3,lossComponents:{decision:1,processing:2}},events,"acquisitionQueue");
 close(r.calendarServedRate,.5);close(r.servedRate,1);close(r.calendarOperatorRate,1);close(r.operatorRate,1.5);close(r.lossResidual,0);
});
