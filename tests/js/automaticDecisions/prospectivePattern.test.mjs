import test from "node:test";
import assert from "node:assert/strict";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {batchPlan,batchEvaluate} from "../../../gui/src/automaticDecisions/batchStudy.js";
import {discoverRules,evaluateRules} from "../../../gui/src/automaticDecisions/patternAnalysis.js";
import {fitSymbolic,symbolicMetrics,symbolicFormula} from "../../../gui/src/automaticDecisions/symbolicPattern.js";
import {freezeProspective,finishProspective} from "../../../gui/src/automaticDecisions/prospectivePattern.js";
test("Symbolic regression recovers a known non-polynomial relationship",()=>{
 const rows=Array.from({length:120},(_,i)=>({id:i,factors:{x:(i*37%120)/120},gain:0}));
 const x=rows.slice(0,63).map(r=>r.factors.x),center=x.reduce((s,v)=>s+v,0)/x.length,scale=Math.max(...x.map(v=>Math.abs(v-center)));
 for(const r of rows)r.gain=1+2*Math.tanh((r.factors.x-center)/scale);
 const fit=fitSymbolic(rows.slice(0,90),["x"]);assert.ok(fit);
 assert.ok(symbolicMetrics(fit.model,rows.slice(90)).rmse<1e-5);
 assert.match(symbolicFormula(fit.model),/tanh/);
});
test("Categorical and numeric rules do not change after checking outcomes",()=>{
 const rows=Array.from({length:80},(_,i)=>({id:i,factors:{mode:i%2?"A":"B",x:i/80},gain:i%2?.2:-.1,reps:1,seeds:[i+1]}));
 const f=discoverRules(rows.slice(0,40),["mode","x"],{minN:5,target:.75,margin:0});
 assert.ok(f.rules.some(r=>r.conditions.some(c=>c.side==="equal"&&c.cut==="A")));
 const a=evaluateRules(f,rows.slice(40)),b=evaluateRules(f,rows.slice(40).map(r=>({...r,gain:-1})));
 assert.deepEqual(a.rules.map(r=>r.conditions),b.rules.map(r=>r.conditions));
 assert.ok(b.rules.every(r=>r.confirmation.success===0&&r.p===null));
});
test("Frozen prospective plans run the actual kernel and isolate targeted inference",()=>{
 const c={...EXTRA_DEFAULTS,groups:[1,1],u:[[.15,.2],[.85,.8]],rho:[0,0],m:100,reps:1,batchTarget:"exact",batchDesign:"lhs",batchN:40,batchWorkers:1,factor:"prior",from:.1,to:.6,factor2:"drop",from2:0,to:.8};
 const plan=batchPlan(c),records=plan.map(u=>batchEvaluate(c,u)),settings={metric:"loss",candidate:"M6",baseline:null,threshold:10,direction:"lower",margin:0,minN:3,target:.75,maxRules:5,seed:123};
 const f=freezeProspective(c,records,settings,{confirmationN:24,challengeN:6,poolN:64,seed:123456});
 assert.equal(f.freshPlan.length,24);assert.equal(f.challengePlan.length,6);
 assert.equal(new Set([...plan,...f.freshPlan,...f.challengePlan].map(u=>u.seed)).size,70);
 assert.ok(f.frozen.rules.length>0&&f.challengePoints.every(v=>v.reasons.length));
 const a=f.freshPlan.map(u=>batchEvaluate(f.freshConfig,u)),b=f.challengePlan.map(u=>batchEvaluate(f.challengeConfig,u));
 const out=finishProspective(f,a,b);assert.equal(out.confirmationCases.length,24);assert.equal(out.challengeCases.length,6);
 assert.ok(out.fresh.rules.every(v=>v.p!==null&&v.pHolm>=v.p));
 assert.ok(out.targeted.rules.every(v=>v.p===null&&v.pHolm===null));
 assert.deepEqual(out.fresh.rules.map(r=>r.conditions),f.frozen.rules.map(r=>r.conditions));
 assert.throws(()=>finishProspective(f,a.slice(1),b));assert.throws(()=>freezeProspective(c,records.slice(1),settings,{seed:7}));
});
