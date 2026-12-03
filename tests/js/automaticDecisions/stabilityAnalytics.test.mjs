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
 assert.equal(a.status,"exact");near(a.mass,1);assert.equal(a.rows.length,24);
 const oracle=a.rows.filter(x=>x.method===10);for(const x of oracle){near(x.loss,oracle[0].loss);near(x.switchEq,0);}
 const last=a.rows.filter(x=>x.t===8);for(const x of last){near(x.switchEq,0);if(x.method===6){assert.ok(x.lower<=x.lower_tight+1e-10);assert.ok(x.lower_tight<=x.coverage+1e-10);near(x.violation,0);}else assert.equal(x.lower_tight,null);}
 assert.equal(a.statisticalIntervals,null);assert.deepEqual(a.excluded,[]);
});
test("P1 fails closed on linear domain and oversized work",()=>{
 assert.equal(decisionAnalytics(run({mode:"linear",gain:2.2}),c).status,"not_applicable_linear");
 assert.equal(decisionAnalytics(run(),{...c,groups:[50,50,50]}).status,"work_limit");
});
test("P1 no automation yields null conditional errors and margins",()=>{
 const a=decisionAnalytics(run(),{...c,c:0},{radius:2,boxRadius:1,checkpoints:2});
 for(const r of a.rows.filter(x=>x.method===6)){near(r.coverage,0);assert.equal(r.error_given_auto,null);assert.equal(r.preferenceMargin,null);assert.equal(r.riskMargin,null);}
});

test("P1 includes all nominal mass and keeps oracle's nominal law fixed",()=>{
 const c0=validateExt({...BASE,groups:[1],u:[[1],[1]],rho:[0],drop:0});
 const target=lawsExt(c0).nominal.flat(),initial=[[1,0],[1,0]];
 const r=runStability({target,initial,gain:1,steps:2});
 const a=decisionAnalytics(r,c0,{radius:0,boxRadius:0,checkpoints:2});
 assert.equal(a.status,"exact");assert.equal(a.rows.length,16);
 for(const m of a.methods){const x=a.rows.find(v=>v.method===m&&v.t===0);assert.ok(Number.isFinite(x.loss));}
 const oracle=a.rows.filter(x=>x.method===10);near(oracle[0].nominal,oracle[1].nominal);
 for(const x of a.rows.filter(v=>v.method===6&&v.t===2)){near(x.nominal,x.coverage);near(x.lower,x.coverage);near(x.lower_tight,x.coverage);}
});
test("P1 tightened lower bound at positive radius contains exact coverage across E2 laws",()=>{
 for(const r0 of [0,.03,.2,1,2]){
  const c0=validateExt({...BASE,groups:[2,2],u:[[.15,.25],[.85,.75]],rho:[.2,.3],drop:.3});
  const target=lawsExt(c0).nominal.flat(),initial=target.map(a=>a.map((v,j)=>.9*v+.1*Number(j===0)));
  const r=runStability({target,initial,gain:.5,steps:6});
  const a=decisionAnalytics(r,c0,{radius:r0,boxRadius:.05,checkpoints:4});
  for(const x of a.rows.filter(v=>v.method===6&&v.intervalIncluded)){assert.ok(x.lower<=x.lower_tight+1e-10);assert.ok(x.lower_tight<=x.coverage+1e-10);near(x.violation,0);}
 }
});
