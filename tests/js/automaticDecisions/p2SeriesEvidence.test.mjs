import test from "node:test";
import assert from "node:assert/strict";
import {verifySeriesSlice,requireSeriesCompletion,requireDataCompletion,seriesProtocol} from "../../../gui/src/automaticDecisions/p2SeriesEvidence.js";
const plan=[{kind:"exact",rep:0},{kind:"exact",rep:1},{kind:"exact",rep:2}],rows=plan.map(unit=>({unit,summary:[]}));
test("P2 validates durable prefixes and offset waves",()=>{
 assert.equal(verifySeriesSlice(plan,[]),0);assert.equal(verifySeriesSlice(plan,rows.slice(0,1)),1);assert.equal(verifySeriesSlice(plan,rows.slice(1),1),3);
 assert.throws(()=>verifySeriesSlice(plan,[rows[2]],1));assert.throws(()=>verifySeriesSlice(plan,rows,1));assert.throws(()=>verifySeriesSlice(plan,[null]));assert.throws(()=>verifySeriesSlice([],[]));
});
test("P2 rejects premature completion and wrong unit identity",()=>{
 assert.throws(()=>requireSeriesCompletion(plan,rows.slice(0,2)));assert.throws(()=>requireSeriesCompletion(plan,[rows[0],rows[0],rows[2]]));assert.equal(requireSeriesCompletion(plan,rows),true);
});
test("P2 data completion requires native synthetic result and digest",()=>{
 const r={sourceScope:"internal-synthetic",scientificAcceptance:false,operationalApproval:false,summary:[{}]},h="a".repeat(64);
 assert.equal(requireDataCompletion(r,h),true);
 for(const bad of [{...r,scientificAcceptance:true},{...r,summary:[]},{...r,sourceScope:"external"},null])assert.throws(()=>requireDataCompletion(bad,h));
 assert.throws(()=>requireDataCompletion(r,"bad"));
});
test("P2 protocol fails closed and never grants scientific approval",()=>{
 for(const mode of ["mcExtended","sensitivity","robustness","dynamics","optimization","queue","data","batch"]){
  const run=seriesProtocol({mode,planned:3,completed:1,running:true});assert.equal(run.phase,"running");assert.equal(run.findings[0].status,"preliminary");
  const stop=seriesProtocol({mode,planned:3,completed:1,error:true});assert.equal(stop.phase,"interrupted");assert.equal(stop.complete,false);
  const done=seriesProtocol({mode,planned:3,completed:3,complete:true});assert.equal(done.phase,"complete");assert.equal(done.scientificAcceptance,false);assert.equal(done.operationalApproval,false);
  assert.equal(seriesProtocol({mode,planned:3,completed:1,complete:true}).phase,"invalid");
  assert.equal(seriesProtocol({mode,planned:3,completed:4}).phase,"invalid");
 }
});
