import test from "node:test";
import assert from "node:assert/strict";
import {makeQueueTelemetry,delayGrid,survival} from "../../../gui/src/automaticDecisions/queueTelemetry.js";
import {analyticProfile,outcomeCounts,aggregateTelemetry,designFront,selectQueue,queueCsv,buildQueueAnalytics,selectionExport,queueRunDistribution,QUEUE_ANALYTICS_SCHEMA} from "../../../gui/src/automaticDecisions/queueAnalytics.js";
import {buildQueueResults} from "../../../gui/src/automaticDecisions/queueResults.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {config as robustConfig} from "../../../gui/scripts/e2-robust-joint-campaign.mjs";
const near=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,JSON.stringify([a,b]));
test("fixed-window exact integration, reserve phases, event boundaries",()=>{
 const z=makeQueueTelemetry(1,3,["A"],2);
 z.integrate(0,1.5,{queue:2,busy:1,active:1,available:1,capacity:4,reservePending:1},[{active:1,available:1,busy:1}]);
 z.integrate(1.5,4,{queue:4,busy:0,active:1,available:0,down:1,reserveActive:1},[{active:1,down:1}]);
 for(const x of [0,1,1.5,2,3])z.event(x,"arrivals");const r=z.finish();
 near(r.rows[0].queue,3);near(r.rows[1].queue,4);near(r.rows[0].operators[0].busy,.5);near(r.rows[0].reservePending,.5);near(r.rows[1].reserveActive,1);
 assert.equal(r.rows[0].arrivals,2);assert.equal(r.rows[1].arrivals,1);near(aggregateTelemetry([r,r])[0].stats.queue.mean,3);
 assert.deepEqual(aggregateTelemetry([r,{...r,end:4}]),[]);
});
test("strict survival includes atom at zero and ties; empty sample remains unknown",()=>{
 const r=survival([0,1,1,2],[0,1,2]);near(r[0].tail,.75);near(r[1].tail,.25);near(r[2].tail,0);assert.equal(survival([],[0])[0].tail,null);
 assert.ok(delayGrid({service:4,deadline:.123,queueJointMode:true,queueSla:.876}).includes(.876));
});
test("M/M/s profile: analytic boundary is not safety admissibility",()=>{
 const r=analyticProfile({service:4,operators:1,arrival:8,deadline:.5},2);
 near(r.curves[50].wait,.25);assert.equal(r.curves[100].wait,null);near(r.selectedRho,.5);assert.equal(r.map[20][20].stable,true);assert.equal(r.map[0][20].stable,false);
 assert.equal(r.scope,"analytic_stationarity_only");
});
test("seven-dimensional front excludes unknown and incomplete candidates",()=>{
 const v={complete:true,admissibility:"empirical_pass",cost:1,loss:1,failed:.1,coverage:.8,fn:.1,fp:.1,sla:.9};
 assert.deepEqual(designFront([{...v,key:"A"},{...v,key:"B",loss:2},{...v,key:"C",sla:null},{...v,key:"D",coverage:.9,cost:2},{...v,key:"E",complete:false,cost:0}]),["A","D"]);
});
test("balanced outcomes and unknown operator decision",()=>{
 const r=outcomeCounts([{outcome:"automatic",x:1,action:0},{outcome:"served",x:1,action:2},{outcome:"served",x:0,action:0},{outcome:"timeout"}]);
 assert.equal(r.valid,true);assert.equal(r.counts.servedUnknown,1);assert.equal(r.counts.automaticError,1);assert.equal(r.counts.servedCorrect,1);
});
test("equal run-weight aggregation, filtering, unknown telemetry and distribution",()=>{
 const c={queueExperiment:"closed",queueReps:2,queueHorizon:1,queueWarmup:0,operators:1,service:4,deadline:.5,alpha:.05};
 const es1=[{id:0,t:.1,finish:.1,x:0,action:0,outcome:"automatic",wait:0}],es2=Array.from({length:3},(_,id)=>({id,t:.1,finish:.2,x:1,action:2,outcome:"served",wait:0}));
 const rs=[es1,es2].map((events,rep)=>({unit:{kind:"closedQueue",rep},summary:[{N:events.length,policy:"P",rho:.5,Lq:0,unsafe:0}],outcomes:[{policy:"P",events}]}));
 const result={rows:[],queue:buildQueueResults(c,rs,rs.map(v=>v.unit))};const s=selectQueue(c,result,rs,"P","all");
 near(s.balance.find(v=>v.kind==="automaticCorrect").share,.5);assert.equal(s.balanceN,4);near(s.metrics.coverage.mean,.5);assert.equal(s.telemetry.length,0);assert.equal(s.timeline.length,0);
 const one=selectQueue(c,result,rs,"P","1");assert.equal(one.timeline.length,3);assert.equal(one.metrics.coverage.low,null);assert.equal(selectionExport(one).timeline.length,3);
 const dist=queueRunDistribution(result.queue,"coverage")[0];assert.equal(dist.n,2);near(dist.min,0);near(dist.max,1);
});
test("CSV escaping and formula safety",()=>{
 const x=queueCsv([{key:"=1+2",text:'a"b',n:2}]);assert.ok(x.includes("'=1+2"));assert.ok(x.includes('a""b'));
});
const base={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:100,queueHorizon:1,queueWarmup:0,queueReps:2,arrival:30,peakMultiplier:1,deadline:.2,queueCapacity:4,b:6,f:2,d:.6,c:0,safetyRisk:0,queueWaitCost:1,failureCost:2,feedbackGain:1,reserveOn:2,reserveOff:0,operatorSpec:[{name:"A",rate:4,fp:.1,fn:.2,cost:.3,hourly:1,reserve:false}],operatorMin:1,operatorMax:1,priceMin:0,priceMax:0,priceLevels:1,gainMin:0,gainMax:0,gainLevels:1,reserveOnMin:2,reserveOnMax:2,reserveOnLevels:1,queueDesignRoles:"fixed",queueDesignMaxStaff:1,gammaSource:"manual",gamma:.9,arrivals:200,warmup:20,queueJointMode:true,queueSla:.25,queueAcqHorizon:2,queueAcqTick:.01,pomdpAgents:[{name:"S",u0:.1,u1:.9,availability:.95,delay:1,cost:.02,radius:.03,capacity:2,initialTokens:2,refill:10,units:1,slots:1,cooldown:.01}]};
for(const queueExperiment of ["stationary","closed","joint","heterogeneous","heterogeneousDesign","acquisitionQueue"]){
 test("integration: "+queueExperiment,()=>{
  const c={...base,queueExperiment},p=studyPlan("queue",c),records=p.map(u=>evaluateUnit("queue",c,u,p.length)),r=summarizeStudy("queue",c,records),a=buildQueueAnalytics(c,r,records);
  assert.equal(a.schema,QUEUE_ANALYTICS_SCHEMA);assert.equal(a.complete,true);assert.ok(a.groups.length>0);
  for(const g of a.groups){
   const s=selectQueue(c,r,records,g.key,"all");assert.equal(s.valid,2);
   if(queueExperiment==="stationary"){assert.ok(s.delays.wait.length>0);assert.equal(s.delays.wait[0].events,358);assert.ok(a.analytic);}
   else {assert.equal(s.telemetry.length,48);assert.equal(s.telemetryRuns,2);assert.ok(s.balanceN>0);near(s.balance.reduce((v,r)=>v+r.share,0),1);for(const d of s.diagnostics){near(d.telemetryQueueResidual,0);near(d.telemetryCapacityResidual,0);near(d.telemetryCompletionResidual,0);}}
  }
 });
}
test("integration: finite M15 is separate from continuous-time and statistical claims",()=>{
 const c={...EXTRA_DEFAULTS,...robustConfig(0,true),queueExperiment:"robustJoint"},p=studyPlan("queue",c),records=p.map(u=>evaluateUnit("queue",c,u,p.length)),r=summarizeStudy("queue",c,records),a=buildQueueAnalytics(c,r,records);
 assert.equal(a.mode,"robustJoint");assert.equal(a.scope,"finite_cohort_robust_bounds_not_CI");assert.ok(a.policies.length>=14);assert.ok(a.laws.length>=28);assert.equal(a.lower,records[0].lowerBound);assert.equal(a.selected,records[0].selected);
});
