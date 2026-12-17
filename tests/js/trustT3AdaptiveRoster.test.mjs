import test from "node:test";
import assert from "node:assert/strict";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
const agents=Array.from({length:7},(_,i)=>"a"+i);
const options={agents,contexts:["decision"],model:{horizon:100,systemRisk:.05},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:4,contextAdaptiveRoster:{size:4,memory:0},contextProfiles:{nominal:.9}},verifyEvidence:e=>({verified:true,group:e.observer}),verifyRecovery:()=>false,verifyContext:()=>true};
function frame(t,filter=()=>true,q=()=>1){return agents.flatMap(a=>agents.filter(b=>a!==b&&filter(a,b)).map(b=>({eventId:t+":"+a+":"+b,tick:t,observer:a,target:b,context:"decision",q:q(a,b),weight:1}))); }
const step=(p,t,events=frame(t))=>p.advance(events,[],[{tick:t,context:"decision",profile:"nominal"}]);
test("selection is fixed before current evidence; only delivery, not quality, changes next roster",()=>{
 const a=createT3Policy(options),b=createT3Policy(options),c=createT3Policy(options);
 const filter=(x,y)=>y!=="a0"||["a3","a4","a5","a6"].includes(x);
 const r=step(a,1,frame(1,filter)),s=step(b,1,frame(1)),v=step(c,1,frame(1,filter,()=>0));
 assert.deepEqual(r.results[0].adaptiveRoster.selected,["a1","a2","a3","a4"]);
 assert.deepEqual(r.results[0].adaptiveRoster.selected,s.results[0].adaptiveRoster.selected);
 assert.equal(r.results[0].groups,2);assert.equal(r.results[0].eligible,false);
 assert.equal(r.results[0].adaptiveRoster.telemetryObserved,4);
 const n=step(a,2),m=step(c,2);assert.deepEqual(n.results[0].adaptiveRoster.selected,["a3","a4","a5","a6"]);assert.deepEqual(n.results[0].adaptiveRoster.selected,m.results[0].adaptiveRoster.selected);assert.equal(n.results[0].adaptiveRoster.selectionTick,1);
});
test("unverified provenance and duplicate observations cannot steer future roster",()=>{
 const p=createT3Policy({...options,verifyEvidence:e=>({verified:true,group:e.observer==="a6"?"a5":e.observer})});
 const e=frame(1,(a,b)=>b==="a0"&&["a4","a5","a6"].includes(a));e.push({...e.find(x=>x.observer==="a4"),eventId:"duplicate"});
 const r=step(p,1,e);assert.equal(r.results[0].adaptiveRoster.telemetryObserved,1);
 const n=step(p,2);assert.deepEqual(n.results[0].adaptiveRoster.selected,["a5","a1","a2","a3"]);
});
test("one statistical process across changes; quarantine latch and missing gate",()=>{
 const p=createT3Policy(options);let r;
 for(let t=1;t<=50;t++)r=step(p,t);
 assert.ok(r.results.every(x=>x.eligible));assert.equal(p.totalRisk,.05);assert.equal(p.qualificationConfig.risk,.025);
 r=step(p,51,[]);assert.ok(r.results.every(x=>!x.eligible));assert.equal(r.results[0].detectorQuality,1);
 for(let t=52;t<=95;t++)r=step(p,t,frame(t,()=>true,(a,b)=>b==="a0"?0:1));
 assert.equal(r.results[0].status,"QUARANTINED");assert.equal(r.results[0].detector.tick,95);
 r=step(p,96);assert.equal(r.results[0].status,"QUARANTINED");assert.equal(p.adaptivePassport.operationalAuthorization,false);
});
test("immutable configuration, global bound and incompatible modes",()=>{
 const raw={size:4,memory:.3},p=createT3Policy({...options,policy:{...options.policy,contextAdaptiveRoster:raw}});raw.size=2;
 assert.equal(p.policy.contextAdaptiveRoster.size,4);assert.equal(p.adaptivePassport.badBound,1);
 for(const patch of [{contextAdaptiveRoster:{size:2}},{contextExpectedGroups:5},{contextStatistic:"median"},{qualificationMode:"legacy"}])assert.throws(()=>createT3Policy({...options,policy:{...options.policy,...patch}}));
 assert.throws(()=>createT3Policy({...options,model:{...options.model,maxDrift:.01}}));
});
