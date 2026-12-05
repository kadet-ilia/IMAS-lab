import test from "node:test";
import assert from "node:assert/strict";
import {summarizeResearchCatalog,P2_REVIEW_REQUIREMENTS} from "../../../gui/src/automaticDecisions/p2ResearchCatalog.js";
import {RESEARCH_CATALOG,RESEARCH_EVIDENCE} from "../../../gui/src/automaticDecisions/researchCatalog.js";
test("P2 historical registry has exact fifty unique stages and complete area accounting",()=>{
 const r=summarizeResearchCatalog();assert.equal(r.total,50);assert.equal(r.sources.length,9);assert.equal(Object.values(r.byArea).reduce((a,b)=>a+b,0),50);assert.equal(Object.values(r.byStatus).reduce((a,b)=>a+b,0),50);
 assert.equal(r.sourceRef,RESEARCH_EVIDENCE.sourceRef);assert.equal(r.scientificAcceptance,false);assert.equal(r.operationalApproval,false);assert.equal(r.externalFieldValidation,false);
});
test("P2 registry rejects duplicate stage, missing provenance, or forged approval",()=>{
 for(const bad of [{...RESEARCH_CATALOG[0],id:"E2.2"},{...RESEARCH_CATALOG[0],sources:[]},{...RESEARCH_CATALOG[0],sources:["../escape"]},{...RESEARCH_CATALOG[0],scientificAcceptance:true}])assert.throws(()=>summarizeResearchCatalog([bad,...RESEARCH_CATALOG.slice(1)]));
 assert.throws(()=>summarizeResearchCatalog(RESEARCH_CATALOG,{...RESEARCH_EVIDENCE,operationalApproval:true}));
 assert.equal(P2_REVIEW_REQUIREMENTS.length,6);assert.ok(P2_REVIEW_REQUIREMENTS.every(r=>r.status!=="passed"));
});
