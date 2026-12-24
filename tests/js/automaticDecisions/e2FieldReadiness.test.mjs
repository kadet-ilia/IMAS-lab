import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {readiness} from "../../../tests/reference/e2-field-readiness.mjs";
import {externalExample} from "../../../gui/src/automaticDecisions/externalValidation.js";
import {freezeExternal} from "../../../research/E2/e2-external.mjs";
test("Missing evidence never approves field validation",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"e250-"));
 try{const r=readiness(dir,null);assert.equal(r.status,"blocked");assert.equal(r.scientificAcceptance,false);assert.equal(r.operationalApproval,false);assert.ok(r.issues.length>=8);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("Synthetic evidence, mismatched digest and path escape blocked",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"e250-"));
 try{
  const m={schema:"imas-e2-field-evidence-v1",nativeAgentObservations:true,actualLabelAvailabilityKnown:true,independentCollection:true,evidence:{}};
  const put=(k,v)=>{const b=Buffer.from(JSON.stringify(v));fs.writeFileSync(path.join(dir,k),b);m.evidence[k]={path:k,sha256:createHash("sha256").update(b).digest("hex")};};
  put("dataset",externalExample(100));put("protocol",freezeExternal({protocolId:"control",datasetId:"synthetic",purpose:"negative control",configs:[{family:"l1"}]}));
  for(const k of ["collectionRecord","labelAudit","operatorOutcomes","lossJustification","assumptionAudit","independentReview"])put(k,{description:"synthetic control fixture; not evidence"});
  const r=readiness(dir,m);assert.equal(r.status,"blocked");assert.ok(r.issues.some(v=>v.includes("operational")));assert.equal(r.scientificAcceptance,false);
  m.evidence.dataset.sha256="0".repeat(64);assert.ok(readiness(dir,m).issues.some(v=>v.includes("SHA-256 mismatch")));
  m.evidence.dataset.path="../outside";assert.equal(readiness(dir,m).status,"blocked");
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
