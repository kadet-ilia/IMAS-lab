import test from "node:test";
import assert from "node:assert/strict";
import {evaluateDecisions,expectedLoss,paretoDecisions} from "../../gui/src/trustT3/decisionMetrics.js";
const tr=[{step:1,truth:.6,m:null,attack_active:0},{step:2,truth:.6,m:.6,attack_active:0},{step:3,truth:.6,m:.9,attack_active:1},{step:4,truth:.6,m:NaN,attack_active:1}];
test("warmup and operational outcomes are both retained",()=>{const r=evaluateDecisions(tr,"m",{warmup:1});assert.equal(r.full.coverage,.5);assert.equal(r.qualification.abstain,1);assert.equal(r.operational.coverage,2/3);assert.equal(r.operational.correct,1/3);assert.equal(r.operational.incorrect,1/3);assert.equal(r.operational.abstain,1/3);assert.equal(r.operational.attackCoverage,.5);});
test("null RMSE for no accepted decisions and empty warmup",()=>{const r=evaluateDecisions(tr.slice(0,1),"m");assert.equal(r.full.rmse,null);assert.equal(r.qualification.correct,null);});
test("risk and Pareto compare wrong answers and refusal separately",()=>{const a={incorrect:.1,abstain:0},b={incorrect:.02,abstain:.4},c={incorrect:.2,abstain:.5};assert.ok(expectedLoss(b,.1)<expectedLoss(a,.1));assert.ok(expectedLoss(b,.5)>expectedLoss(a,.5));assert.equal(paretoDecisions([a,b,c]).length,2);});
test("invalid traces and windows rejected",()=>{assert.throws(()=>evaluateDecisions(tr,"m",{warmup:4}));assert.throws(()=>evaluateDecisions(tr,"missing"));assert.throws(()=>expectedLoss({incorrect:.8,abstain:.5},1));});
