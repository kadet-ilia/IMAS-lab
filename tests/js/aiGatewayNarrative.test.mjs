import test from "node:test";
import assert from "node:assert/strict";
import {executeStudy} from "../../gui/src/research2027.js";
import {createResearchResult} from "../../gui/src/automaticDecisions/resultContract.js";
import {METHOD_CATALOG} from "../../gui/src/automaticDecisions/methodCatalog.js";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {evidenceGroups,planNarrativeContext,interpretationFor,validateNarrative} from "../../ai-gateway/analysis/narrative.mjs";
import {analyzeNarrative} from "../../ai-gateway/analysis/narrativeEngine.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {experimentReport,readerReport} from "../../ai-gateway/analysis/technicalReport.mjs";
const sourceCommit="a".repeat(40),source=(experiment,result)=>({experiment,runId:"narrative",sourceCommit,result:JSON.parse(JSON.stringify(result))});
const e2=()=>createResearchResult({area:"A1",experimentId:"fixture",nativeSchema:"fixture",modelVersion:"fixture-v1",configuration:{n:2},methods:[METHOD_CATALOG[0].id],seeds:{seed:42},provenance:{commit:sourceCommit},completeness:{planned:2,completed:2},metrics:[{id:"coverage",kind:"estimate",value:.5,scope:"fixture scenario"},{id:"error_given_auto",kind:"undefined",scope:"no decision scenario"},{id:"loss",kind:"analytical_bound",lower:0,upper:2,scope:"fixture bound",assumptions:["fixed cost"]}],native:{fixture:true}});
const draft=(c,highlights)=>JSON.stringify({contextSha256:c.contextSha256,highlights});
const highlight=f=>({evidenceId:f.id,interpretation:f.allowedInterpretation});
test("reader report explains a missed automation target and distinguishes estimates from paired support",()=>{
 const group={group:"matched",scenario:"3"};
 const scope={group:"paired",scenario:"3",method:"6",baseline:"3"};
 const report=readerReport({experiment:"E2",mode:"A1_general"},{configuration:{target:.85},facts:[
  {metric:"coverage",scope:{...group,method:"3"},value:.2},
  {metric:"coverage",scope:{...group,method:"6"},value:.25},
  {metric:"loss",scope:{...group,method:"3"},value:1},
  {metric:"loss",scope:{...group,method:"6"},value:1.2},
  {metric:"loss_difference",scope,value:-.2},
  {metric:"loss_difference",scope,value:null,lower:-.3,upper:.1}
 ]}).join("\n");
 const conclusions=report.split("## 7. Выводы")[1];
 assert.match(conclusions,/не достигла целевой автоматизации/);
 assert.match(conclusions,/показатель вырос относительно базового метода/);
 assert.match(conclusions,/снижение в 0 из 1 случаев и увеличение в 0 из 1 случаев/);
});
test("experiment templates use the report outline and the experiment's verified data",async()=>{
 const studies=[
  ["E2",e2(),"Автоматизация и потери"],
  ["E3",executeStudy("probgraph",{runs:4,agents:8,steps:3}),"Масштаб распространения и опасные состояния"],
  ["E4",executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7}),"Вердикт, горизонт и порог опасной маркировки"],
  ["E5",executeStudy("cascade",{runs:4,agents:8,steps:3}),"Ущерб и опасные исходы"],
  ["E6",executeStudy("misinformation",{runs:4,agents:7}),"Качество решений и нормированный риск"],
 ];
 for(const [experiment,result,heading] of studies){
  const packet=await buildExperimentPacket(source(experiment,result));
  const groupIds=evidenceGroups(packet).slice(0,4).map(group=>group.id);
  const prepared=await planNarrativeContext(packet,{groupIds});
  const report=await validateNarrative(packet,prepared,draft(prepared,[highlight(prepared.context.facts[0])]));
  assert.ok(report.text.includes(heading),experiment);
  assert.equal((report.text.match(/^## [1-7]\./gm)??[]).length,7,experiment);
  assert.deepEqual(report.facts.map(f=>f.id),prepared.context.facts.map(f=>f.id),experiment);
  if(experiment==="E2")assert.ok(report.facts.every(f=>report.text.includes("["+f.id+"]")));
  else {
   assert.equal(report.presentation,"reader_report",experiment);
   assert.doesNotMatch(report.text,/\[F\d+\]|SHA-256|_recomputed|_pHolm/,experiment);
  }
  if(experiment==="E4")assert.match(report.text,/логическую достижимость/);
 }
 for(const [experiment,mode,heading] of [
  ["E1","monte_carlo","Парные эффекты"],["E1","stability","функции Ляпунова"],["E1","sobol_p2","Эффекты факторов"],
  ["E2","A2_sensitivity","взаимодействий"],["E2","A3_robustness","Границы риска"],
  ["E2","A4_optimization","допустимость"],["E2","A5_dynamics","переходные режимы"],["E2","A6_queue","ожидание и обслуживание"],
 ]){
  assert.ok(experimentReport({experiment,mode},{facts:[]}).join("\n").includes(heading),mode);
 }
});
test("Russian report supplements missed mandatory facts and renders all selected evidence",async()=>{
 const p=await buildExperimentPacket(source("E2",e2())),c=await planNarrativeContext(p);
 const r=await validateNarrative(p,c,draft(c,[highlight(c.context.facts[0])]));
 assert.equal(r.coverage.mandatoryMissedByModel,2);assert.equal(r.coverage.mandatorySupplemented,2);
 assert.equal(r.coverage.renderedFacts,3);assert.equal(r.coverage.selectedEvidenceCoverage,1);
 assert.equal(r.scientificAcceptance,false);assert.equal(r.operationalApproval,false);
 assert.match(r.text,/Отчёт по результатам экспериментального исследования/);assert.match(r.text,/не определено; не заменяется нулём/);
 assert.match(r.text,/условная аналитическая граница/);
 for(const f of p.facts)assert.ok(r.text.includes("["+f.id+"]"));
});
test("semantic validator rejects causal language, false significance, foreign evidence and changed context",async()=>{
 const p=await buildExperimentPacket(source("E2",e2())),c=await planNarrativeContext(p),f=c.context.facts[0];
 for(const interpretation of ["reject_null","causes","bounded_verdict","positive_difference"]){
  await assert.rejects(validateNarrative(p,c,draft(c,[{evidenceId:f.id,interpretation}])),{code:"SEMANTIC_INTERPRETATION_INVALID"});
 }
 await assert.rejects(validateNarrative(p,c,draft(c,[{...highlight(f),text:"proven safe"}])),{code:"REPORT_SCHEMA_INVALID"});
 const altered={...c.context,mandatoryIds:[]};
 await assert.rejects(validateNarrative(p,{...c,context:altered,contextSha256:await hashJSON(altered)},draft(c,[highlight(f)])),{code:"CONTEXT_PACKET_MISMATCH"});
 const groups=evidenceGroups(p),slice=await planNarrativeContext(p,{groupIds:[groups[0].id]});
 assert.ok(slice.context.omittedFactCount>0);
 const foreign=p.facts.find(f=>!slice.context.facts.some(x=>x.id===f.id));
 await assert.rejects(validateNarrative(p,slice,draft(slice,[{evidenceId:foreign.id,interpretation:"describe"}])),{code:"EVIDENCE_REFERENCE_INVALID"});
 const report=await validateNarrative(p,slice,draft(slice,[highlight(slice.context.facts[0])]));
 assert.equal(report.coverage.omittedFacts,slice.context.omittedFactCount);assert.ok(report.coverage.scopeCoverage<1);
});
test("E4 formal verdict cannot be replaced with probability or absolute safety",async()=>{
 const p=await buildExperimentPacket(source("E4",executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7}))),c=await planNarrativeContext(p);
 const v=c.context.facts.find(f=>f.metric==="verdict");
 assert.equal(v.allowedInterpretation,"bounded_verdict");
 await assert.rejects(validateNarrative(p,c,draft(c,[{evidenceId:v.id,interpretation:"reject_null"}])),{code:"SEMANTIC_INTERPRETATION_INVALID"});
 const r=await validateNarrative(p,c,draft(c,[highlight(v)]));
 assert.match(r.text,/в пределах проверенного горизонта/);
});
test("statistical logic handles p above, below and exactly alpha without implying equivalence",()=>{
 const f={kind:"adjusted_p",unit:"p_value",alpha:.05,value:.01,assumptions:["paired"],metric:"x",scope:{group:"paired_effect"}};
 assert.equal(interpretationFor(f,"E3"),"reject_null");
 assert.equal(interpretationFor({...f,value:.06},"E3"),"not_reject_null");
 assert.equal(interpretationFor({...f,value:.05},"E3"),"threshold_boundary");
 assert.equal(interpretationFor(f,"E2"),"describe");
 assert.equal(interpretationFor(f,"E4"),"describe");
});
test("negative signed effect cannot be relabeled as positive or statistically significant",async()=>{
 const p=await buildExperimentPacket(source("E3",executeStudy("probgraph",{runs:4,agents:8,steps:3})));
 const f=p.facts.find(f=>f.metric==="reductionDanger"&&f.kind==="estimate");
 const body={...p,facts:p.facts.map(x=>x.id===f.id?{...x,value:-.1}:x)};delete body.packetSha256;
 // Synthetic modified registry for a semantic unit test; not an authentic source export.
 const fixture={...body,packetSha256:await hashJSON(body)},g=evidenceGroups(fixture).find(g=>g.factIds.includes(f.id));
 const c=await planNarrativeContext(fixture,{groupIds:[g.id]});
 const selected=c.context.facts.find(x=>x.id===f.id);assert.equal(selected.allowedInterpretation,"negative_difference");
 await assert.rejects(validateNarrative(fixture,c,draft(c,[{evidenceId:f.id,interpretation:"positive_difference"}])),{code:"SEMANTIC_INTERPRETATION_INVALID"});
});
test("internal narrative engine retains quota and data-policy guards",async()=>{
 let calls=0,reservations=0;
 const gateway=createGateway({runtime:"local",reserve:async()=>{reservations++;return true;},connections:[{providerId:"ollama",connectionId:"fixture",models:[{modelId:"fixture",executionLocation:"local",verifiedLocal:true,freeVerified:true}],adapter:{generate:async({messages,temperature})=>{
  calls++;assert.equal(temperature,0);
  const c=JSON.parse(messages[1].content);return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[highlight(c.facts[0])]})};
 }}}]});
 const o={source:source("E2",e2()),connectionId:"fixture",modelId:"fixture",dataClass:"LOCAL_ONLY",subject:"operator"};
 const r=await analyzeNarrative(gateway,o);assert.equal(r.report.coverage.renderedFacts,3);assert.equal(calls,1);assert.equal(reservations,1);
 await assert.rejects(analyzeNarrative(gateway,{...o,dataClass:"RESTRICTED"}),{code:"DATA_POLICY_DENIED"});assert.equal(calls,1);
});
