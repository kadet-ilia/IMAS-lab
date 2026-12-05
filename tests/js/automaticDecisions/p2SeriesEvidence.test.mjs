import test from "node:test";
import assert from "node:assert/strict";
import {verifySeriesSlice,requireSeriesCompletion,requireDataCompletion,seriesProtocol,mcCheckpointPreview,requireMCCompletion,observedFindings} from "../../../gui/src/automaticDecisions/p2SeriesEvidence.js";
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

test("P2 MC preliminary view uses last saved planned look without inventing estimates",()=>{
 const looks=[1000,3000,6000],all=looks.flatMap(n=>[6,7].flatMap(method=>["coverage","loss","miss","false"].map(metric=>({n,method,metric,estimate:.2,lower:.1,upper:.3}))));
 const partial={n:5000,checkpoints:all.filter(r=>r.n<=5000)};
 const p=mcCheckpointPreview(partial,looks,6000);assert.equal(p.completed,5000);assert.equal(p.look,3000);assert.equal(p.rows.length,8);assert.equal(p.complete,false);
 assert.equal(mcCheckpointPreview({n:20,checkpoints:[]},looks,6000).look,null);
 assert.throws(()=>requireMCCompletion(partial,looks,6000));
 assert.equal(requireMCCompletion({n:6000,checkpoints:all,plannedLooks:looks},looks,6000),true);
 assert.throws(()=>mcCheckpointPreview({...partial,checkpoints:partial.checkpoints.slice(1)},looks,6000));
 assert.throws(()=>mcCheckpointPreview({...partial,checkpoints:[partial.checkpoints[1],...partial.checkpoints.slice(1)]},looks,6000));
 assert.throws(()=>mcCheckpointPreview({...partial,n:6001},looks,6000));
});

test("P2 conclusions distinguish missing values, observed violations and non-generalizable evidence",()=>{
 const missing=observedFindings({mode:"robustness",rows:[{violation:null},{}]})[0];assert.equal(missing.status,"unknown");assert.equal(missing.evidence.n,0);
 const obs=observedFindings({mode:"robustness",rows:[{violation:0},{violation:.2},{}],complete:true})[0];assert.deepEqual(obs.evidence,{field:"violation",n:2,rows:3,min:0,max:.2});assert.equal(obs.status,"descriptive");
 const mc=observedFindings({mode:"mcExtended",mcStates:[{exactAgreement:true},{exactAgreement:false},{exactAgreement:null}]})[0];assert.deepEqual(mc.evidence,{n:2,consistent:1,unavailable:1});assert.equal(mc.status,"preliminary");
 const q=observedFindings({mode:"optimization",config:{experiment:"grid"},rows:[{status:"feasible"},{status:"not_evaluated"},{}]})[0];assert.deepEqual(q.evidence,{n:2,feasible:1,unavailable:1});
});
