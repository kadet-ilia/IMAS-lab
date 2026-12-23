import test from "node:test";
import assert from "node:assert/strict";
import {runActionSync} from "../../gui/src/trustEngine.js";
import {DEFAULTS,VERSION,validate,units,compute} from "../../gui/src/automaticDecisions/kernel.js";
import {runEvidence,presentationResults} from "../../gui/src/automaticDecisions/generalAcceptance.js";
import {MC_DEFAULTS,createMC} from "../../gui/src/automaticDecisions/monteCarlo.js";
import {EXTRA_DEFAULTS,STUDY_VERSION,studyPlan,evaluateUnit,summarizeStudy,validateStudy} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seriesProtocol} from "../../gui/src/automaticDecisions/p2SeriesEvidence.js";
import {normalizeMCRow} from "../../gui/src/automaticDecisions/mcResults.js";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
const sourceCommit="a".repeat(40);
const exported=x=>JSON.parse(JSON.stringify(x));
const source=(experiment,result)=>({experiment,runId:"native-"+experiment,sourceCommit,result:exported(result)});
const cfg={seed:20261204,n_agents:7,n_byzantine:2,n_steps:8,attack_start_step:3,n_sensitivity_runs:2,factorial_runs_per_point:2,factorial_max_points:32,bootstrap_samples:100,minimum_evidence_steps:2,isolation_patience:2,trim_each_side:2,trust_window_steps:6};
const p2={factors:[{id:"n_byzantine",lo:0,hi:2},{id:"trim_each_side",lo:0,hi:2}],repeats:2,blocks:4,levels:3,bootstrap:99,scope:"proposed_robust",metric:"probability_correct",limits:{rmse:10,coverage:0,fpr:1,recall:0,halfwidth:.03}};
const e1Modes=["one_factor","factorial","ablation","grid_p2","morris_p2","sobol_p2","confirm_p2"];
for(const mode of e1Modes)test("E1 native "+mode+" reconstructs the plan and produces scoped evidence",async()=>{
 const payload={action:"sensitivity",config:cfg,scenario:"collusion",sensitivity_mode:mode,f_values:[0,1,2],p2:mode==="confirm_p2"?{...p2,discoverySeed:123,candidates:[{n_byzantine:2,trim_each_side:2}]}:p2};
 const result=runActionSync(payload);
 const p=await buildExperimentPacket(source("E1",result));
 assert.equal(p.mode,mode);assert.ok(p.facts.length>0);assert.equal(p.scientificAcceptance,false);
 const bad=exported(result);bad.raw_runs.pop();
 await assert.rejects(buildExperimentPacket(source("E1",bad)),{code:"INCOMPLETE_SOURCE"});
});
test("E1 native pilot and campaign reconstruct the archive; no external acceptance",async()=>{
 const config={...cfg,n_steps:15,attack_start_step:4,n_runs:3};
 for(const [action,extra] of [["e1_pilot",{pilotRuns:2}],["e1_campaign",{protocol:{pilotRuns:2,confirmRuns:2,confirmSeed:771122,margin:.01,minCoverage:.95,hypothesis:"superiority",declaredFresh:false}}]]){
  const r=runActionSync({action,scenario:"collusion",config,...extra});
  const p=await buildExperimentPacket(source("E1",r));assert.equal(p.mode,action);assert.ok(p.facts.some(f=>f.metric==="theorem_checked"));assert.equal(p.scientificAcceptance,false);
  const tampered=exported(r);tampered.theorem.checked+=1;
  await assert.rejects(buildExperimentPacket(source("E1",tampered)),{code:"SOURCE_AUDIT_FAILED"});
 }
});
test("E2 general GUI export reaudits raw records, reproduces tables and rejects changed aggregate",async()=>{
 const config=validate({...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:2,series:"matched",scenario:3});
 const records=units(config).map(u=>compute(config,u)),audit=runEvidence(config,records,"complete");
 assert.equal(audit.complete,true);
 const r={id:"uncertainty",modelVersion:VERSION,config,records,runEvidence:audit,complete:true,metricIntegrity:{valid:true},...presentationResults(records,config.alpha,audit)};
 const p=await buildExperimentPacket(source("E2",r));assert.equal(p.mode,"A1_general");assert.equal(p.sourceAudit,"native_reconstructed");assert.ok(p.facts.some(f=>f.metric==="loss_difference"));
 const bad=exported(r);bad.tables.matched[0].loss+=1;
 await assert.rejects(buildExperimentPacket(source("E2",bad)),{code:"SOURCE_AUDIT_FAILED"});
});
test("E2 classic MC uses final histogram and planned-look interval rather than accepting copied estimates",async()=>{
 const c={...MC_DEFAULTS,groups:[2,2,2],m:40,samples:1000,exact:true};
 const run=createMC(c);run.advance(c.samples);const r=run.result(),p=await buildExperimentPacket(source("E2",r));
 assert.equal(p.mode,"A1_classic_mc");assert.equal(p.facts.length,16);
 const bad=exported(r);bad.checkpoints[0].estimate+=.01;
 await assert.rejects(buildExperimentPacket(source("E2",bad)));
});
const extended=[
 ["mcExtended","A1_mcExtended",{mcN:1000,mcBatch:1000,mcVariant:"standard",reps:1}],
 ["sensitivity","A2_sensitivity",{experiment:"two",levels:2,levels2:2,from:0,to:1,from2:0,to2:.5}],
 ["robustness","A3_robustness",{stress:"drift",levels:2}],
 ["optimization","A4_optimization",{experiment:"grid",groupsMin:1,groupsMax:2,agentsMin:2,agentsMax:3,requiredCoverage:0,riskLimit:1000,optFNMax:1,optFPMax:1,optReps:2}],
 ["dynamics","A5_dynamics",{experiment:"adaptive",steps:100,window:50,delay:10,updateEvery:20}],
 ["queue","A6_queue",{queueExperiment:"stationary",gammaSource:"manual",arrivals:1000,warmup:100,queueReps:2}]
];
for(const [mode,expected,extra] of extended)test("E2 native "+mode+" accepts complete exported primary tables only",async()=>{
 const config=validateStudy(mode,{...EXTRA_DEFAULTS,groups:[3,3,2],m:500,reps:2,seed:20261125,...extra}),plan=studyPlan(mode,config);
 const records=plan.map(u=>evaluateUnit(mode,config,u,plan.length)),table=summarizeStudy(mode,config,records);
 const tables=mode==="mcExtended"?{rows:table.rows.map(v=>normalizeMCRow(config.mcVariant==="standard"?{...v,policy:config.mcImportance?"Выборка по значимости по классу":"Прямой MC"}:v,config.prior,config.mcVariant)),aux:table.aux}:table;
 const r={version:STUDY_VERSION,mode,config,complete:true,records,tables,seriesProtocol:seriesProtocol({mode,planned:plan.length,completed:records.length,complete:true})};
 const p=await buildExperimentPacket(source("E2",r));assert.equal(p.mode,expected);assert.ok(p.facts.length>0);assert.equal(p.sourceAudit,"native_reconstructed");
 if(mode==="dynamics"){
  const summary=await buildExperimentPacket(source("E2",{...r,analysisView:"dynamics_summary"}));
  assert.ok(summary.facts.length<p.facts.length);
  const policies=await buildExperimentPacket({...source("E2",r),section:{id:"dynamicsPolicies"}});
  assert.equal(policies.section.id,"dynamicsPolicies");
  assert.ok(policies.facts.some(f=>f.metric==="loss"));
 }
 const bad=exported(r);bad.records.pop();
 await assert.rejects(buildExperimentPacket(source("E2",bad)),{code:"INCOMPLETE_SOURCE"});
});

test("E2 global sensitivity maps indices without probability clamping and inventories auxiliary sections",async()=>{
 const mode="sensitivity",config=validateStudy(mode,{...EXTRA_DEFAULTS,groups:[2,2,2],m:40,reps:2,seed:20261125,experiment:"sobol",sobolN:4}),plan=studyPlan(mode,config);
 const records=plan.map(u=>evaluateUnit(mode,config,u,plan.length)),tables=summarizeStudy(mode,config,records);
 const r={version:STUDY_VERSION,mode,config,complete:true,records,tables,seriesProtocol:seriesProtocol({mode,planned:plan.length,completed:records.length,complete:true})};
 const p=await buildExperimentPacket(source("E2",r));
 assert.ok(p.facts.some(f=>f.metric==="sensitivity_first"&&f.unit==="dimensionless_index"));
 assert.ok(p.sourceInventory.summarySections.some(s=>s.path==="/tables/globalComparison"&&s.referencedRows>0));
 assert.equal(p.sourceInventory.completeSourceCoverage,false);
 const bad=exported(r);bad.tables.globalComparison[0].first=123;
 await assert.rejects(buildExperimentPacket(source("E2",bad)),{code:"SOURCE_AUDIT_FAILED"});
});
test("E2 source inventory discloses unmapped table rows and numeric columns",async()=>{
 const config=validate({...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:2,series:"matched",scenario:3});
 const records=units(config).map(u=>compute(config,u)),audit=runEvidence(config,records,"complete");
 const r={id:"uncertainty",modelVersion:VERSION,config,records,runEvidence:audit,complete:true,metricIntegrity:{valid:true},...presentationResults(records,config.alpha,audit)};
 const p=await buildExperimentPacket(source("E2",r)),s=p.sourceInventory.summarySections.find(x=>x.path==="/tables/matched");
 assert.ok(s.referencedRows>0);assert.equal(s.rowsWithoutFactReference,0);assert.ok(s.unlinkedNumericOrNullColumns.some(x=>x.field==="scenario"||x.field==="method"));
 assert.equal(p.sourceInventory.registeredFactCount,p.facts.length);
});
