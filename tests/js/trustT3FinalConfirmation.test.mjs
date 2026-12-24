import test from "node:test";
import assert from "node:assert/strict";
import {runFinalConfirmationT3,auditFinalStudyT3} from "../../research/E7/t3-final-confirmation.mjs";
test("final archive reconciles qualified and advisory outcomes, paired topology and risk; cannot certify small pilot",()=>{
 const r=runFinalConfirmationT3({runs:1,cases:["correlated"]});
 assert.equal(r.rows.length,2);assert.equal(r.audit.scientificAcceptance,false);assert.equal(r.audit.operationalAuthorization,false);
 for(const x of r.audit.summary)assert.ok(Math.abs(x.coverage+x.advisory+x.unserved-1)<1e-10);
 const bad=structuredClone(r);bad.rows[1].trace[0].accepted=true;assert.throws(()=>auditFinalStudyT3(bad));
 const duplicate=structuredClone(r);duplicate.rows[1]=duplicate.rows[0];assert.throws(()=>auditFinalStudyT3(duplicate));
});
