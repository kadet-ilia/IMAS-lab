import test from "node:test";
import assert from "node:assert/strict";
import {experimentById} from "../../gui/src/experimentCatalog.js";
import {executeStudy} from "../../gui/src/research2027.js";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {generateScientificReport} from "../../ai-gateway/analysis/scientificReport.mjs";
import {analyzeIsap,prepareIsap} from "../../ai-gateway/analysis/isap.mjs";
const request={connectionId:"ollama-local",modelId:"fixture",dataClass:"LOCAL_ONLY",maxOutputTokens:2048};
const source=experiment=>({experiment,runId:"research",sourceCommit:"a".repeat(40),
 result:JSON.parse(JSON.stringify(experiment==="E4"?executeStudy("petri",{runs:1,agents:7,steps:3}):executeStudy("probgraph",{runs:4,agents:8,steps:3})))});
const prose={interpretation:"Изменение условий влияет на распространение воздействия в сети.",limitations:"Вывод ограничен конфигурацией сети.",conclusion:"Следует проверить результат при изменении структуры связей."};
const mock=fn=>({generate:async({messages},options)=>{
 const c=JSON.parse(messages[1].content);
 assert.deepEqual(messages.map(x=>x.role),["system","user"]);
 if(c.questions)return {text:JSON.stringify({claims:Object.fromEntries(Object.keys(c.questions).map(id=>[id,"да"])),focus:Object.keys(c.questions)[0],next:"first"}),usage:{inputTokens:123,outputTokens:20}};
 const {article,objective}=experimentById(c.experiment);
 assert.equal(c.research.articleAuthors,article.authors);
 assert.equal(c.research.articleTitle,article.title);
 assert.equal(c.research.objective,objective);
 assert.ok(c.configuration.agents&&c.research.topic&&c.research.objective);
 return {text:JSON.stringify({...prose,references:[c.entries[0].id],...fn(c,options)}),usage:{inputTokens:123,outputTokens:20}};
}});
test("all facts and raw sections reach the local analyst, all intermediate conclusions reach synthesis",async()=>{
 const s=source("E3"),p=await buildExperimentPacket(s),rows=[],seen=new Set();
 const {report,generated,attempts}=await generateScientificReport(mock((c,o)=>{
  assert.ok([16384,32768].includes(o.contextTokens));
  for(const entry of c.entries){rows.push(entry);seen.add(entry.id);}
 }),p,request,{sourceResult:s.result,maxBytes:48000});
 assert.ok(p.facts.every(f=>seen.has(f.id)));
 assert.ok(Object.keys(s.result).every(k=>k==="config"||rows.some(e=>e.path?.[0]===k)));
 assert.ok(report.audit.stages.slice(0,-1).every(r=>seen.has(r.id)));
 assert.ok(attempts>1&&report.audit.stages.at(-1).conclusion===prose.conclusion);
 assert.ok(!report.text.includes(prose.conclusion)&&report.text.includes("поправки Холма"));
 assert.equal(generated.usage.inputTokens,attempts*123);
 assert.equal(generated.usage.outputTokens,attempts*20);
});
test("rejects foreign references, changed sources and incorrect isolation policy",async()=>{
 const s=source("E4"),p=await buildExperimentPacket(s);
 for(const invalid of [{conclusion:"Доказано отсутствие альтернативных путей."},{references:["fake"]},{interpretation:"В модели используется обязательная изоляция."}]){
  await assert.rejects(generateScientificReport(mock(()=>invalid),p,request,{sourceResult:s.result,maxBytes:48000}),{code:"REPORT_FORMAT_FAILED"});
 }
 await assert.rejects(generateScientificReport(mock(()=>{}),p,request,{sourceResult:{...s.result,processed:9999},maxBytes:48000}),{code:"PACKET_HASH_MISMATCH"});
});
test("E4 quotes the computed witness instead of an invented chain",async()=>{
 const s=source("E4"),p=await buildExperimentPacket(s);
 const {report}=await generateScientificReport(mock(()=>({interpretation:"Доказана достижимость порога. Агент А2 передал воздействие А3.",limitations:"Отсутствие других найденных путей не доказывает уникальности."})),p,request,{sourceResult:s.result,maxBytes:48000});
 assert.ok(report.text.includes(s.result.witness.at(-1)));
 assert.doesNotMatch(report.text,/Агент А2 передал|Отсутствие других найденных путей/);
 assert.equal(report.audit.verification.decisions.find(x=>x.id==="unique").status,"corrected");
});
test("external requests include evidence only, even when the raw journal fits",async()=>{
 const s=source("E4"),p=await buildExperimentPacket(s);
 const {report}=await generateScientificReport(mock(c=>{
  assert.ok(c.entries.every(e=>e.id.startsWith("F")));
  assert.equal(c.formal.witness,undefined);
 }),p,{...request,connectionId:"openrouter-default",dataClass:"PUBLIC",externalConsent:true},{sourceResult:s.result,maxBytes:48000});
 assert.equal(report.coverage.completeSourceCoverage,false);
});
test("ISAP synthesis consumes conclusions and cited evidence from every completed block",async()=>{
 const s=source("E3"),plan=await prepareIsap(s),ids=[];
 const gateway={listModels:()=>[{...request,verifiedLocal:true,executionLocation:"local"}],generate:async({messages})=>{
  const c=JSON.parse(messages[1].content);
  assert.equal(c.experimentInput.agents,8);
  if(c.block.id==="synthesis"){
   assert.deepEqual(c.blockConclusions.flatMap(x=>x.evidenceIds),ids);
   assert.deepEqual(c.block.evidence.map(e=>e.id),ids);
  }else ids.push(c.block.evidence.at(-1).id);
  const item={text:prose.conclusion,evidenceIds:[c.block.evidence.at(-1).id]};
  return {text:JSON.stringify({contextSha256:c.contextSha256,blockId:c.block.id,observations:[item],interpretation:item,limitations:item,conclusion:item})};
 }};
 const report=await analyzeIsap(gateway,{source:s,...request,expectedPlanSha256:plan.planSha256});
 assert.ok(ids.length>1&&report.text.includes("поправки Холма")&&!report.text.includes(prose.conclusion));
});
test("E5 and E6 keep all rows and paired trials with the default output budget",async()=>{
 for(const [experiment,id,agents] of [["E5","cascade",8],["E6","misinformation",7]]){
  const result=JSON.parse(JSON.stringify(executeStudy(id,{runs:12,agents,steps:6})));
  const p=await buildExperimentPacket({experiment,result,runId:"research"});
  const seen=new Set(),sections=new Set();
  const {report}=await generateScientificReport(mock(c=>{
   for(const e of c.entries){seen.add(e.id);if(e.path)sections.add(e.path[0]);}
  }),p,{...request,maxOutputTokens:4096},{sourceResult:result,maxBytes:48000});
  assert.ok(report.audit.raw&&sections.has(experiment==="E5"?"pairedRuns":"scenarioMetrics")&&p.facts.every(f=>seen.has(f.id)));
 }
});
