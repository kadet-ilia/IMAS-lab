import test from "node:test";
import assert from "node:assert/strict";
import {PUBLIC_RESEARCH_TABS,isPublicResearchTab,normalizePublicTab} from "../../gui/src/publicResearch.js";
import {METRIC_PASSPORTS,passportForStudy,auditResultMetrics} from "../../gui/src/publicMetricPassport.js";
import * as original from "../../gui/src/metricPassport.js";
test("publication allowlist rejects unpublished research and unknown tabs",()=>{
 assert.deepEqual(PUBLIC_RESEARCH_TABS,["study-uncertainty"]);
 for(const tab of ["trace","mc","sensitivity","stability","data","help2027","study-uncertainty"]) assert.equal(normalizePublicTab(tab),tab);
 for(const id of ["probgraph","petri","cascade","misinformation","unknown"]){
  assert.equal(isPublicResearchTab("study-"+id),false);
  assert.equal(normalizePublicTab("study-"+id),"trace");
  assert.throws(()=>passportForStudy(id));
  assert.throws(()=>auditResultMetrics(id,{}));
 }
});
test("published metric definitions and trust checks retain their original semantics",()=>{
 assert.deepEqual(Object.keys(METRIC_PASSPORTS),["trust","uncertainty"]);
 for(const id of ["trust","uncertainty"]){
  assert.deepEqual(passportForStudy(id),original.passportForStudy(id));
  for(const sample of [{},{rows:[{coverage:1,correctUnconditional:0.5,errorRate:0.5,accuracy:0.5}]},{summary:{message_balance:1}}]) assert.deepEqual(auditResultMetrics(id,sample),original.auditResultMetrics(id,sample));
 }
});
