import test from "node:test";
import assert from "node:assert/strict";
import {makePlan,runTask,assembleResult,runActionSync,defaultSweepValues,validateConfig} from "../../gui/src/trustEngine.js";
import {CONTROLLER,PAIR} from "../../gui/src/e1SensitivityP0.js";
import {pointKey,rankedEffects,interactionMatrix,marginalPair,advantagePoints,trustHistogram,agentTrustHistogram,isolationRows,ablationBars,panelOverview,panelExport} from "../../gui/src/e1SensitivityP1.js";
const cfg={seed:20261203,n_agents:7,n_byzantine:2,n_steps:8,attack_start_step:3,n_sensitivity_runs:2,factorial_runs_per_point:2,factorial_max_points:32,bootstrap_samples:100,minimum_evidence_steps:2,isolation_patience:2,trim_each_side:2,trust_window_steps:6};
const payload={action:"sensitivity",scenario:"collusion",config:cfg};
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test("P1: one-factor sweep varies only selected parameter; physical coordinates and legacy f retained",()=>{
 const p=makePlan({...payload,sensitivity_mode:"one_factor",sweep_factor:"isolation_threshold",sweep_values:[.1,.3,.2]});
 assert.deepEqual(p.sweep_values,[.1,.2,.3]);assert.equal(p.total,6);
 for(const t of p.tasks){assert.equal(t.c.isolation_threshold,t.index);assert.equal(t.c.n_byzantine,cfg.n_byzantine);assert.equal(t.c.trim_each_side,cfg.trim_each_side);}
 const r=assembleResult(p,p.tasks.map(t=>runTask(p,t)));
 assert.equal(pointKey(r),"sweep_value");assert.deepEqual(r.sweep_values,[.1,.2,.3]);assert.equal(r.controller_points.length,3);assert.equal(r.paired_points.length,3);
 assert.ok(r.raw_runs.every(x=>x.n_byzantine===cfg.n_byzantine));
 const legacy=runActionSync({...payload,sensitivity_mode:"one_factor",f_values:[0,1]});
 assert.deepEqual(legacy.f_values,[0,1]);assert.equal(pointKey(legacy),"n_byzantine");
 assert.throws(()=>makePlan({...payload,sweep_factor:"t2_lambda",sweep_values:[.5]}));
 assert.throws(()=>makePlan({...payload,sweep_factor:"trim_each_side",sweep_values:[1.2]}));
 assert.throws(()=>makePlan({...payload,sweep_factor:"attack_intensity_multiplier",sweep_values:[-1]}));
 const t2=validateConfig({...cfg,trust_model:"T2",t2_lambda:.9999999});
 assert.ok(defaultSweepValues(t2,"t2_lambda").includes(t2.t2_lambda));
});
test("P1: factorial rank and matrix include all 15 distinct pairs, sorted main effects",()=>{
 const d=runActionSync({...payload,sensitivity_mode:"factorial"});
 const main=rankedEffects(d,"proposed_robust","rmse_to_truth"),matrix=interactionMatrix(d,"proposed_robust","rmse_to_truth");
 assert.equal(main.length,6);assert.ok(main.every((x,i)=>!i||Math.abs(main[i-1].effect)>=Math.abs(x.effect)));
 assert.equal(matrix.cells.length,15);assert.equal(new Set(matrix.cells.map(x=>x.a+"/"+x.b)).size,15);
 assert.ok(matrix.cells.every(x=>x.contrast&&x.contrast.method==="proposed_robust"));
 assert.equal(interactionMatrix(d,CONTROLLER,"false_honest_rate").cells.length,15);
 const a=d.factors[0],b=d.factors[1],cells=marginalPair(d,a,b,PAIR,"rmse_to_truth");
 assert.equal(cells.length,4);assert.ok(cells.every(x=>x.expectedCells===8&&x.validCells===8&&x.n===16));
 for(const x of cells){
  const pp=d.paired_points.filter(p=>p["factor_"+a]===x.x&&p["factor_"+b]===x.y);
  close(x.mean,pp.reduce((s,p)=>s+p.rmse_to_truth,0)/pp.length);
 }
 const avg=(cells.filter(x=>x.x===d.factor_ranges[a][1]).reduce((s,x)=>s+x.mean,0)-cells.filter(x=>x.x===d.factor_ranges[a][0]).reduce((s,x)=>s+x.mean,0))/2;
 close(avg,d.main_effects.find(x=>x.method===PAIR&&x.metric==="rmse_to_truth"&&x.factor===a).effect);
 const exp=panelExport(d,PAIR,"rmse_to_truth",a,b,0,{trustUnit:"agent"});
 assert.equal(exp.schema,"e1-sensitivity-p1-1");assert.deepEqual(exp.advantage.map(({baseline,relative,...c})=>c),cells);assert.ok(exp.advantage.every(c=>c.baseline>0&&Math.abs(c.relative-100*c.mean/c.baseline)<1e-10));assert.equal(exp.matrix.cells.length,15);assert.equal(exp.selection.point,0);
});
test("P1: marginal estimates are not fabricated for missing cells or missing responses",()=>{
 const p=makePlan({...payload,sensitivity_mode:"factorial"});
 const d=assembleResult(p,p.tasks.slice(0,8).map(t=>runTask(p,t)));
 const a=d.factors[0],b=d.factors[1],cells=marginalPair(d,a,b,"proposed_robust","rmse_to_truth");
 assert.equal(cells.length,4);assert.ok(cells.some(x=>x.mean===null));
 assert.ok(cells.every(x=>x.low===null&&x.high===null));
 assert.equal(panelOverview(d,"proposed_robust","rmse_to_truth").significant,null);
 const full=runActionSync({...payload,sensitivity_mode:"factorial"});
 const point=full.paired_points[0];point.statistics.rmse_to_truth.mean=null;
 const c=marginalPair(full,a,b,PAIR,"rmse_to_truth").find(x=>x.x===point["factor_"+a]&&x.y===point["factor_"+b]);
 assert.equal(c.mean,null);assert.equal(c.status,"missing_cells");
});
test("P1: histogram agent-ticks equal run-weighting, run averages and missing group",()=>{
 const d=runActionSync({...payload,sensitivity_mode:"one_factor",f_values:[0,2]});
 const empty=agentTrustHistogram(d,0);assert.equal(empty.n,0);assert.equal(trustHistogram(d,0).n,0);
 const h=agentTrustHistogram(d,2),r=trustHistogram(d,2);
 assert.ok(h.n>0);assert.equal(h.n,r.n);assert.ok(h.honestAgentTicks>0&&h.badAgentTicks>0);
 close(h.bins.reduce((s,x)=>s+x.honest,0),1);close(h.bins.reduce((s,x)=>s+x.bad,0),1);
 assert.equal(r.bins.reduce((s,x)=>s+x.honest,0),r.n);
 assert.equal(r.bins.reduce((s,x)=>s+x.bad,0),r.n);
 const uneven={mode:"one_factor",shared_runs:[
  {n_byzantine:1,trust_agent_histogram:{ticks:1,honest:[1,0,0,0,0,0,0,0,0,0],bad:[1,0,0,0,0,0,0,0,0,0]}},
  {n_byzantine:1,trust_agent_histogram:{ticks:1,honest:[0,0,0,0,0,0,0,0,0,100],bad:[0,0,0,0,0,0,0,0,0,2]}}
 ]};
 const u=agentTrustHistogram(uneven,1);close(u.bins[0].honest,.5);close(u.bins[9].honest,.5);assert.equal(u.honestAgentTicks,101);
});
test("P1: ablation chart and diagnostics do not duplicate shared controller",()=>{
 const d=runActionSync({...payload,sensitivity_mode:"ablation"});
 const bars=ablationBars(d),iso=isolationRows(d),gain=advantagePoints(d);
 assert.equal(bars.length,4);assert.equal(iso.length,4);assert.equal(gain.length,4);
 assert.ok(bars.every(x=>Object.keys(x.conditional_rmse).length===4));
 assert.ok(bars.filter(x=>x.arm.startsWith("persistent")).every(x=>Object.values(x.attack_off_correct).every(y=>y===null)));
 assert.equal(panelExport(d,"proposed_robust","rmse_to_truth",undefined,undefined,bars[0].arm).ablation.length,4);
});
test("P1: observed zero effects do not generate invented scientific claims",()=>{
 const d={mode:"factorial",factors:["a","b"],configuration:{},main_effects:[{factor:"a",method:"proposed_robust",metric:"rmse_to_truth",effect:0},{factor:"b",method:"proposed_robust",metric:"rmse_to_truth",effect:0}],interaction_effects:[],paired_points:[],aggregate_points:[]};
 const out=panelOverview(d,"proposed_robust","rmse_to_truth");
 assert.deepEqual(out.leaderTies,["a","b"]);assert.ok(out.statements.some(x=>x.includes("нулевые")));assert.equal(out.validGain,0);
});
