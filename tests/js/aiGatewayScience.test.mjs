import test from "node:test";
import assert from "node:assert/strict";
import {executeStudy} from "../../gui/src/research2027.js";
import {runActionSync} from "../../gui/src/trustEngine.js";
import {createResearchResult} from "../../gui/src/automaticDecisions/resultContract.js";
import {METHOD_CATALOG} from "../../gui/src/automaticDecisions/methodCatalog.js";
import {buildExperimentPacket,verifyPacketHash} from "../../ai-gateway/analysis/packet.mjs";
import {compactE1Result} from "../../ai-gateway/analysis/e1Sections.mjs";
import {compactE2Stability} from "../../ai-gateway/analysis/e2Stability.mjs";
import {runLyapunovStudy} from "../../gui/src/lyapunovStudy.js";
import {runStability} from "../../gui/src/automaticDecisions/lyapunov.js";
import {buildAnalysisContext} from "../../ai-gateway/analysis/context.mjs";
import {validateScientificReport} from "../../ai-gateway/validation/scientific.mjs";
import {analyzeExperiment} from "../../ai-gateway/analysis/engine.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
const sourceCommit="a".repeat(40);
const exported=x=>JSON.parse(JSON.stringify(x));
const source=(experiment,result)=>({experiment,runId:"fixture-"+experiment,sourceCommit,result:exported(result)});
const cfg={seed:20260716,n_agents:11,n_byzantine:2,n_steps:18,attack_start_step:3,n_runs:4,bootstrap_samples:100,minimum_evidence_steps:3,isolation_patience:2,trim_each_side:2,trust_window_steps:6,parallel_workers:0};
const studies={E3:["probgraph",{runs:4,agents:8,steps:3}],E4:["petri",{runs:1,agents:7,steps:4,stateLimit:5000}],E5:["cascade",{runs:4,agents:8}],E6:["misinformation",{runs:4,agents:7}]};
const claim=f=>Object.fromEntries([["evidenceId",f.id],...["metric","unit","kind","value","lower","upper","alpha"].map(k=>[k,f[k]])]);
const output=(p,f)=>JSON.stringify({packetSha256:p.packetSha256,claims:[claim(f)]});
const e2=()=>createResearchResult({area:"A1",experimentId:"fixture",nativeSchema:"fixture",modelVersion:"fixture-v1",configuration:{n:2},methods:[METHOD_CATALOG[0].id],seeds:{seed:42},provenance:{commit:sourceCommit},completeness:{planned:2,completed:2},metrics:[{id:"coverage",kind:"estimate",value:.5,scope:"fixture scenario"},{id:"error_given_auto",kind:"undefined",scope:"no decision scenario"},{id:"loss",kind:"analytical_bound",lower:0,upper:2,scope:"fixture bound",assumptions:["fixed cost"]}],native:{fixture:true}});
test("native E1 single trace is descriptive, audited and hash bound",async()=>{
 const r=runActionSync({action:"trace",config:cfg,scenario:"collusion"});
 const p=await buildExperimentPacket(source("E1",r));
 assert.equal(p.mode,"trace");assert.equal(p.sourceAudit,"internal_rechecked");
 assert.ok(p.facts.some(f=>f.metric==="probability_correct"&&f.kind==="exact"));
 assert.equal(await verifyPacketHash(p),true);
 await assert.rejects(verifyPacketHash({...p,facts:p.facts.slice(1)}),{code:"PACKET_HASH_MISMATCH"});
});
test("native E1 Monte Carlo means are recomputed and incomplete runs rejected",async()=>{
 const r=runActionSync({action:"monte_carlo",config:cfg,scenario:"collusion"});
 const p=await buildExperimentPacket(source("E1",r));assert.equal(p.mode,"monte_carlo");
 assert.ok(p.facts.some(f=>f.metric==="probability_correct"));
 await assert.rejects(buildExperimentPacket(source("E1",{...r,partial:true})),{code:"UNSUPPORTED_E1_RESULT"});
 const bad=exported(r);bad.summary[0].probability_correct_mean=.12345;
 await assert.rejects(buildExperimentPacket(source("E1",bad)),{code:"SOURCE_AUDIT_FAILED"});
});
test("E1 subsection evidence follows the chosen interval and remains separate from the experiment summary",async()=>{
 const trace=runActionSync({action:"trace",config:cfg,scenario:"collusion"});
 const baseline=await buildExperimentPacket(source("E1",compactE1Result(trace)));
 const section={id:"robustness",start:3,end:8,tick:5};
 const scoped=await buildExperimentPacket({...source("E1",compactE1Result(trace,section)),section});
 assert.equal(scoped.section.id,"robustness");
 assert.notEqual(scoped.packetSha256,baseline.packetSha256);
 assert.ok(scoped.facts.every(f=>f.scope.start===3&&f.scope.end===8&&f.scope.group==="robustness"));
 const counts=scoped.facts.filter(f=>f.metric.startsWith("conditional_trim_guarantee_"));
 assert.equal(counts.reduce((sum,f)=>sum+f.value,0),6);
 assert.equal(await verifyPacketHash(scoped),true);
 await assert.rejects(buildExperimentPacket({...source("E1",trace),section:{...section,end:19}}),{code:"BAD_ANALYSIS_SECTION"});
});
test("E1 and E2 stability sections aggregate their own runs or trajectory",async()=>{
 const stability=runLyapunovStudy(cfg,{runs:3});
 const section={id:"stabilityBounds"};
 const scoped=await buildExperimentPacket({...source("E1",compactE1Result(stability,section)),section});
 assert.equal(scoped.mode,"stability");
 assert.ok(scoped.facts.some(f=>f.metric==="max_delta_v"));
 assert.ok(scoped.facts.every(f=>f.metric!=="decision_rmse"));
 const result=runStability({target:[[.6,.4]],initial:[[.2,.8]]});
 const trajectory=await buildExperimentPacket({...source("E2",compactE2Stability(result)),section:{id:"stabilityTrajectory"}});
 assert.equal(trajectory.sourceAudit,"trajectory_recomputed");
 assert.equal(trajectory.facts.find(f=>f.metric==="finalNorm").value,result.summary.finalNorm);
 assert.ok(trajectory.facts.every(f=>f.scope.group==="trajectory"));
});
test("E2 native contract preserves undefined and analytical bounds without claiming independent validation",async()=>{
 const p=await buildExperimentPacket(source("E2",e2()));
 assert.equal(p.sourceAudit,"contract_only");
 assert.equal(p.facts[1].value,null);assert.equal(p.facts[2].kind,"analytical_bound");
 assert.deepEqual(p.facts[2].assumptions,["fixed cost"]);
 await assert.rejects(buildExperimentPacket({...source("E2",e2()),sourceCommit:"b".repeat(40)}),{code:"SOURCE_COMMIT_MISMATCH"});
 const {sourceCommit: embeddedCommit,...unannotated}=source("E2",e2());
 assert.equal((await buildExperimentPacket(unannotated)).sourceCommit,embeddedCommit);
});
for(const [experiment,[study,config]] of Object.entries(studies)){
 test(experiment+" packet consumes an actual completed experiment",async()=>{
  const r=executeStudy(study,config),p=await buildExperimentPacket(source(experiment,r));
  assert.ok(p.facts.length>0);assert.equal(p.scientificAcceptance,false);
  assert.equal(p.sourceSha256.length,64);
  if(experiment==="E4"){
   assert.ok(p.facts.some(f=>f.metric==="verdict"&&f.value===r.verdict));
   assert.ok(p.facts.every(f=>f.unit!=="p_value"));
  }else{
   assert.ok(p.facts.some(f=>f.kind==="derived"));
   assert.ok(p.facts.some(f=>f.kind==="adjusted_p"));
   const scenarios=[r.rows[0].scenario];const context=await buildAnalysisContext(p,{scenarios});
   assert.ok(context.context.omittedFacts>0);
   assert.ok(context.context.facts.every(f=>f.scope.scenario===scenarios[0]||f.scope.scenario===null));
  }
 });
}
test("canonical source hash independent of property ordering and source snapshot immutable",async()=>{
 const r=e2(),a=await buildExperimentPacket(source("E2",r));
 const reordered=Object.fromEntries(Object.entries(r).reverse());
 const b=await buildExperimentPacket(source("E2",reordered));
 assert.equal(a.packetSha256,b.packetSha256);
 r.metrics[0].value=.2;assert.equal(a.facts[0].value,.5);
});
test("scientific validation rejects invented numbers, wrong units, wrong hashes, duplicate and foreign evidence",async()=>{
 const p=await buildExperimentPacket(source("E2",e2())),c=await buildAnalysisContext(p);
 const f=p.facts[0],good=await validateScientificReport(p,c,output(p,f));
 assert.equal(good.status,"evidence_checked");assert.equal(good.scientificAcceptance,false);
 for(const bad of [{...f,value:.9},{...f,unit:"count"},{...f,id:"F99999"}]){
  await assert.rejects(validateScientificReport(p,c,output(p,bad)));
 }
 await assert.rejects(validateScientificReport(p,c,JSON.stringify({packetSha256:p.packetSha256,claims:[claim(f),claim(f)]})),{code:"EVIDENCE_REFERENCE_INVALID"});
 await assert.rejects(validateScientificReport(p,c,'{"claims":[]}'),{code:"REPORT_SCHEMA_INVALID"});
 await assert.rejects(buildAnalysisContext(p,{maxBytes:1024}),{code:"CONTEXT_BUDGET_EXCEEDED"});
});
test("analysis engine invokes gateway only after packet validation and returns evidence-checked output",async()=>{
 const src=source("E2",e2());let calls=0,reservations=0;
 const gateway=createGateway({runtime:"local",reserve:async()=>{reservations++;return true;},connections:[{providerId:"ollama",connectionId:"fixture",models:[{modelId:"fixture",executionLocation:"local",verifiedLocal:true,freeVerified:true}],adapter:{generate:async({messages,temperature})=>{
  calls++;assert.equal(temperature,0);
  const c=JSON.parse(messages[1].content);return {text:JSON.stringify({packetSha256:c.packetSha256,claims:[claim(c.facts[0])]})};
 }}}]});
 const options={source:src,connectionId:"fixture",modelId:"fixture",dataClass:"LOCAL_ONLY",subject:"operator"};
 const r=await analyzeExperiment(gateway,options);
 assert.equal(r.report.claims[0].value,.5);assert.equal(calls,1);assert.equal(reservations,1);
 await assert.rejects(analyzeExperiment(gateway,{...options,source:{...src,result:{...src.result,completeness:{status:"partial"}}}}));
 assert.equal(calls,1);
});

test("partial legacy result and altered context membership fail closed",async()=>{
 const r=executeStudy("probgraph",{runs:4,agents:8,steps:3}),p=await buildExperimentPacket(source("E3",r));
 await assert.rejects(buildExperimentPacket(source("E3",{...r,rows:r.rows.slice(1)})));
 const c=await buildAnalysisContext(p,{scenarios:[r.rows[0].scenario]});
 const other=p.facts.find(f=>!c.evidenceIds.includes(f.id));
 await assert.rejects(validateScientificReport(p,{...c,evidenceIds:[...c.evidenceIds,other.id]},output(p,other)),{code:"CONTEXT_PACKET_MISMATCH"});
});
test("missing E1 method cannot be disguised as a complete trace",async()=>{
 const r=runActionSync({action:"trace",config:cfg,scenario:"collusion"});
 await assert.rejects(buildExperimentPacket(source("E1",{...r,metrics:r.metrics.slice(1)})),{code:"INVALID_SOURCE"});
});
