import test from "node:test";
import assert from "node:assert/strict";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
import {requiredDeliveryT3,adaptiveRosterConfigT3,selectAdaptiveRosterT3} from "../../gui/src/trustT3/adaptiveRoster.js";
import {rollingConfigT3,createRollingT3,stepRollingT3,rollingReachabilityT3} from "../../gui/src/trustT3/rollingQualification.js";
import {sequentialConfig} from "../../gui/src/trustT3/sequential.js";
const agents=Array.from({length:7},(_,i)=>"a"+i);
const c={agents,contexts:["decision"],model:{horizon:100,systemRisk:.05},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:6,contextAdaptiveRoster:{size:6,sizes:[3,4,6],memory:0},contextProfiles:{nominal:.9},qualificationRollingWindow:32},verifyEvidence:e=>({verified:true,group:e.observer}),verifyRecovery:()=>false,verifyContext:()=>true};
function frame(t,filter=()=>true,q=()=>1){return agents.flatMap(a=>agents.filter(b=>a!==b&&filter(a,b)).map(b=>({eventId:t+":"+a+":"+b,tick:t,observer:a,target:b,context:"decision",q:q(a,b),weight:1}))); }
const step=(p,t,events=frame(t))=>p.advance(events,[],[{tick:t,context:"decision",profile:"nominal"}]);
test("variable size is predictable and attenuates context baseline without risk reset",()=>{
 const p=createT3Policy(c),filter=(a,b)=>b!=="a0"||["a1","a2","a3"].includes(a);
 const a=step(p,1,frame(1,filter)),b=step(p,2,frame(2,filter));
 assert.equal(a.results[0].adaptiveRoster.size,3); // initial scores .5 favor smallest worst-case slack
 assert.equal(b.results[0].adaptiveRoster.size,3);assert.ok(Math.abs(b.results[0].detector.baseline-.6)<1e-12);
 const d=step(p,3),e=step(p,4);assert.equal(d.results[0].adaptiveRoster.size,3);assert.equal(e.results[0].adaptiveRoster.size,6);assert.ok(Math.abs(e.results[0].detector.baseline-.75)<1e-12);assert.equal(e.results[0].detector.tick,4);assert.equal(p.totalRisk,.05);assert.equal(p.qualificationConfig.maxEpisodes,100);
});
test("structural count agrees with strict majority and full design fault bound",()=>{
 assert.equal(requiredDeliveryT3(13,4),11);assert.equal(requiredDeliveryT3(20,4),15);assert.equal(requiredDeliveryT3(9,4),9);
 const raw={size:6,sizes:[3,6],memory:0},d=adaptiveRosterConfigT3(agents,raw,1);raw.sizes[0]=1;assert.deepEqual(d.sizes,[3,6]);assert.equal(selectAdaptiveRosterT3(d,"a0",new Map(agents.slice(1).map(a=>[a,1]))).length,6);
 assert.throws(()=>adaptiveRosterConfigT3(agents,{size:6,sizes:[2,6]},1));
});
test("rolling lower bound excludes missing observations and recovers without restart budget renewal",()=>{
 const r=rollingConfigT3(sequentialConfig({horizon:120,agents:7,risk:.025}),32);let s=createRollingT3(r);
 assert.equal(rollingReachabilityT3(r,[],5).possible,false);
 for(let t=1;t<=40;t++)s=stepRollingT3(s,1,r);
 assert.ok(s.certificate);s=stepRollingT3(s,null,r);assert.equal(s.certificate,null);
 for(let t=42;t<=72;t++)s=stepRollingT3(s,0,r);
 assert.equal(s.certificate,null);for(let t=73;t<=110;t++)s=stepRollingT3(s,1,r);
 assert.ok(s.certificate);assert.equal(r.config.delta,.025/(7*120));
});
test("variable policy denies unknown context and never releases quarantine by rolling qualification",()=>{
 const p=createT3Policy(c);let r;
 for(let t=1;t<=40;t++)r=step(p,t);
 assert.ok(r.results.every(x=>x.eligible));r=p.advance(frame(41),[],[]);assert.ok(r.results.every(x=>!x.eligible));
 for(let t=42;t<=90;t++)r=step(p,t,frame(t,()=>true,(a,b)=>b==="a0"?0:1));
 assert.equal(r.results[0].status,"QUARANTINED");r=step(p,91);assert.equal(r.results[0].status,"QUARANTINED");
});

test("recovery waits for sustained all-peer delivery and excludes trigger tick",()=>{
 const p=createT3Policy({...c,policy:{...c.policy,qualificationRollingWindow:undefined,qualificationRevocationPatience:3,qualificationRestartAfterGood:true,qualificationRestartUnqualified:true,qualificationRestartGoodTicks:3,qualificationRestartDeliveryFloor:.7}});
 let r;
 for(let t=1;t<=25;t++)r=step(p,t);
 for(let t=26;t<=30;t++)r=step(p,t,[]);
 assert.equal(r.results[0].qualificationWaitingRestart,true);
 for(let t=31;t<=50;t++)r=step(p,t,frame(t,(a,b)=>b!=="a0"||["a1","a2","a3"].includes(a)));
 assert.equal(r.results[0].adaptiveRoster.restartGate,false);assert.equal(r.results[0].qualificationEpisode,1);assert.equal(r.results[0].eligible,false);
 for(let t=51;t<=53;t++)r=step(p,t);
 assert.equal(r.results[0].qualificationEpisode,2);assert.equal(r.results[0].admissionLower,0);assert.equal(r.results[0].eligible,false);
 assert.equal(p.qualificationConfig.maxEpisodes,2);assert.equal(p.totalRisk,.05);
 for(let t=54;t<=85;t++)r=step(p,t);
 assert.equal(r.results[0].eligible,true);
});
