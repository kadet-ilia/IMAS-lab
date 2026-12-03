import test from "node:test";
import assert from "node:assert/strict";
import {RESEARCH_CATALOG,RESEARCH_EVIDENCE,researchSourceUrl} from "../../../gui/src/automaticDecisions/researchCatalog.js";
test("P2 catalog covers E2.1–50 with pinned sources and no field acceptance claim",()=>{
 assert.deepEqual(RESEARCH_CATALOG.map(r=>r.id),Array.from({length:50},(_,i)=>"E2."+(i+1)));
 assert.ok(RESEARCH_CATALOG.every(r=>r.title&&r.result&&r.status&&r.sources.length&&r.scientificAcceptance===false&&r.operationalApproval===false));
 assert.ok(RESEARCH_CATALOG.every(r=>r.sources.every(s=>researchSourceUrl(s).includes(RESEARCH_EVIDENCE.sourceRef))));
});
test("P2 E2.50 distinguishes first campaign, confirmation, and field blocker",()=>{
 const e=RESEARCH_EVIDENCE;
 assert.equal(e.first.configurations,5120);assert.equal(e.confirmation.configurations,5120);assert.equal(e.first.units,112640);assert.equal(e.confirmation.units,112640);
 assert.equal(e.first.shards,80);assert.equal(e.confirmation.shards,80);assert.notEqual(e.first.run,e.confirmation.run);assert.equal(e.scientificAcceptance,false);assert.equal(e.operationalApproval,false);
 assert.equal(e.fieldValidation,"blocked_missing_independent_native_evidence");
});
