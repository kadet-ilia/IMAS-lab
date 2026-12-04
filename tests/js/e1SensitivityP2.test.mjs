import test from "node:test";
import assert from "node:assert/strict";
import {makePlan,runTask,assembleResult,runActionSync} from "../../gui/src/trustEngine.js";
import {defaultP2Protocol,rocPr,rocPrByRun,kaplanMeier,survivalByRun,sobolEstimate,operatorDecomposition,gridSlices} from "../../gui/src/e1SensitivityP2.js";
const cfg={seed:20261204,n_agents:7,n_byzantine:2,n_steps:8,attack_start_step:3,n_sensitivity_runs:2,factorial_runs_per_point:2,factorial_max_points:32,bootstrap_samples:100,minimum_evidence_steps:2,isolation_patience:2,trim_each_side:2,trust_window_steps:6};
const factors=[{id:"n_byzantine",lo:0,hi:2},{id:"trim_each_side",lo:0,hi:2}];
const p2={factors,repeats:2,blocks:4,levels:3,bootstrap:99,scope:"proposed_robust",metric:"probability_correct",limits:{rmse:10,coverage:0,fpr:1,recall:0,halfwidth:.03}};
const base={action:"sensitivity",scenario:"collusion",config:cfg,p2};
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test("P2 grid: physical factors, seeds, provenance, scope and stratified Pareto",()=>{
 const plan=makePlan({...base,sensitivity_mode:"grid_p2"});assert.equal(plan.total,18);
 assert.equal(new Set(plan.tasks.map(t=>t.c.seed)).size,18);
 assert.deepEqual(plan.p2.levels,[[0,1,2],[0,1,2]]);
 const d=assembleResult(plan,plan.tasks.map(t=>runTask(plan,t)));
 assert.equal(d.p2.grid.length,9);assert.equal(d.raw_runs.length,72);assert.equal(d.shared_runs.length,18);
 assert.ok(d.p2.grid.every(x=>x.stats.rmse.n===2&&x.stats.coverage.n===2&&x.completed===2));
 assert.deepEqual(d.p2.paretoContextFactors,["n_byzantine"]);assert.deepEqual(d.p2.paretoDesignFactors,["trim_each_side"]);assert.equal(d.p2.robustCandidates.length,3);assert.ok(d.p2.robustCandidates.every(x=>x.contexts===3&&x.expectedContexts===3));assert.equal(d.p2.slices.response.length,6);
 for(const x of d.p2.grid.filter(x=>x.values.n_byzantine===0)){assert.equal(x.roc.auc,null);assert.equal(x.survival.n,0);assert.equal(x.stats.recall.mean,null);}
 for(const x of d.p2.grid.filter(x=>x.values.n_byzantine>0)){assert.equal(x.survival.n,2*x.values.n_byzantine);assert.equal(x.survival.events+x.survival.censored,x.survival.n);}
 const part=assembleResult(plan,plan.tasks.slice(0,3).map(t=>runTask(plan,t)));assert.ok(part.partial);assert.equal(part.p2.pareto.length,0);
 const corrupt=plan.tasks.map(t=>runTask(plan,t));corrupt[0].rows[0].seed+=1;assert.throws(()=>assembleResult(plan,corrupt),/протокол/);
});
test("P2 Morris: one coordinate changes per step; matched seeds and complete trajectories",()=>{
 const plan=makePlan({...base,sensitivity_mode:"morris_p2"});assert.equal(plan.total,24);
 for(let b=0;b<4;b++){
  const p=plan.p2.points.filter(x=>x.block===b);assert.equal(p.length,3);
  for(let i=1;i<p.length;i++)assert.equal(Object.keys(p[i].values).filter(k=>p[i].values[k]!==p[i-1].values[k]).length,1);
  assert.equal(new Set(plan.tasks.filter(t=>t.p2Point.block===b&&t.run===0).map(t=>t.c.seed)).size,1);
 }
 const d=runActionSync({...base,sensitivity_mode:"morris_p2"});
 assert.equal(d.p2.global.completedBlocks,4);assert.ok(d.p2.global.indices.every(x=>x.n===4&&Number.isFinite(x.mu_star)&&x.mu_star>=Math.abs(x.mu)-1e-12));
 const partial=assembleResult(plan,plan.tasks.slice(0,6).map(t=>runTask(plan,t)));assert.ok(partial.p2.global.indices.every(x=>x.mu_star===null));
});
test("P2 Sobol analytical oracle: additive linear and pure interaction",()=>{
 // Exhaustive independent Rademacher draws A,B. Two identical noise-free halves.
 const blocks=[];for(const a of [-1,1])for(const b of [-1,1])for(const c of [-1,1])for(const d of [-1,1]){
  const pair=x=>[x,x];blocks.push({A:pair(a+2*b),B:pair(c+2*d),x:pair(c+2*b),y:pair(a+2*d)});
 }
 const out=sobolEstimate(blocks,["x","y"]);
 near(out.indices[0].first,.2);near(out.indices[1].first,.8);
 // covariance sample denominator n-1; Jansen numerator denominator n.
 near(out.indices[0].total,.2*15/16);near(out.indices[1].total,.8*15/16);
 const inter=[];for(const a of [-1,1])for(const b of [-1,1])for(const c of [-1,1])for(const d of [-1,1]){
  const pair=x=>[x,x];inter.push({A:pair(a*b),B:pair(c*d),x:pair(c*b),y:pair(a*d)});
 }
 const r=sobolEstimate(inter,["x","y"]);near(r.indices[0].first,0);near(r.indices[1].first,0);near(r.indices[0].total,15/16);near(r.indices[1].total,15/16);
 const z=sobolEstimate([{A:[1,1],B:[1,1],x:[1,1]},{A:[1,1],B:[1,1],x:[1,1]}],["x"]);assert.equal(z.indices[0].total,null);
});
test("P2 Sobol simulated plans: independent replicate halves, hybrids and no partial indices",()=>{
 const plan=makePlan({...base,sensitivity_mode:"sobol_p2"});assert.equal(plan.total,32);
 assert.equal(new Set(plan.tasks.map(t=>t.c.seed)).size,32);
 for(let i=0;i<4;i++){const pts=plan.p2.points.filter(p=>p.block===i),a=pts[0].values,b=pts[1].values;for(const h of pts.slice(2))for(const k of Object.keys(a))assert.equal(h.values[k],k===h.role?b[k]:a[k]);}
 const d=runActionSync({...base,sensitivity_mode:"sobol_p2"});assert.equal(d.p2.global.completedBlocks,4);
 assert.equal(d.p2.global.raw_blocks.length,4);assert.equal(d.p2.global.indices.length,2);
 assert.throws(()=>makePlan({...base,sensitivity_mode:"sobol_p2",p2:{...p2,repeats:3}}),/чётное/);
 const part=assembleResult(plan,plan.tasks.slice(0,8).map(t=>runTask(plan,t)));assert.ok(part.p2.global.indices.every(x=>x.first===null&&x.total===null));
});
test("P2 ROC/PR and survival exact counterexamples",()=>{
 const h=Array(10).fill(0),b=Array(10).fill(0);h[9]=10;b[0]=10;
 const r=rocPr([{honest:h,bad:b}]);near(r.auc,1);near(r.ap,1);
 near(rocPr([{honest:b,bad:h}]).auc,0);near(rocPr([{honest:h,bad:h}]).auc,.5);
 assert.equal(rocPr([{honest:h,bad:Array(10).fill(0)}]).auc,null);
 const rec=(time,event)=>({attack_opportunity_step:1,detected:event,delay_steps:event?time:null,observation_steps:event?5:time});
 const a=[rec(1,true),rec(1,false),rec(3,true),rec(4,false)],km=kaplanMeier(a);
 assert.equal(km.curve[0].atRisk,4);near(km.curve[0].survival,.75);near(km.curve[1].survival,.375);assert.equal(km.median,3);
 const sr=survivalByRun(Array.from({length:10},()=>({detection_records:a})),99,123);
 assert.equal(sr.tau,1);near(sr.rmst,1);assert.equal(sr.bootstrapValid,99);
 const roc=rocPrByRun(Array.from({length:10},()=>({trust_agent_histogram:{honest:h,bad:b}})),99,123);near(roc.auc_low,1);near(roc.auc_high,1);assert.equal(roc.bootstrapValid,99);
});
test("P2 operator decomposition analytical identity",()=>{
 const a=["arithmetic_mean","trust_weighted_mean","trimmed_unweighted","proposed_robust"].map((method,i)=>({design_index:0,run:0,method,rmse_to_truth:[1,.8,.6,.3][i]}));
 const r=operatorDecomposition(a);near(r.weight_without_trim.mean,.2);near(r.weight_with_trim.mean,.3);near(r.trim_without_weight.mean,.4);near(r.trim_with_weight.mean,.5);near(r.interaction.mean,.1);near(r.total.mean,.7);
});
test("P2 independent control rejects same seed, partial results and invalid protocol",()=>{
 const opts={...p2,discoverySeed:cfg.seed-1,candidates:[{n_byzantine:2,trim_each_side:2}]};
 const plan=makePlan({...base,sensitivity_mode:"confirm_p2",p2:opts});assert.equal(plan.total,2);
 const partial=assembleResult(plan,[runTask(plan,plan.tasks[0])]);assert.equal(partial.p2.acceptance.confirmed.length,0);
 const full=runActionSync({...base,sensitivity_mode:"confirm_p2",p2:opts});assert.equal(full.p2.acceptance.status,"evaluated");assert.equal(full.p2.acceptance.confirmedAttacked.length,1);
 const stringent=runActionSync({...base,sensitivity_mode:"confirm_p2",p2:{...opts,limits:{...p2.limits,fpr:0,recall:1}}});assert.equal(stringent.p2.acceptance.confirmed.length,0);
 assert.throws(()=>makePlan({...base,sensitivity_mode:"confirm_p2",p2:{...opts,discoverySeed:cfg.seed}}),/seed/);
 assert.throws(()=>makePlan({...base,sensitivity_mode:"grid_p2",p2:{...p2,factors:[factors[0],{id:"trim_each_side",lo:0,hi:5}]}}),/границы/);
 assert.throws(()=>makePlan({...base,sensitivity_mode:"grid_p2",p2:{...p2,typo:1}}),/поле/);
 assert.equal(defaultP2Protocol(cfg,"confirm_p2").discoverySeed,null);
});

test("P2 multi-level slices: nonuniform grid second divided difference; no interpolation",()=>{
 const factors=[{id:"x"},{id:"y"}],levels=[[0,1,3],[0,2]],grid=levels[0].flatMap(x=>levels[1].map(y=>({index:x*10+y,values:{x,y},stats:{response:{mean:x*x+y,n:4}}})));
 const slices=gridSlices(grid,factors,levels,"response");const a=slices.find(x=>x.factor==="x"&&x.fixed===0);near(a.curvature[0].value,2);near(a.slopes[0].value,1);near(a.slopes[1].value,4);
 grid.find(x=>x.values.x===1&&x.values.y===0).stats.response.mean=null;assert.equal(gridSlices(grid,factors,levels,"response").find(x=>x.factor==="x"&&x.fixed===0).curvature[0].value,null);
});
