import test from "node:test";
import assert from "node:assert/strict";
import {trackingStudy,trackingGrid,switchingVector} from "../../../gui/src/automaticDecisions/dynamicsTrackingP2.js";
import {adaptiveStudy,auditAdaptiveP2,adaptiveGrid} from "../../../gui/src/automaticDecisions/dynamicsAdaptiveP2.js";
import {resourceDynamicsStudy,resourceDynamicsGrid} from "../../../gui/src/automaticDecisions/dynamicsResourceP2.js";
import {auditLegacy,windowFingerprint} from "../../../gui/src/automaticDecisions/dynamicsP0Audit.js";
const c={experiment:"scenarioP2",dynScenario:"step",dynCompound:true,steps:2400,delay:5,updateEvery:20,changeAt:.25,shift:1,prior:.4,drop:.05,alpha:.05,alarmAlpha:.05,family:"l1",groups:[4,4],u:[[.02,.03],[.98,.97]],rho:[.02,.02],rhoScale:1,b:4,f:2,d:.1,c:1.5,dynGateN:150,dynGateAttempts:2,dynRiskMax:1.5,dynCoverageMin:.1,dynFNMax:.2,dynFPMax:.2,dynViolationMax:.01,dynBlockSize:50,dynRecoveryWindow:100,dynWindow:150,dynP2Reps:2,seed:381726,dynPeriod:300,dynSwitchProbability:.03};
test("tracking exact MSE identity, budget, delay, deterministic zero-gain and counterexample",()=>{
 const x={target:[[.2,.3,.5],[.6,.4]],initial:[[.5,.3,.2],[.4,.6]],reps:2,gains:[0,.1,.5,1]};
 const r=trackingStudy(x);assert.equal(r.totalPerBlock,960);assert.ok(r.rows.every(v=>Math.abs(v.avgMSE-v.bias-v.variance)<1e-10));
 const z=trackingStudy({...x,budget:0});assert.ok(z.rows.every(v=>v.avgMSE===z.rows[0].avgMSE&&v.variance===0));assert.equal(r.rows[0].trace.at(-1).variance,0);
 assert.equal(trackingGrid({...x,steps:40}).rows.length,16);
 const sw=switchingVector([[.5,1],[0,.5]],[[.5,0],[1,.5]]);assert.deepEqual(sw.individualRadii,[.5,.5]);assert.ok(sw.periodRadius>1&&!sw.arbitrarySwitchingSufficient);
});
test("paired adaptation and economic guard, audit detects changed provenance or loss",()=>{
 const r=adaptiveStudy(c);assert.equal(r.units.length,4);assert.ok(r.audits.every(v=>v.valid));assert.ok(r.records.some(v=>v.alarm?.economicWithdrawal));
 const a=r.records.find(v=>v.gates.length);assert.ok(a);assert.ok(r.policies.every(v=>Math.abs(v.safeCoverage-v.coverage+v.violation)<1e-9));
 for(const mutate of [v=>v.updates[0].score+=.1,v=>v.events[0].totalLosses[0]+=.5,v=>v.events[0].actions[0]=(v.events[0].actions[0]+1)%3,v=>v.alarm.shadowTimes[0]=v.alarm.t,v=>v.gates[0].gateActions[0]=(v.gates[0].gateActions[0]+1)%3]){const bad=structuredClone(a);mutate(bad);assert.equal(auditAdaptiveP2(bad).valid,false);}
});
test("crossed recovery map does not discard unknowns",()=>{
 const r=adaptiveGrid({...c,steps:400,dynWindow:30,dynP2Reps:1,dynGateN:30,dynBlockSize:20,dynRecoveryWindow:40});
 assert.equal(r.rows.length,48);assert.ok(r.rows.every(v=>v.firstEpisodes===1&&v.lower>=0&&v.upper<=1&&v.lower<=v.upper));
});
test("exact dynamic resource model: stationary, zero budget and resource controls",()=>{
 const a=resourceDynamicsStudy(),b=resourceDynamicsStudy({...a.config,shiftP01:a.config.p01,shiftP10:a.config.p10}),z=resourceDynamicsStudy({budget:0});
 assert.ok(a.results[2].loss<=a.results[1].loss+1e-10);assert.ok(Math.abs(b.results[2].loss-b.results[1].loss)<1e-10);
 assert.ok(z.results.every(v=>v.loss===z.results[0].loss&&v.maxUnits===0));assert.ok(resourceDynamicsGrid().rows.every(v=>v.maxUnits<=v.budget));
});
test("legacy FIFO identity and within-request stage negative controls",()=>{
 const c={experiment:"adaptive",steps:4,window:2,delay:1,updateEvery:1},events=[0,1,0,1].map((x,t)=>({x,t,reveal:t+1,released:t}));
 const h=[[-2,-1],[-2,-1]],calibrationUpdates=events.map((e,t)=>{if(t){h[events[t-1].x].shift();h[events[t-1].x].push(t-1);}return {t,released:t,history:h.map(windowFingerprint)};});
 const r={events,calibrationUpdates};assert.equal(auditLegacy(c,r).status,"partial");const bad=structuredClone(r);bad.calibrationUpdates[1].history[0].hash^=1;assert.equal(auditLegacy(c,bad).status,"failed");
 const seq={experiment:"sequential",rounds:3,b:4,f:2,d:.1,c:1,waitCost:.1},e={t:0,x:1,stages:[2,1,1],terminalStage:[0,2,1],actions:[2,1,1],totalLosses:[1,.3,.2]};
 assert.equal(auditLegacy(seq,{events:[e]}).status,"partial");assert.equal(auditLegacy(seq,{events:[{...e,terminalStage:[0,2,0]}]}).status,"failed");
});
