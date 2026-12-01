import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicPomdp} from "../../../gui/src/automaticDecisions/dynamicPomdp.js";
import {resourceActions,initialResources,resourceBlocks,resourceAllowed,advanceResources,initialMass,massSuccessors,mixtureInterval,resourceFront,evaluateResourcePolicy} from "../../../gui/src/automaticDecisions/resourcePomdp.js";
const c={...EXTRA_DEFAULTS,experiment:"pomdp",pomdpAmbiguity:"resources",pomdpHorizon:2,pomdpResourceDepth:4,pomdpControlNodes:50000,pomdpTolerance:1e-6,pomdpIntervention:false,pomdpRepeat:true,pomdpResourceBudget:4,pomdpResourceQueries:4,pomdpRegimePrior:.4,pomdpRegimeRadius:.3,pomdpRegime01:0,pomdpRegime10:0,prior:.5,b:1,f:1,d:0,c:.5,safetyRisk:.5,waitCost:0,p01:0,p10:0,transitionRadius:0,pomdpAgents:[{name:"A",u0:.1,u1:.9,availability:1,delay:1,cost:.02,radius:0}]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,JSON.stringify([a,b]));
test("Known symmetric one-step value; zero quota and zero budget force terminal risk",()=>{
 const z={...c,pomdpHorizon:1},r=dynamicPomdp(z);
 near(r.upperBound,.12);near(r.lowerBound,.12);assert.equal(r.summary.at(-1).firstAction,"A");
 for(const u of [{pomdpResourceBudget:0},{pomdpResourceQueries:0},{pomdpAgents:[{...c.pomdpAgents[0],quota:0}]}]){
  const v=dynamicPomdp({...z,...u});near(v.upperBound,.5);near(v.lowerBound,.5);near(v.summary.at(-1).queries,0);
 }
});
test("Public token refill, interval overlap, cooldown and quota are pathwise",()=>{
 const z={...c,pomdpHorizon:6,pomdpResourceBudget:5,pomdpAgents:[{...c.pomdpAgents[0],capacity:2,initialTokens:2,refill:1,units:2,cooldown:1,quota:2,busy:[[2,3]]}]},A=resourceActions(z),a=A[1];
 let r=initialResources(z,A);assert.ok(resourceAllowed(z,a,r));r=advanceResources(z,A,a,r);
 assert.equal(r.time,1);assert.equal(r.budget,3);assert.equal(r.tokens[0],1);assert.equal(r.ready[0],2);assert.ok(resourceBlocks(z,a,r).includes("cooldown"));assert.ok(resourceBlocks(z,a,r).includes("tokens"));
 r=advanceResources(z,A,A[0],r);assert.ok(resourceBlocks(z,a,r).includes("busy"));
 r=advanceResources(z,A,A[0],r);assert.ok(resourceAllowed(z,a,r));r=advanceResources(z,A,a,r);assert.ok(resourceBlocks(z,a,r).includes("quota"));assert.ok(resourceBlocks(z,a,r).includes("unitBudget"));
});
test("Waiting replenishes an initially empty resource and enables a useful query",()=>{
 const z={...c,waitCost:.01,pomdpAgents:[{...c.pomdpAgents[0],capacity:1,initialTokens:0,refill:1,initialBusy:1}]},r=dynamicPomdp(z);
 near(r.lowerBound,.14);near(r.upperBound,.14);assert.equal(r.summary.at(-1).firstAction,"Ожидание");assert.ok(r.resources.initialEligibility[0].reasons.includes("tokens"));near(r.summary.at(-1).queries,1);assert.equal(r.summary.at(-1).maxUnits,1);
});
test("Changing common regime and informative non-delivery update all four states",()=>{
 const z={...c,pomdpRegime01:.2,pomdpRegime10:.3,pomdpAgents:[{...c.pomdpAgents[0],regimeAvailability:[1,0]}]},A=resourceActions(z),a=A[1],m=initialMass(z),kids=massSuccessors(a,m);
 for(let j=0;j<2;j++)near(kids.reduce((s,k)=>s+k[j].reduce((x,y)=>x+y,0),0),1);
 near(kids[2][0][2]+kids[2][0][3],.2);near(kids[2][1][2]+kids[2][1][3],.7);
 near(kids[2][0][0]+kids[2][0][1]+kids[2][1][0]+kids[2][1][1],0);
 assert.deepEqual(mixtureInterval([[0,0,0,0],[0,0,0,0]],[0,1]),[0,1]);
});
test("Constant regime reproduces old exact latent minimax for identical action sets",()=>{
 const z={...c,pomdpHorizon:3,pomdpAgents:[{...c.pomdpAgents[0],radius:.05}]};
 const a=dynamicPomdp(z),b=dynamicPomdp({...z,pomdpAmbiguity:"latent"});
 near(a.upperBound,b.latent.minimax);near(a.lowerBound,a.upperBound);
});
test("Full-depth Pareto risk, constrained policy ledger and both endpoint risks",()=>{
 const z={...c,pomdpHorizon:3,pomdpRegime01:.15,pomdpRegime10:.2,transitionRadius:.03,pomdpResourceBudget:2,pomdpAgents:[{...c.pomdpAgents[0],radius:.05,quota:2,capacity:1,refill:1,regimeAvailability:[.9,.6]},{...c.pomdpAgents[0],name:"B",u0:.2,u1:.8,units:2,quota:1,delay:2}]};
 validateStudy("dynamics",z);const r=evaluateUnit("dynamics",z,studyPlan("dynamics",z)[0]),A=resourceActions(z),q=resourceFront(z,A,3),v=evaluateResourcePolicy(z,A,r.plans.selected);
 near(r.upperBound,q.value);near(r.lowerBound,q.value);near(v.worst,r.upperBound);assert.ok(v.maxUnits<=2&&v.maxQueries<=4&&v.maxTime<=3);
 for(const s of r.summary){near(s.loss,s.decisionLoss+s.acquisitionCost+s.waitingCost);assert.ok(s.upperRisk>=s.loss-1e-10&&s.maxUnits<=2);}
 assert.equal(summarizeStudy("dynamics",z,[r]).rows.length,4);
});
test("Bounded long horizon returns valid feasible policy and explicit gap",()=>{
 const z={...c,pomdpHorizon:30,pomdpResourceDepth:3,pomdpControlNodes:1000,pomdpRegime01:.05,pomdpRegime10:.1,pomdpAgents:[...c.pomdpAgents,{...c.pomdpAgents[0],name:"B",radius:.05,cooldown:2}]};
 const r=dynamicPomdp(z);assert.ok(r.lowerBound<=r.upperBound&&r.upperBound<=.5);assert.ok(r.resources.depth<=3);assert.equal(r.resources.fullDepth,false);
 for(let i=1;i<r.resources.history.length;i++){assert.ok(r.resources.history[i].lower>=r.resources.history[i-1].lower-1e-10);assert.ok(r.resources.history[i].upper<=r.resources.history[i-1].upper+1e-10);}
 assert.ok(r.resources.status==="budget"||r.optimalityGap<=z.pomdpTolerance);
});
test("Input constraints reject invalid tokens, overlapping calendar and out-of-band regime laws",()=>{
 for(const a of [{capacity:1,initialTokens:2},{busy:[[0,2],[1,3]]},{regimeU0:[0,1]},{units:0},{quota:-1}])assert.throws(()=>validateStudy("dynamics",{...c,pomdpAgents:[{...c.pomdpAgents[0],...a}]}));
});
