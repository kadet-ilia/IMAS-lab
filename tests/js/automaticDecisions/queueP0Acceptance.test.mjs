import test from "node:test";
import assert from "node:assert/strict";
import {eventQueueMetrics,plannedQueueRecords,buildQueueResults,queueSimultaneousBounds} from "../../../gui/src/automaticDecisions/queueResults.js";
import {fullP2Plan,summarizeFullP2,P2_POLICIES,coupledFixture,coupledPolicy} from "../../../gui/src/automaticDecisions/queueFullP2.js";
const c={queueHorizon:2,queueWarmup:0,queueJointMode:true,queueExperiment:"acquisitionQueue",queueReps:2,alpha:.05};
const events=[{id:0,t:.1,finish:.2,wait:0,x:1,action:1,outcome:"automatic",slaDeadline:.5},{id:1,t:.2,finish:.3,wait:.05,x:0,action:0,outcome:"served",slaDeadline:.6}];
test("queue P0: invalid identifiers, failed mass, loss components and missing SLA cannot pass",()=>{
 assert.equal(eventQueueMetrics(c,{N:2},events,"acquisitionQueue").timelyCorrectBenign,1);
 for(const [row,es] of [[{N:2,failed:.5},events],[{N:2,coverage:null},events],[{N:2,loss:0,lossComponents:{decision:null}},events],[{N:2},[{...events[0],id:undefined},events[1]]],[{N:2},[{...events[0],slaDeadline:null},events[1]]]])assert.equal(eventQueueMetrics(c,row,es,"acquisitionQueue").valid,false);
 assert.equal(eventQueueMetrics(c,{N:2},events.map(e=>({...e,slaDeadline:undefined})),"closed").slaSuccess,null);
});
test("queue P0: exact membership and duplicate exclusion",()=>{
 const a={kind:"robustJoint",rep:0},b={kind:"robustJoint",rep:1},ra={unit:a,status:"proven_infeasible"},rb={unit:b,status:"feasible_library"};
 assert.deepEqual(plannedQueueRecords([ra,ra,rb],[a,b]),{valid:[rb],complete:false});
 const r=buildQueueResults({...c,queueExperiment:"robustJoint"},[ra,rb],[a]);
 assert.equal(r.complete,false);assert.equal(r.status,"not_evaluated");assert.equal(r.selected,null);
});
test("queue P0: empty run family has no simultaneous bound",()=>{
 const r=queueSimultaneousBounds(c,{complete:true,admissibility:{gates:[{metric:"unsafe",status:"pass"}]}},[],1,1);
 assert.equal(r.status,"incomplete_or_no_bound");
});
test("queue P0: P2b/c missing class outcome cannot pass empirical gate",()=>{
 const cfg={q2PilotReps:2,q2ConfirmReps:2},plan=fullP2Plan(cfg),u=plan.filter(v=>v.kind==="queueFullP2"&&v.phase==="confirm").slice(0,2);
 const records=u.map((unit,i)=>({unit,N:10,policies:P2_POLICIES.map(p=>({id:p.id,metrics:{N:10,unsafe:0,coverage:.8,failureAll:0,endFN:i===0?null:.01,endFP:0,slaSuccess:1,lossIncludingDrain:1,lossCap:4}}))}));
 const r=summarizeFullP2(cfg,records,plan),g=r.groups.find(v=>v.phase==="confirm"&&v.policy==="fixed-fcfs"&&v.n===2);
 assert.equal(g.complete,true);assert.equal(g.stats.endFN.n,1);assert.equal(g.empirical,false);assert.equal(g.empiricalStatus,"unresolved");assert.equal(g.gates.find(v=>v.metric==="endFN").empiricalStatus,"unknown");assert.equal(g.certified,false);
});
test("queue P0: complete execution is not complete policy-by-repeat design",()=>{
 const plan=[{kind:"heterogeneousQueue",rep:0},{kind:"heterogeneousQueue",rep:1}],record=(unit,names)=>({unit,summary:names.map(policy=>({policy,N:2,loss:0,unsafe:0})),outcomes:[...new Set(names)].map(policy=>({policy,events}))});
 const r=buildQueueResults(c,[record(plan[0],["A","B","C","D"]),record(plan[1],["A","A","C","D"])],plan);
 assert.equal(r.complete,true);assert.equal(r.analysisComplete,false);
 assert.equal(r.groups.find(v=>v.key==="C").complete,true);
 assert.equal(r.groups.find(v=>v.key==="C").simultaneous.status,"incomplete_or_no_bound");
});
test("queue P0: deadline gain is an inactive dimension in actual kernel",()=>{
 const unit={kind:"queueFullP2",phase:"pilot",load:1.3,outage:true,quality:"weak",sla:.25,rep:1},f=coupledFixture(unit),p=P2_POLICIES.find(v=>v.id==="info-deadline"),xs=[.75,1.5,3].map(gain=>coupledPolicy(f,{...p,gain}));
 for(const x of xs.slice(1)){assert.deepEqual(x.metrics,xs[0].metrics);assert.deepEqual(x.events,xs[0].events);}
});
