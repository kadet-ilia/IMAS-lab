import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "./extendedStudies.js";
import {operatorRisk,operatorUpper,processHeterogeneousQueue,QUEUE_POLICIES,validateHeterogeneousQueue} from "./heterogeneousQueue.js";
const c={...EXTRA_DEFAULTS,groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],queueExperiment:"heterogeneous",queueHorizon:2,queueWarmup:0,queueReps:1,arrival:30,peakMultiplier:2,deadline:.2,queueCapacity:4,b:6,f:2,d:.6,c:0,safetyRisk:0,queueWaitCost:1,failureCost:2,feedbackGain:1,reserveOn:1,reserveOff:0,operatorSpec:[{name:"A",rate:1,fp:.1,fn:.2,cost:.3,hourly:1,reserve:false},{name:"B",rate:2,fp:0,fn:0,cost:.4,hourly:2,reserve:true}]};
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify([a,b]));
const row=(id,t,x,work,error)=>({id,t,x,work,error,lo:0,hi:1});
test("Operator upper risk is the maximum of both endpoints",()=>{const a=c.operatorSpec[0];eq(operatorRisk(c,a,0),.5);eq(operatorRisk(c,a,1),1.98);eq(operatorUpper(c,a,.2,.7),.5+.7*1.48);});
test("Errors, staffing, common workload and loss decomposition",()=>{const a=processHeterogeneousQueue(c,[row(0,0,1,.1,.1),row(1,.2,0,.1,.05)],QUEUE_POLICIES[0]);eq(a.summary.operatorError,1);eq(a.summary.miss,.5);eq(a.summary.false,.5);eq(a.summary.staffCost,3);eq(a.summary.taskCost,.3);eq(a.summary.loss,7.3);eq(a.summary.loss,a.summary.decisionLoss+a.summary.taskCost+a.summary.waitLoss+a.summary.failureLoss+a.summary.staffCost);});
test("Instant reserve starts on demand and drains nonpreemptively",()=>{const a=processHeterogeneousQueue(c,[row(0,0,1,1,.9),row(1,.1,1,1,.9)],QUEUE_POLICIES[3]);assert.equal(a.events.find(v=>v.id===1).operator,"B");eq(a.operators[1].activeHours,.5);eq(a.summary.meanStaff,1.25);assert.equal(a.operators[1].activations,1);eq(a.summary.failed,0);});
test("Exclusive waiting deadline and rejection preserve balance",()=>{const z={...c,operatorSpec:[c.operatorSpec[0]],queueCapacity:1,deadline:.25},a=processHeterogeneousQueue(z,[row(0,0,0,1,.9),row(1,.1,1,1,.9),row(2,.2,1,1,.9)],QUEUE_POLICIES[0]);eq(a.summary.served,1/3);eq(a.summary.timeout,1/3);eq(a.summary.rejected,1/3);eq(a.summary.failedThreat,2/3);assert.equal(a.events.length,3);});
test("Four policies use shared stream and independent safety cap",()=>{const p=studyPlan("queue",c),r=evaluateUnit("queue",c,p[0]);assert.equal(r.summary.length,4);assert.equal(summarizeStudy("queue",c,[r]).rows.length,4);for(const v of r.summary){eq(v.coverage+v.served+v.failed,1);eq(v.loss,v.decisionLoss+v.taskCost+v.waitLoss+v.failureLoss+v.staffCost);assert.equal(v.unsafe,0);}const ids=r.outcomes[0].events.map(v=>v.id).sort((a,b)=>a-b);for(const o of r.outcomes)assert.deepEqual(o.events.map(v=>v.id).sort((a,b)=>a-b),ids);assert.throws(()=>validateHeterogeneousQueue({...c,reserveOff:1}));});

test("Delayed reserve is unavailable before activation, and deadlines remain exclusive",()=>{
 const rows=[row(0,0,1,1,.9),row(1,.1,1,1,.9)],a=processHeterogeneousQueue({...c,reserveDelay:.1},rows,QUEUE_POLICIES[3]);
 const v=a.events.find(v=>v.id===1);assert.equal(v.operator,"B");eq(v.wait,.1);eq(a.summary.failed,0);
 const b=processHeterogeneousQueue({...c,reserveDelay:.3},rows,QUEUE_POLICIES[3]);assert.equal(b.events.find(v=>v.id===1).outcome,"timeout");eq(b.summary.failed,.5);
});