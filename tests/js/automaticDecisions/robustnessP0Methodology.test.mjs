import test from "node:test";
import assert from "node:assert/strict";
import {criterionStatus,criterionEvidence,summarizeCriterionEvidence,assertPlannedRecords,aggregateCertificateScope,cubeBoundary,CRITERIA} from "../../../gui/src/automaticDecisions/robustnessMethodology.js";
import {criteria,tvBounds,robustnessSummary} from "../../../gui/src/automaticDecisions/robustnessResults.js";
import {pointCriteria,paretoAt} from "../../../gui/src/automaticDecisions/robustnessAnalytics.js";
import {radiusBracket,simultaneous,summarizeRobustP2,robustP2Plan,RP2_DEFAULTS} from "../../../gui/src/automaticDecisions/robustnessP2.js";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {ROBUST_DEFAULTS} from "../../../gui/src/automaticDecisions/robustnessResults.js";
const c={...BASE,...ROBUST_DEFAULTS,...RP2_DEFAULTS,reps:2,rpLevels:2,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],m:300,seed:1234};
const ok={loss:.2,coverage:.9,fn:.01,fp:.01,violation:0};
test("ROB-P0 undefined is not zero; defaults and criteria share semantics",()=>{
 assert.equal(criteria(c,{...ok,fn:null}).status,"unknown");
 assert.equal(criterionStatus({},ok).status,"admissible");
 assert.equal(criteria(c,{...ok,coverage:2}).status,"unknown");
 assert.equal(tvBounds(c,{...ok,fn:null},.01).fn,null);
 assert.equal(radiusBracket(c,{method:6,...ok,fn:null},{}).status,"unknown");
});
test("ROB-P0 normalized reserves require a complete conservative ledger; negative reserve not proof",()=>{
 const a=criterionEvidence(c,"loss",.7,.9,.6,true);assert.ok(a.normalizedSlack<0);assert.equal(a.status,"unknown");
 const rows=CRITERIA.map(([k])=>criterionEvidence(c,k,ok[k],ok[k],ok[k],true));
 assert.equal(summarizeCriterionEvidence(rows).status,"admissible");
 assert.ok(summarizeCriterionEvidence(rows).minSlack>=0);
 assert.equal(summarizeCriterionEvidence(rows.slice(1)).minSlack,null);
 const p=pointCriteria(c,[ok]);assert.ok(p.every(v=>v.normalizedSlack===null&&v.status==="unknown"));
 const q=pointCriteria(c,[{...ok,evaluation:"mc",criteriaBounds:{...ok,fn:null},criteriaOptimistic:ok},{...ok,evaluation:"mc",criteriaBounds:{...ok,fn:null},criteriaOptimistic:ok}]);
 assert.equal(q.find(v=>v.metric==="fn").status,"unknown");
});
test("ROB-P0 reject duplicates/off-plan units; partial certificates fail closed",()=>{
 const plan=[{kind:"exact",stress:"drift",x:0,rep:0},{kind:"exact",stress:"drift",x:0,rep:1}],r={unit:plan[0]};
 assert.doesNotThrow(()=>assertPlannedRecords([r],plan));
 assert.throws(()=>assertPlannedRecords([r,r],plan),/duplicate/);
 assert.throws(()=>assertPlannedRecords([{unit:{...plan[0],rep:2}}],plan),/off-plan/);
 assert.throws(()=>robustnessSummary(c,[r,r],plan),/duplicate/);
 assert.equal(aggregateCertificateScope([{certificateScope:"conditional_pointwise"}],2),"unknown");
 assert.equal(aggregateCertificateScope([{certificateScope:"not_applicable"}],2),"not_applicable");
});
test("ROB-P0 separate nested grid statuses and never bridge unknown nodes",()=>{
 const cells=[[0,0],[1,0],[0,1],[1,1]].map(values=>({values,status:"admissible",simultaneousStatus:"unknown",complete:true}));
 assert.equal(cubeBoundary(cells,2,2,"status").prefix,1);
 assert.equal(cubeBoundary(cells,2,2,"simultaneousStatus").prefix,null);
 assert.equal(cubeBoundary(cells.slice(0,3),2,2,"status").firstUnknown,1);
});
test("ROB-P0 oracle excluded and different modes not ranked together",()=>{
 const a=paretoAt([{method:6,policyMode:"fixed",...ok,complete:true},{method:3,policyMode:"recalibrated",loss:0,coverage:1,complete:true},{method:10,policyMode:"fixed",loss:0,coverage:1,complete:true}]);
 assert.deepEqual(a.map(v=>v.pareto),[true,true,null]);assert.ok(a.every(v=>!v.operationalRanking));
 const plan=robustP2Plan(c),unit=plan[0],record={unit,summary:[{...ok,method:10,policyMode:"fixed",status:"admissible"}],matched:[],worst:[]};
 const result=summarizeRobustP2(c,[record],plan).rp2;
 assert.equal(result.empiricalRadii.find(v=>v.method===10).status,"oracle_excluded");
 assert.equal(result.empiricalRadii.find(v=>v.method===10).cubePrefix,null);
 assert.throws(()=>summarizeRobustP2(c,[record,record],plan),/duplicate/);
 assert.equal(simultaneous(c,[ok,{...ok,fn:null}],28).find(v=>v.metric==="fn").status,"incomplete");
});
