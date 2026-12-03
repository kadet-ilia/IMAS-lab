import test from "node:test";
import assert from "node:assert/strict";
import {runStability} from "../../../gui/src/automaticDecisions/lyapunov.js";
import {trajectoryAnalytics,decisionAnalytics,settle} from "../../../gui/src/automaticDecisions/stabilityAnalytics.js";
import {BASE,validateExt,lawsExt} from "../../../gui/src/automaticDecisions/extendedModel.js";
const c=validateExt({...BASE,groups:[2],u:[[.1],[.9]],rho:[.2],drop:0});
const target=lawsExt(c).nominal.flat(),initial=target.map(a=>a.map((v,j)=>.5*v+.5*Number(j===0)));
const run=(extra={})=>runStability({target,initial,gain:.5,steps:8,...extra});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+" != "+y);
test("P1 trace, analytic maps, zero state and pulse alignment",()=>{
 const r=run({pulse:{at:3,law:initial}}),a=trajectoryAnalytics(r);
 assert.equal(a.trace.length,9);assert.equal(a.trace[8].deltaV,null);
 assert.equal(a.trace.filter(x=>x.inputNorm>0).length,1);assert.ok(a.trace[3].inputNorm>0);
 near(a.trace[0].normalizedV,1);assert.equal(a.recoveryMap[0].cells[0].steps,0);
 assert.equal(settle(1.2,.001,.01),null);assert.equal(settle(.5,.8,.1),3);
 assert.equal(trajectoryAnalytics(run({initial:target})).trace[0].normalizedV,null);
});
test("P1 common exact law, oracle invariant, no statistical claims",()=>{
 const r=run({gain:1}),a=decisionAnalytics(r,c,{radius:.1,boxRadius:.05,checkpoints:3});
 assert.equal(a.status,"exact");near(a.mass,1);assert.equal(a.rows.length,18);
 const oracle=a.rows.filter(x=>x.method===10);for(const x of oracle){near(x.loss,oracle[0].loss);near(x.switchEq,0);}
 const last=a.rows.filter(x=>x.t===8);for(const x of last){near(x.switchEq,0);assert.equal(x.lower_tight,null);if(x.method===6){assert.ok(x.lower<=x.coverage+1e-10);near(x.violation,0);}}
 assert.equal(a.statisticalIntervals,null);assert.deepEqual(a.excluded,[8,11]);
});
test("P1 fails closed on linear domain and oversized work",()=>{
 assert.equal(decisionAnalytics(run({mode:"linear",gain:2.2}),c).status,"not_applicable_linear");
 assert.equal(decisionAnalytics(run(),{...c,groups:[50,50,50]}).status,"work_limit");
});
test("P1 no automation yields null conditional errors and margins",()=>{
 const a=decisionAnalytics(run(),{...c,c:0},{radius:2,boxRadius:1,checkpoints:2});
 for(const r of a.rows.filter(x=>x.method===6)){near(r.coverage,0);assert.equal(r.error_given_auto,null);assert.equal(r.preferenceMargin,null);assert.equal(r.riskMargin,null);}
});
