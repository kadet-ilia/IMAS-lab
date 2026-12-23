import test from "node:test";
import assert from "node:assert/strict";
import {auditHybridRosterT3} from "../../gui/src/trustT3/rosterStudyAudit.js";
function fixture(){
 const arms=[{id:"global",fraction:1,patience:3},{id:"hybrid65",fraction:.65,patience:10}],rows=[];
 for(let run=0;run<2;run++)for(const a of arms){
  const global=a.id==="global",expected=global?20:13,coverage=global?.5:.8,correct=global?.49:.7;
  rows.push({n:21,loss:.1,run,arm:a.id,f:4,rosterSize:expected,missingPatience:a.patience,metrics:{method:"m5_full",run,decision_coverage:coverage,probability_correct:correct,detection_rate:1,false_honest_count:0},phases:[[1,40],[41,100],[101,160]].map(([from,to])=>({from,to,coverage,correct})),passport:{version:"t3-e1-0.13.0",seed:1,runIndex:run,faultBound:4,groupFaultBound:4,actualFaultCountOffline:4,model:{horizon:160},qualification:{missingRevocationPatience:a.patience},contextDetector:{statistic:"sparseMean",expectedGroups:expected},...(global?{}:{localRoster:{size:13,mode:"hybrid"}})}});
 }
 return {seed:1,runs:2,sizes:[21],losses:[.1],horizon:160,arms,rows};
}
test("paired archive retains non-dominated tradeoffs and does not approve operation",()=>{const r=auditHybridRosterT3(fixture());assert.deepEqual(r.scenarios[0].decisionPareto,["global","hybrid65"]);assert.equal(r.operationalAuthorization,false);assert.ok(r.scenarios[0].alternatives[0].loss<r.scenarios[0].alternatives[1].loss);});
test("duplicate or missing realization fails closed",()=>{const a=fixture();a.rows[1]=a.rows[0];assert.throws(()=>auditHybridRosterT3(a));const b=fixture();b.rows.pop();assert.throws(()=>auditHybridRosterT3(b));});
test("tampered roster or phase outcomes cannot produce a frontier",()=>{const a=fixture();a.rows[0].passport.groupFaultBound=3;assert.throws(()=>auditHybridRosterT3(a));const b=fixture();b.rows[1].phases[1].coverage=.9;assert.throws(()=>auditHybridRosterT3(b));});
