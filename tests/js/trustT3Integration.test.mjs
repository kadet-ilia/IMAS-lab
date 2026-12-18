import test from "node:test";
import assert from "node:assert/strict";
import {createT3SimulationController} from "../../gui/src/trustT3/simulation.js";
import {simulateRun,simulateT3Run} from "../../gui/src/trustEngine.js";
const frame=(n,q=.92)=>({values:Array(n).fill(.6),available:Array(n).fill(true),evidence:Array.from({length:n},()=>Array(n).fill(q))});
test("T3 decisions use preceding tick, not current evidence",()=>{
 const c=createT3SimulationController({n:5,horizon:100,badBound:1,policy:{qualificationWindow:40,qualificationStride:40}});
 let r;for(let i=1;i<=40;i++)r=c.advance(frame(5));assert.equal(r.full.available,false);assert.ok(r.post.every(x=>x.eligible));
 r=c.advance(frame(5,.1));assert.equal(r.full.available,true);assert.ok(r.post.every(x=>!x.eligible));
 r=c.advance(frame(5));assert.equal(r.full.available,false);
});
test("malformed evidence cannot commit a tick",()=>{
 const c=createT3SimulationController({n:5,horizon:100,badBound:1});const f=frame(5);f.evidence[0][1]=2;
 assert.throws(()=>c.advance(f));assert.equal(c.tick,0);
});
test("explicit design bound and missing data",()=>{
 assert.throws(()=>createT3SimulationController({n:5,horizon:100}));const c=createT3SimulationController({n:5,horizon:100,badBound:1});const f=frame(5);f.evidence=f.evidence.map(r=>r.map(()=>NaN));assert.equal(c.advance(f).full.available,false);
});
const config={n_agents:21,n_byzantine:4,n_steps:100,n_runs:1,trim_each_side:2,attack_start_step:11,correctness_tolerance:.1,paired_exogenous_events:true};
test("T3 E1 bridge exposes distinct schema and valid metrics",()=>{
 const r=simulateT3Run(config,"on_off",0,0,{badBound:4});
 assert.equal(r.rows.length,3);assert.equal(r.trajectory.length,100);assert.equal(r.passport.decision_timing,"pre_evidence");
 assert.ok(r.rows.every(x=>x.decision_coverage>=x.probability_correct&&x.decision_coverage<=1));
 assert.equal(r.trajectory[0].m5_full,null);assert.equal(r.passport.faultBound,4);
});
test("T3 not silently selected by legacy schema and rejects dynamic identities",()=>{
 assert.throws(()=>simulateRun({...config,trust_model:"T3"},"on_off"));
 assert.throws(()=>simulateT3Run({...config,n_sybil_agents:1},"on_off",0,0,{badBound:4}));
});
