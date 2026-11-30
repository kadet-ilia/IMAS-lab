import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {dynamicPomdp,fixedScenarioMinimax} from "../../../gui/src/automaticDecisions/dynamicPomdp.js";
const c={...EXTRA_DEFAULTS,pomdpAmbiguity:"fixed",pomdpHorizon:2,pomdpAgents:[{name:"A",u0:.1,u1:.9,availability:1,delay:1,cost:.01,radius:.05},{name:"B",u0:.2,u1:.8,availability:.9,delay:1,cost:.02,radius:.05}],p01:.04,p10:.05,transitionRadius:.03,safetyRisk:2,prior:.5,c:1.5};
test("Fixed scenario minimax is between nominal and rectangular bounds",()=>{
 const v=dynamicPomdp(c),s=v.fixedScenario;assert.ok(s.minimax>=v.lowerBound-1e-9&&s.minimax<=v.upperBound+1e-9);assert.equal(s.scenarioLosses.length,3);assert.ok(s.frontier.every(a=>a.length===3));assert.deepEqual(s,fixedScenarioMinimax(c));
});
test("Zero radius reduces to nominal DP and degenerate Pareto frontier",()=>{
 const v=dynamicPomdp({...c,transitionRadius:0,pomdpAgents:c.pomdpAgents.map(a=>({...a,radius:0}))});
 assert.ok(Math.abs(v.fixedScenario.minimax-v.lowerBound)<1e-9);assert.ok(Math.abs(v.fixedScenario.minimax-v.upperBound)<1e-9);
});
test("Finite exact search does not silently truncate unsupported configurations",()=>assert.throws(()=>fixedScenarioMinimax({...c,pomdpHorizon:4})));
