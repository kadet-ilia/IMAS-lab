import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS,validateStudy,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicPomdp} from "../../../gui/src/automaticDecisions/dynamicPomdp.js";
import {controlActions,controlParameterBox,controlledFinite,exactRectangle,gridUpper,nominalLower,evaluateControlled,controlWorst,intervalPredict,intervalPosterior} from "../../../gui/src/automaticDecisions/controlledPomdp.js";
const c={...EXTRA_DEFAULTS,experiment:"pomdp",pomdpAmbiguity:"controlled",pomdpControlMode:"continuous",pomdpHorizon:1,pomdpGrid:20,pomdpGridRefine:2,pomdpControlNodes:50000,pomdpBoxes:32,pomdpRefinements:2,pomdpTolerance:1e-6,pomdpIntervention:true,pomdpControlP01:0,pomdpControlP10:1,pomdpControlRadius:0,pomdpControlCost:.05,pomdpControlDelay:1,prior:.5,b:1,f:1,d:0,c:.5,safetyRisk:.5,waitCost:0,p01:0,p10:0,transitionRadius:0,pomdpAgents:[{name:"A",u0:.1,u1:.9,availability:1,delay:1,cost:.02,radius:0}]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,JSON.stringify([a,b]));
test("Action-dependent intervention: analytic one-step optimum",()=>{
 const r=dynamicPomdp(c);near(r.lowerBound,.05);near(r.upperBound,.05);assert.equal(r.summary.at(-1).firstAction,"Сдерживание");near(r.summary.at(-1).controls,1);near(r.summary.at(-1).decisionLoss,0);
 const z=dynamicPomdp({...c,pomdpIntervention:false});near(z.lowerBound,.12);near(z.upperBound,.12);
});
test("Query-specific transition changes decision even without informative measurement",()=>{
 const a={...c.pomdpAgents[0],u0:.5,u1:.5,availability:0,p01:0,p10:1,cost:.01};
 const r=dynamicPomdp({...c,pomdpIntervention:false,pomdpAgents:[a]});near(r.upperBound,.01);assert.equal(r.summary.at(-1).firstAction,"A");near(r.summary.at(-1).queries,1);
});
test("Interval propagation and posterior enclose fixed laws",()=>{
 const I=[.1,.7],A=[.02,.25],B=[.1,.4],R=intervalPredict(I,A,B,4);
 for(const p of I.concat(.4))for(const a of A.concat(.12))for(const b of B.concat(.2)){let q=p;for(let i=0;i<4;i++)q=(1-q)*a+q*(1-b);assert.ok(q>=R[0]-1e-12&&q<=R[1]+1e-12);}
 const U=[.1,.3],V=[.7,.9],S=intervalPosterior(R,U,V);
 for(const p of R)for(const u of U)for(const v of V){const q=p*v/((1-p)*u+p*v);assert.ok(q>=S[0]-1e-12&&q<=S[1]+1e-12);}
});
test("Exact envelope, finite-scenario and continuous box bounds remain nested",()=>{
 const z={...c,pomdpHorizon:2,pomdpControlRadius:.1,transitionRadius:.05,pomdpAgents:[{...c.pomdpAgents[0],radius:.05}]},r=dynamicPomdp(z),A=controlActions(z),box=controlParameterBox(A),nom=r.controlled.nominalVector,stress=r.controlled.stressVector;
 const q=controlledFinite(z,A,[nom,stress]),rect=exactRectangle(z,A);
 assert.ok(q.value<=rect.value+1e-8&&r.lowerBound<=r.upperBound+1e-8);
 const w=controlWorst(z,A,q.plan,box);assert.ok(w.lower<=w.upper+1e-8);
 for(let i=0;i<=10;i++){const theta=box.map(([a,b],j)=>a+(b-a)*((i+j)%11)/10);assert.ok(evaluateControlled(z,A,q.plan,theta).loss<=w.upper+1e-8);assert.ok(evaluateControlled(z,A,r.plans.selected,theta).loss<=r.upperBound+1e-8);}
 const g=gridUpper(z,A,20);assert.ok(g.upper>=rect.value-1e-8);
});
test("Thirty-tick DP, exact evaluation and monotone refinement",()=>{
 const z={...c,pomdpHorizon:30,pomdpControlP10:.2,pomdpControlCost:.015,pomdpRepeat:true,p01:.02,p10:.04,transitionRadius:.01,pomdpControlRadius:.01,pomdpGrid:8,pomdpGridRefine:2,pomdpControlMode:"rectangle",pomdpAgents:[{...c.pomdpAgents[0],radius:.02}]};
 validateStudy("dynamics",z);const r=evaluateUnit("dynamics",z,studyPlan("dynamics",z)[0]);
 assert.ok(r.states>30&&r.lowerBound<=r.upperBound+1e-8);assert.ok(r.controlled.rectangleExact===null);
 for(const v of r.summary){near(v.loss,v.decisionLoss+v.acquisitionCost+v.waitingCost);assert.ok(v.delay<=30+1e-8&&v.loss<=v.upperRisk+1e-8&&v.stressLoss<=v.upperRisk+1e-8);}
 for(let i=1;i<r.controlled.history.length;i++){assert.ok(r.controlled.history[i].lower>=r.controlled.history[i-1].lower-1e-8);assert.ok(r.controlled.history[i].upper<=r.controlled.history[i-1].upper+1e-8);}
 assert.equal(summarizeStudy("dynamics",z,[r]).rows.length,r.summary.length);
});
test("Node limits return bounded fallback rather than false optimum",()=>{
 const z={...c,pomdpHorizon:30,pomdpRepeat:false,pomdpControlNodes:1000,pomdpGrid:80,pomdpGridRefine:1,pomdpAgents:Array.from({length:6},(_,i)=>({...c.pomdpAgents[0],name:"A"+i,radius:.1})),transitionRadius:.1,pomdpControlRadius:.1};
 const r=dynamicPomdp(z);assert.ok(r.lowerBound<=r.upperBound&&r.upperBound<=c.c+1e-8);assert.ok(r.controlled.history.some(v=>v.upperBudget||v.lowerBudget));assert.ok(r.controlled.status==="budget"||r.optimalityGap<=z.pomdpTolerance);
});
test("Invalid transition fields and horizon rejected",()=>{
 assert.throws(()=>validateStudy("dynamics",{...c,pomdpHorizon:31}));assert.throws(()=>validateStudy("dynamics",{...c,pomdpAgents:[{...c.pomdpAgents[0],p10:2}]}));
});
