import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {VERIFICATION_MATRIX,REQUIRED_CHECKS,inspectVerification} from "../../../gui/src/automaticDecisions/verificationReport.js";
const hash=s=>createHash("sha256").update(s).digest("hex");
const wrap=v=>{const payload=JSON.stringify(v);return {payload,sha256:hash(payload)};};
const sample=()=>({schema:"imas-e2-verification-v1",commit:"a".repeat(40),scientificAcceptance:false,operationalAcceptance:false,checks:REQUIRED_CHECKS.map(id=>({id,command:"synthetic test fixture",status:"passed",exitCode:0,logSha256:"b".repeat(64),metrics:id.endsWith("-replay")?{configurations:128}:null}))});
test("Verification registry contains every stage exactly once",()=>{
 assert.deepEqual(VERIFICATION_MATRIX.map(v=>v.id),Array.from({length:16},(_,i)=>"E2."+(20+i)));
 assert.ok(VERIFICATION_MATRIX.every(v=>v.scope&&v.limit));
});
test("Complete integrity-checked report cannot assert external authenticity",async()=>{
 const r=await inspectVerification(wrap(sample()));assert.equal(r.reportedComplete,true);assert.equal(r.reportedPassed,9);assert.equal(r.integrityVerified,true);assert.equal(r.sourceAuthenticated,false);assert.equal(r.scientificAcceptance,false);
});
test("Corruption, duplicate, incomplete, forged acceptance and inconsistent status rejected",async()=>{
 const a=wrap(sample());a.payload+=" ";await assert.rejects(inspectVerification(a),/SHA-256/);
 for(const fn of [v=>v.checks.pop(),v=>v.checks[1].id=v.checks[0].id,v=>v.scientificAcceptance=true,v=>v.operationalAcceptance=true,v=>v.checks[0].exitCode=1,v=>v.checks[0].metrics.configurations=127]){
  const v=sample();fn(v);await assert.rejects(inspectVerification(wrap(v)));
 }
});
test("Failed and not-run checks remain visible without completed status",async()=>{
 const v=sample();v.checks[0].status="failed";v.checks[0].exitCode=1;v.checks[1].status="not_run";v.checks[1].exitCode=null;v.checks[1].logSha256=null;
 const r=await inspectVerification(wrap(v));assert.equal(r.reportedPassed,7);assert.equal(r.reportedComplete,false);
});
