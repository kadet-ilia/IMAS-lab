import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {processHeterogeneousQueue,QUEUE_POLICIES} from "../../../gui/src/automaticDecisions/heterogeneousQueue.js";
import {makeSharedSources,requestResource,sourceBlocks,bookSource,deadlineTicks,deadlineOperatorPrice} from "../../../gui/src/automaticDecisions/jointQueueResources.js";
import {acquisitionDecision} from "../../../gui/src/automaticDecisions/queueAcquisition.js";
import {exactJointAllocation} from "../../../gui/src/automaticDecisions/jointQueueExact.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],queueExperiment:"acquisitionQueue",queueJointMode:true,queueSla:.5,queueInfoBudget:2,queueInfoQueries:2,queueHorizon:2,queueWarmup:0,queueReps:1,arrival:20,peakMultiplier:1,deadline:1,queueCapacity:5,b:6,f:2,d:.6,c:0,safetyRisk:0,queueWaitCost:1,failureCost:2,feedbackGain:1,reserveOn:2,reserveOff:0,operatorSpec:[{name:"A",rate:1,fp:0,fn:0,cost:.3,hourly:1,reserve:false}],queueAcqHorizon:2,queueAcqTick:.1,p01:0,p10:0,transitionRadius:0,waitCost:.01,pomdpRepeat:true,pomdpAgents:[{name:"S",u0:0,u1:1,availability:1,delay:1,cost:.01,radius:0,capacity:1,initialTokens:1,refill:2,units:1,quota:2,slots:1,cooldown:.1}]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,JSON.stringify([a,b]));
const row=(id,t,x,work,error=.9)=>({id,t,x,work,error,lo:0,hi:1});
test("Shared slot and token ledger: cooldown, calendar and independent request quotas",()=>{
 const z={...c,pomdpAgents:[{...c.pomdpAgents[0],busy:[[.6,.8]]}]},S=makeSharedSources(z),R=requestResource(z);
 const v=bookSource(z,S,R,0,0,.1);near(v.booking.tokensAfter,0);near(v.booking.ready,.2);assert.equal(v.request.budget,1);
 assert.ok(sourceBlocks(z,v.sources,requestResource(z),0,.1,.2).includes("slots"));
 assert.ok(sourceBlocks(z,v.sources,requestResource(z),0,.2,.3).includes("tokens"));
 assert.ok(sourceBlocks(z,v.sources,requestResource(z),0,.55,.65).includes("calendar"));
 const q=bookSource(z,v.sources,v.request,0,.5,.6);assert.equal(q.request.queries,0);assert.ok(sourceBlocks(z,q.sources,q.request,0,1,1.1).includes("quota"));
 assert.equal(R.budget,2);near(S[0].tokens,1);
});
test("Hard completion deadline, including exact equality and service already paid",()=>{
 const z={...c,queueSla:.5},a=processHeterogeneousQueue(z,[row(0,0,1,.5),row(1,1,1,1)],QUEUE_POLICIES[0]);
 assert.equal(a.events[0].outcome,"served");assert.equal(a.events[1].phase,"service");near(a.events[1].finish,1.5);
 near(a.summary.serviceTimeout,.5);near(a.summary.taskCost,.3);near(a.summary.wastedProcessing,.25);
 near(a.summary.loss,a.summary.decisionLoss+a.summary.taskCost+a.summary.waitLoss+a.summary.failureLoss+a.summary.staffCost);
});
test("Service timeout during outage and waiting timeout at absolute deadline",()=>{
 const z={...c,queueSla:.5},a=processHeterogeneousQueue(z,[row(0,0,1,.4),row(1,.05,1,1)],QUEUE_POLICIES[0],{A:[{start:.2,end:1}]});
 assert.equal(a.events.find(v=>v.id===0).phase,"service");near(a.events.find(v=>v.id===0).processingTime,.2);
 assert.equal(a.events.find(v=>v.id===1).outcome,"timeout");near(a.events.find(v=>v.id===1).finish,.55);
 near(a.summary.queueTimeout,.5);near(a.summary.serviceTimeout,.5);
});
test("Local forecast can wait for tokens, but cannot spend a nonexistent budget",()=>{
 const z={...c,b:1,f:1,d:0,safetyRisk:1,pomdpAgents:[{...c.pomdpAgents[0],initialTokens:0,refill:10,cooldown:0}]};
 const R={sources:makeSharedSources(z),request:requestResource(z),now:0,wait:true};
 const a=acquisitionDecision(z,[.5,.5],2,0,()=>.5,{nodes:0},R);
 assert.equal(a.type,"wait");
 const v=acquisitionDecision(z,[.5,.5],2,0,()=>.5,{nodes:0},{...R,request:{...R.request,budget:0}});
 assert.equal(v.type,"stop");assert.equal(deadlineTicks(z,0,.45,2),0);
});
test("Deadline price depends on remaining time and public service parameters",()=>{
 const o={o:c.operatorSpec[0],active:true,down:false,job:null,readyAt:null};
 const a=deadlineOperatorPrice(c,[o],[],[.9,1],0,.1),b=deadlineOperatorPrice(c,[o],[],[.9,1],0,1);
 assert.ok(a>b);assert.ok(Number.isFinite(a));
});
test("Exact joint Bellman: two simultaneous jobs, one query and one operator",()=>{
 const z={...c,b:1,f:1,d:0,safetyRisk:1,failureCost:2};
 const input={jobs:[{p:.5,deadline:1},{p:.5,deadline:1}],H:1,u0:0,u1:1,queryCost:.1,serviceCost:.2,fp:0,fn:0,waitCost:0,budget:1};
 const r=exactJointAllocation(z,input);near(r.value,.3);assert.ok(r.firstAction.query>=0&&r.firstAction.operator>=0&&r.firstAction.query!==r.firstAction.operator);
 near(exactJointAllocation(z,{...input,budget:0}).value,2.7);
});
test("All four policies, shared cohort, full event balance and resource ablation",()=>{
 validateStudy("queue",c);const r=evaluateUnit("queue",c,studyPlan("queue",c)[0]);
 assert.equal(r.summary.length,4);assert.ok(r.jointBenchmark);
 const ids=r.outcomes[0].events.map(v=>v.id).sort((a,b)=>a-b);
 for(const o of r.outcomes){
  assert.deepEqual(o.events.map(v=>v.id).sort((a,b)=>a-b),ids);
  assert.ok(o.resourceLedger);assert.ok(o.events.every(v=>v.finish<=v.slaDeadline+1e-9));
  const z=r.summary.find(v=>v.policy===o.policy);near(z.coverage+z.served+z.failed,1);near(z.timeout,z.serviceTimeout+z.queueTimeout);
  near(z.loss,z.decisionLoss+z.taskCost+z.waitLoss+z.failureLoss+z.staffCost+z.acquisitionCost+z.informationWaitLoss);assert.equal(z.unsafe,0);
 }
 const design={...c,queueExperiment:"heterogeneousDesign",queueDesignAcquisition:true,queueDesignRoles:"fixed",queueDesignMaxStaff:1,gainLevels:1,reserveOnLevels:1,reserveOnMin:2,reserveOnMax:2};
 const plan=studyPlan("queue",validateStudy("queue",design));assert.equal(plan.length,4);assert.ok(plan.some(v=>v.infoMode==="deadline"));
});
test("Invalid shared-resource settings rejected",()=>{
 assert.throws(()=>validateStudy("queue",{...c,queueSla:0}));
 assert.throws(()=>validateStudy("queue",{...c,pomdpAgents:[{...c.pomdpAgents[0],slots:0}]}));
});