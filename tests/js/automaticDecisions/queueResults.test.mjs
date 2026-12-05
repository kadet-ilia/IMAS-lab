import {processHeterogeneousQueue,QUEUE_POLICIES} from "../../../gui/src/automaticDecisions/heterogeneousQueue.js";
import {processQueue} from "../../../gui/src/automaticDecisions/closedLoopQueue.js";
import test from "node:test";
import assert from "node:assert/strict";
import {occupationLedger,eventQueueMetrics,runStats,buildQueueResults,queueAdmissibility,queueSimultaneousBounds} from "../../../gui/src/automaticDecisions/queueResults.js";
import {erlang,simulateQueue,EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test("finite window ledger: left and right censoring",()=>{
 const r=occupationLedger([{t:0,start:3},{t:2,start:6},{t:4,start:4}],1,4);
 close(r.area,4);close(r.carryIn,2);close(r.carryOut,2);close(r.cohortDuration??r.cohortMean*r.arrivals,4);close(r.residual,0);assert.equal(r.valid,true);assert.equal(r.arrivals,1);
});
test("M/M/1 W, L, P0 and overloaded boundary",()=>{
 const r=erlang(2,4,1);close(r.W,.5);close(r.L,1);close(r.P0,.5);assert.equal(erlang(4,4,1).stable,false);
 const s=simulateQueue(2,4,1,1000,100,.5,123);assert.equal(s.windowLedger.valid,true);assert.equal(s.systemLedger.valid,true);assert.equal(s.waitStats.n,899);assert.equal(s.waitStats.n,s.windowLedger.arrivals);close(s.waitStats.mean,s.windowLedger.cohortMean);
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

test("simultaneous bounds account for fixed family and absent model outputs",()=>{
 const c={alpha:.05,requiredCoverage:0,riskLimit:10,failureLimit:1,queueEndFNMax:1,queueEndFPMax:1,queueSLAMin:0};
 const metrics={coverage:.9,loss:1,failureAll:.1,endFN:.01,endFP:.02,slaSuccess:.95,unsafe:0};
 const runs=Array.from({length:4},()=>({metrics}));
 const g={complete:true,admissibility:{gates:[{metric:"unsafe",status:"pass"}]}};
 const a=queueSimultaneousBounds(c,g,runs,2,10);assert.equal(a.family,12);assert.equal(a.status,"simulation_bound");
 const b=queueSimultaneousBounds(c,g,runs,8,10);assert.ok(b.h>a.h);
 const d=queueSimultaneousBounds(c,g,runs.map(()=>({metrics:{...metrics,endFN:null}})),2,10);assert.equal(d.status,"unresolved");
});
test("queue ledger rejects invalid input and inconsistent loss",()=>{
 assert.throws(()=>occupationLedger([{t:1,start:Infinity}],0,2));
 assert.throws(()=>simulateQueue(1,0,1,100,10,.5,1));
 const r=eventQueueMetrics(c,{N:4,loss:3,lossComponents:{decision:1}},events,"acquisitionQueue");assert.equal(r.valid,false);
});
test("integration: stationary, closed, joint, heterogeneous and design summaries",()=>{
 const base={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:100,queueHorizon:1,queueWarmup:0,queueReps:2,arrival:30,peakMultiplier:1,deadline:.2,queueCapacity:4,b:6,f:2,d:.6,c:0,safetyRisk:0,queueWaitCost:1,failureCost:2,feedbackGain:1,reserveOn:2,reserveOff:0,operatorSpec:[{name:"A",rate:4,fp:.1,fn:.2,cost:.3,hourly:1,reserve:false}],operatorMin:1,operatorMax:1,priceMin:0,priceMax:0,priceLevels:1,gainMin:0,gainMax:0,gainLevels:1,reserveOnMin:2,reserveOnMax:2,reserveOnLevels:1,queueDesignRoles:"fixed",queueDesignMaxStaff:1,gammaSource:"manual",gamma:.9,arrivals:200,warmup:20};
 for(const queueExperiment of ["stationary","closed","joint","heterogeneous","heterogeneousDesign"]){
  const cfg={...base,queueExperiment},p=studyPlan("queue",cfg),records=p.map(u=>evaluateUnit("queue",cfg,u,p.length)),r=summarizeStudy("queue",cfg,records).queue;
  assert.equal(r.complete,true,queueExperiment);assert.ok(r.groups.length>0,queueExperiment);
  assert.ok(r.runs.every(v=>v.metrics.valid),queueExperiment);
  if(queueExperiment!=="stationary")assert.ok(r.runs.every(v=>Math.abs(v.metrics.lossResidual)<1e-8),queueExperiment);
 }
});

test("drain cost is separate and checked",()=>{const r=eventQueueMetrics(c,{N:4,loss:3,staffDrainCost:1,lossIncludingDrain:4},events,"acquisitionQueue");assert.equal(r.valid,true);close(r.lossIncludingDrain,4);assert.equal(eventQueueMetrics(c,{N:4,loss:3,staffDrainCost:1,lossIncludingDrain:3},events,"acquisitionQueue").valid,false);});

const drainCfg={queueExperiment:"heterogeneous",queueHorizon:1,queueWarmup:0,queueJointMode:false,operatorSpec:[{name:"A",rate:1,fn:0,fp:0,cost:.1,hourly:2,reserve:false}],operators:1,service:1,queuePriority:false,priorityThreshold:.5,reserveOn:2,reserveOff:0,feedbackGain:1,queueCapacity:2,c:0,safetyRisk:0,b:6,f:2,d:.6,deadline:2,queueWaitCost:1,failureCost:1,queueOperatorLoss:.2,alpha:.05,queueReps:2};
test("actual heterogeneous deterministic trace: staff cost and drain",()=>{
 const r=processHeterogeneousQueue(drainCfg,[{id:0,t:.9,lo:.4,hi:.6,x:1,work:1,error:.5}],QUEUE_POLICIES[0]);
 close(r.summary.staffCost,2);close(r.summary.staffDrainCost,1.8);close(r.summary.lossIncludingDrain,r.summary.loss+1.8);close(r.summary.drainEnd,1.9);close(r.events[0].service,1);
 const x=eventQueueMetrics(drainCfg,r.summary,r.events,"heterogeneous");assert.ok(x.valid);close(x.lossIncludingDrain,r.summary.loss+1.8);close(r.telemetry.rows.reduce((s,v)=>s+v.busy,0)/48,.1);
});
test("actual closed kernel preserves operator, service and unknown decision",()=>{
 const r=processQueue({...drainCfg,queueExperiment:"closed"},[{id:0,t:.9,lo:.4,hi:.6,x:1,service:1}],false);
 assert.equal(r.events[0].operator,"Оператор 1");close(r.events[0].service,1);
 const x=eventQueueMetrics(drainCfg,r,r.events,"closed");assert.ok(x.valid);assert.equal(x.endFN,null);close(x.calendarServedRate,0);close(x.servedRate,1);
});
test("unexpected and duplicate units excluded; event at right edge rejected",()=>{
 const unit={kind:"closedQueue",rep:0},es=[{id:0,t:.2,finish:.2,wait:0,x:0,action:0,outcome:"automatic"}],r={unit,summary:[{N:1,policy:"P",loss:0}],outcomes:[{policy:"P",events:es}]};
 const a=buildQueueResults({...drainCfg,queueExperiment:"closed"},[r,{...r,unit:{...unit,rep:3}}],[unit,{...unit,rep:1}]);
 assert.equal(a.complete,false);assert.equal(a.groups[0].complete,false);assert.equal(a.groups[0].metrics.coverage.n,1);
 assert.equal(eventQueueMetrics(drainCfg,{N:1},[{id:1,t:1,finish:1.1,x:1,action:1,wait:0,outcome:"automatic"}],"heterogeneous").valid,false);
});
