import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-joint-safe-campaign.mjs";
import {jointSafeStudy,expandBoxes,validateJointSafe} from "../../../gui/src/automaticDecisions/jointSafeCertificate.js";
test("Eight finite controls including invalid source and transfer assumptions",()=>{for(let i=0;i<8;i++)runConfig(i,true);});
test("Deterministic replay, independent budgets and fail-closed technical prohibitions",()=>{
 const c={...config(0,true),m:10000,jcAudit:10000,safeValidationN:10000,jcEpochs:2,safeAction1:false},a=jointSafeStudy(c),b=jointSafeStudy(c);
 assert.deepEqual(a,b);for(const e of a.epochs){assert.equal(e.fit.alpha,c.alpha/2);assert.ok(e.fit.candidates.every(v=>!v.actions.includes(1)));assert.equal(e.input.validation[0].reduce((s,v)=>s+v,0),c.safeValidationN);}
});
test("TV transfer outer box, inconsistent bounds and invalid inputs",()=>{
 assert.ok(expandBoxes([[.7,.8],[.2,.3]],.1)[0][0]<=.6);
 assert.equal(expandBoxes([[.8,.9],[.8,.9]],0),null);
 for(const d of [{jcEpochs:0},{jcDrift:-.1},{jcAudit:0},{sourceBadBudget:2},{jcOperatorFailure:1.1}])assert.throws(()=>validateJointSafe({...config(0,true),...d}));
});
