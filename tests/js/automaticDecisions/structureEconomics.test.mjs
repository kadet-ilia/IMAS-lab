import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {centeredGain,gainRange,annuity,economicPayback} from "../../../gui/src/automaticDecisions/structureEconomics.js";
import {loss} from "../../../gui/src/automaticDecisions/extendedModel.js";
const c={...EXTRA_DEFAULTS,experiment:"regroup",groups:[1,1],u:[[.15,.15],[.85,.85]],rho:[0,0],prior:.5,c:0,structSearch:"exact",structMax:2,structBlock:80,structTest:100,structPeriod:100,structDwell:0,steps:600,delay:5,structHysteresis:0,structRiskWeight:1,structCoverageWeight:0,structDependenceWeight:0,structCostWeight:0,structReconf:1,structReconfWeight:0,structGate:"economic",structAuditBase:.5,structAuditDisagree:.75,structAuditCost:.01,structCheck:20,structEvidenceMax:100,structPaybackHorizon:100,structEconomyStableHorizon:100,structEconomyGroupCost:20,structEconomySearchCost:1,structEconomyFixedCost:1,structEconomyRiskIncrease:6,structEconomyMinNPV:0,structEconomyDrift:0,structEconomyDiscount:.995};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*(1+Math.abs(b)),a+" != "+b);
test("Centered HT: exact conditional expectation for every action and state",()=>{
 for(const p of [.05,.25,.75,1])for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let x=0;x<2;x++){
  const yes=centeredGain(c,a,b,true,x,p),no=centeredGain(c,a,b,false,null,p),r=gainRange(c,p);
  near(p*yes+(1-p)*no,loss(c,a,x)-loss(c,b,x));
  assert.ok(yes>=r.lo-1e-10&&yes<=r.hi+1e-10&&no>=r.lo-1e-10&&no<=r.hi+1e-10);
  if(a===b)assert.equal(no,0);
 }
});
test("Discounted annuity and TV drift correction",()=>{
 const a=annuity(10,1);near(a.value,10);near(a.meanOffset,4.5);
 const b=annuity(30,.99);near(b.value,(1-.99**30)/.01);
 const z={...c,structEvidenceMax:200,structCheck:20},v=Array(200).fill(0),times=v.map((_,i)=>i);
 const g=economicPayback(z,v,times,205,100,2,20,5),d=economicPayback({...z,structEconomyDrift:.01},v,times,205,100,2,20,5);
 assert.ok(g.accepted&&d.bias>0&&d.lower<=g.lower);assert.equal(d.bernstein,null);
 assert.throws(()=>economicPayback(z,v.slice(1),times.slice(1),205,100,2,20,5));
});
test("Positive economy cannot bypass the decision-risk constraint",()=>{
 const z={...c,structEvidenceMax:10000,structCheck:1000,structAuditDisagree:1,structEconomyRiskIncrease:.1},v=Array(10000).fill(-4),times=v.map((_,i)=>i);
 const g=economicPayback(z,v,times,10005,100,0,20,1);
 assert.ok(g.lowerNPV>0&&g.riskRejected&&g.rejected&&!g.accepted);
 const b=economicPayback({...z,structEconomyRiskIncrease:6},v,times,10005,100,100000,20,1);
 assert.ok(b.rejected&&!b.accepted);
});
test("Economic admission, frozen commitment and cost ledger on complete simulation",()=>{
 validateStudy("dynamics",c);const plan=studyPlan("dynamics",c),r=evaluateUnit("dynamics",c,plan[0]);
 assert.equal(plan.length,2);assert.ok(r.economics.realizations.length>0);
 for(const z of r.economics.realizations){
  assert.ok(z.complete&&z.requests===z.horizon&&z.forecastLower>0);
  const a=r.events.slice(z.start,z.endExclusive);
  assert.ok(a.every(v=>v.partition===z.to&&v.realization===z.proposal&&v.fitLast===a[0].fitLast));
  assert.ok(!r.updates.some(v=>v.t>=z.start&&v.t<z.endExclusive));
  near(z.realizedNPV,a.reduce((s,v,i)=>s+c.structEconomyDiscount**i*(v.realizedDecisionGain+v.realizedOperatingGain),0)-z.switchCost-z.searchCost-z.extraAuditCost);
 }
 for(let i=0;i<3;i++){const a=r.summary[i];near(a.loss,a.decisionLoss+(a.reconfCost+a.searchCost+a.operatingCost+a.auditCost)/c.steps);}
 for(const p of r.proposals)for(const g of p.checks)assert.ok(g.first>=p.at&&g.last<=g.t-c.delay);
});
