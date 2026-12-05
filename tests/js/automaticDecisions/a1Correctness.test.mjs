import test from "node:test";
import assert from "node:assert/strict";
import {sameRepeatIds,coverageEvidence,matchedPair,orderedInterval,orientMCContrast,policyEvidence,policyRowKey} from "../../../gui/src/automaticDecisions/a1Correctness.js";
import {paired} from "../../../gui/src/automaticDecisions/statistics.js";
import {paretoRows} from "../../../gui/src/automaticDecisions/generalAnalytics.js";
const done={complete:true,integrity:true},cert={status:"conditional_on_calibration_event",count:1,calibrationIncluded:1,lower_tight:.9};
test("A1 certificate only for single included calibration of a complete valid plan",()=>{
 assert.equal(coverageEvidence({rep:0,certificate:cert},done).value,.9);
 for(const [active,evidence,status] of [
 [{rep:null,certificate:cert},done,"descriptive"],
 [{rep:0,certificate:cert},{...done,complete:false},"preliminary"],
 [{rep:0,certificate:cert},{...done,integrity:false},"invalid"],
 [{rep:0,certificate:{...cert,status:"not_claimed"}},done,"not_applicable"],
 [{rep:0,certificate:{...cert,calibrationIncluded:0}},done,"event_not_verified"],
 [{rep:0,certificate:{...cert,count:2}},done,"event_not_verified"],
 [{rep:0,certificate:{...cert,lower_tight:NaN}},done,"invalid"]
 ]){const r=coverageEvidence(active,evidence);assert.equal(r.status,status);assert.equal(r.value,null);}
});
const raw=[{scenario:3,method:6,rep:0,coverage:.8,loss:.2},{scenario:3,method:3,rep:0,coverage:.8,loss:.3},{scenario:3,method:6,rep:1,coverage:.9,loss:.1},{scenario:3,method:3,rep:1,coverage:.9,loss:.4}];
test("A1 paired identity, automation and sign; reject duplicate, unequal and missing repeats",()=>{
 assert.equal(sameRepeatIds([0,1],[1,0]),true);
 assert.equal(sameRepeatIds([0,1],[0,0]),false);
 assert.equal(sameRepeatIds([],[]),false);
 const p=matchedPair(raw,3,3);assert.equal(p.n,2);assert.equal(p.maxCoverageGap,0);
 const d=paired(raw)[0];assert.ok(Math.abs(d.difference-.2)<1e-12);
 for(const bad of [[...raw,raw[1]],raw.slice(0,3),raw.map((r,i)=>i===1?{...r,coverage:.6}:r),raw.map((r,i)=>i===1?{...r,loss:null}:r)]){
  assert.equal(matchedPair(bad,3,3),null);assert.equal(paired(bad).length,0);
 }
});
test("A1 partial and mixed scopes cannot establish a Pareto frontier",()=>{
 const r=raw.slice(0,2),s=r.map(({rep,...v})=>v);
 assert.equal(paretoRows(r,s,.85).comparable,true);
 assert.equal(paretoRows(r,s,.85,false).comparable,false);
 assert.equal(paretoRows(r,s,.85,false).points.some(v=>v.frontier),false);
 assert.equal(paretoRows(r.map((v,i)=>i?{...v,scenario:4}:v),s,.85).comparable,false);
});
test("A1 MC positive contrast favors M6, bounds reverse together and SE never changes",()=>{
 for(const metric of ["loss","miss","false","fn","fp"]){
  const r=orientMCContrast({metric,estimate:-.2,exact:-.1,lower:-.4,upper:.05,SE:.02});
  assert.equal(r.estimate,.2);assert.equal(r.exact,.1);assert.equal(r.lower,-.05);assert.equal(r.upper,.4);assert.equal(r.SE,.02);
 }
 const c=orientMCContrast({metric:"coverage",estimate:.2,lower:.1,upper:.3});assert.equal(c.estimate,.2);assert.equal(c.lower,.1);
 assert.equal(orientMCContrast({metric:"loss",estimate:1,lower:null,upper:2}).lower,null);
 assert.equal(orderedInterval(2,1),false);assert.equal(orderedInterval(null,1),false);
});
test("A1 safe policy status stays distinct from operational approval and missing evidence",()=>{
 const row={policy:"M14",rep:0,epoch:1,status:"certified_candidate",fnUpper:.01,fpUpper:.05,coverageLower:.85,lossUpper:.4};
 assert.equal(policyEvidence(row,null,true).status,"conditional");
 assert.equal(policyEvidence(row,null,false).status,"preliminary");
 assert.equal(policyEvidence(row,{calibrationIncluded:false},true).status,"event_not_verified");
 assert.equal(policyEvidence({...row,covered:false},null,true).status,"event_not_verified");
 assert.equal(policyEvidence({...row,scope:false},null,true).status,"not_applicable");
 assert.equal(policyEvidence({...row,status:"no_certified_candidate"},null,true).status,"unknown");
 assert.equal(policyEvidence({...row,fnUpper:null},null,true).status,"invalid");
 assert.equal(policyEvidence(row,null,true,false).status,"invalid");
 assert.equal(policyEvidence({guarantee:"pac_mean_risk"},null,true).status,"descriptive");
 assert.notEqual(policyRowKey(row),policyRowKey({...row,epoch:2}));
});
