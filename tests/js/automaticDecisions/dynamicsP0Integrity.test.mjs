import test from "node:test";
import assert from "node:assert/strict";
import {auditP2,windowFingerprint,parameterManifest,verifiedLedger} from "../../../gui/src/automaticDecisions/dynamicsP0Audit.js";
import {evaluateDynamicsP2,dynamicsP2Plan,scientificProtocol} from "../../../gui/src/automaticDecisions/dynamicsP2.js";
import {buildDynamics} from "../../../gui/src/automaticDecisions/dynamicsResults.js";
const c={experiment:"scenarioP2",dynScenario:"step",dynCompound:false,steps:100,delay:5,updateEvery:10,changeAt:.3,shift:.8,prior:.3,drop:.2,alpha:.05,alarmAlpha:.05,seed:1234,family:"l1",groups:[2],u:[[.1],[.9]],rho:[.2],rhoScale:1,b:4,f:2,d:.1,c:.8,dynRiskMax:.8,dynCoverageMin:.3,dynFNMax:.1,dynFPMax:.1,dynWindow:10,dynP2Reps:1,dynGateN:20,dynGateAttempts:2,dynBlockSize:20,dynRecoveryWindow:40,dynViolationMax:.01};
const plan=dynamicsP2Plan(c),fresh=()=>plan.map(u=>evaluateDynamicsP2(c,u));
test("P2 exact FIFO fingerprint and causal replay, independent of policy acceptance",()=>{
 const r=fresh(),d=buildDynamics(c,r,plan);
 assert.equal(auditP2(c,r[0]).status,"verified");
 assert.ok(d.ledgerChecks.every(v=>verifiedLedger(v)));
 assert.equal(scientificProtocol(r,plan,.05,d).integrity,true);
 assert.equal(d.verifiedPolicies.every(p=>p.verified),true);
 assert.notDeepEqual(windowFingerprint([-2,-1]),windowFingerprint([-1,-2]));
});
test("negative controls: future fit, missing provenance, altered released count, oracle and FN",()=>{
 for(const [mutate,status] of [
  [r=>r.updates[0].fitLast=0,"failed"],
  [r=>delete r.updates[0].fitInput,"partial"],
  [r=>r.events[5].released=0,"failed"],
  [r=>r.events[0].riskViolation[0]=1-r.events[0].riskViolation[0],"failed"],
  [r=>r.updates[0].fitInput[0].uniform.hash^=1,"failed"]
 ]){
  const r=fresh();mutate(r[0]);assert.equal(auditP2(c,r[0]).status,status);
  const d=buildDynamics(c,r,plan);assert.equal(scientificProtocol(r,plan,.05,d).integrity,false);
  assert.ok(d.verifiedPolicies.filter(p=>p.shift===0).every(p=>!p.verified&&p.loss===null));
 }
 const r=fresh();r[0].summary[0].fn=(r[0].summary[0].fn+.5)%1;
 const d=buildDynamics(c,r,plan);assert.equal(d.ledgerChecks[0].classificationOK,false);
});
test("legacy four criteria cannot silently certify the fifth",()=>{
 const cfg={experiment:"adaptive",steps:4,delay:1,shift:1,dynBlockSize:2,dynRecoveryWindow:2,dynRiskMax:1,dynCoverageMin:1,dynFNMax:0,dynFPMax:0};
 const r={unit:{kind:"adaptive",rep:0},switchAt:2,summary:[{policy:"A",coverage:1,loss:.5,miss:0,false:0}],events:[0,1,0,1].map((x,t)=>({t,x,actions:[x],totalLosses:[.5],reveal:t+1,released:t})),trace:[]};
 const d=buildDynamics(cfg,[r],[r.unit]);assert.equal(d.recoveries[0].status,"observed");assert.equal(d.recoveries[0].fiveCriteriaStatus,"unavailable");assert.equal(d.ledgerChecks[0].causalityStatus,"partial");
});
test("P2 parameter activity is conditional and legacy is unreviewed",()=>{
 assert.ok(parameterManifest(c).inactive.includes("dynPeriod"));
 assert.ok(parameterManifest({...c,dynScenario:"periodic"}).active.includes("dynPeriod"));
 assert.ok(parameterManifest(c).analysisOnly.includes("dynViolationMax"));
 assert.equal(parameterManifest({experiment:"adaptive"}).status,"partial");
});

test("real withdrawal, fresh gate and re-admission plus failed-gate exhaustion",()=>{
 const base={...c,steps:2400,delay:5,updateEvery:20,changeAt:.2,shift:1,prior:.5,drop:0,alpha:.4,alarmAlpha:.5,groups:[4],u:[[.02],[.99]],rho:[0],dynWindow:120,dynGateN:30,dynRiskMax:10,dynCoverageMin:0,dynFNMax:1,dynFPMax:1,c:1};
 for(const limit of [10,0]){
  const cfg={...base,dynRiskMax:limit},r=evaluateDynamicsP2(cfg,dynamicsP2Plan(cfg)[1]);
  assert.ok(r.alarms.length>0&&r.gates.length>0);
  assert.equal(auditP2(cfg,r).status,"verified");
  assert.equal(r.transitions.at(-1).phase,limit===10?"admitted":"exhausted");
  const bad=structuredClone(r);bad.gates[0].times[0]=bad.gates[0].fitAt;
  assert.equal(auditP2(cfg,bad).status,"failed");
  const revoked=structuredClone(r);revoked.events[revoked.transitions[0].t].actions[3]=0;
  assert.equal(auditP2(cfg,revoked).status,"failed");
 }
});
test("exact VOI expectation does not turn its Monte Carlo convergence trace into a transient process",()=>{
 const cfg={experiment:"robustVOI",prior:.3,steps:100},r={unit:{kind:"robustVOI",rep:0},summary:[{policy:"A",coverage:1,loss:.5,miss:0,false:0}],trace:[{t:100,activeLoss:.5}]};
 const d=buildDynamics(cfg,[r],[r.unit]);assert.equal(d.traceScope,"monte_carlo_convergence_requests_not_temporal_dynamics");assert.equal(d.rows[0].cumulativeLoss,null);assert.equal(d.verifiedPolicies[0].verified,null);
});

test("holdout action ledger must reconcile with the reported gate metrics",()=>{
 const cfg={...c,steps:2400,delay:5,updateEvery:20,changeAt:.2,shift:1,prior:.5,drop:0,alpha:.4,alarmAlpha:.5,groups:[4],u:[[.02],[.99]],rho:[0],dynWindow:120,dynGateN:30,dynRiskMax:10,dynCoverageMin:0,dynFNMax:1,dynFPMax:1,c:1};
 const r=evaluateDynamicsP2(cfg,dynamicsP2Plan(cfg)[1]);assert.ok(r.gates.length>0);
 assert.equal(auditP2(cfg,r).status,"verified");
 const bad=structuredClone(r);bad.gates[0].gateActions[0]=(bad.gates[0].gateActions[0]+1)%3;
 assert.equal(auditP2(cfg,bad).status,"failed");
 const old=structuredClone(r);delete old.gates[0].gateActions;assert.equal(auditP2(cfg,old).status,"partial");
});
