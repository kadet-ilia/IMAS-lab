import test from "node:test";
import assert from "node:assert/strict";
import {executeStudy} from "../../gui/src/research2027.js";
import {simulateRun} from "../../gui/src/trustEngine.js";
import {DEFAULTS,VERSION,validate,units,compute} from "../../gui/src/automaticDecisions/kernel.js";
import {runEvidence,presentationResults} from "../../gui/src/automaticDecisions/generalAcceptance.js";
import {runOperatorComparison} from "../../gui/src/trustT3/t3-operator-comparison.mjs";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {buildChecks,checkedText,inspectClaims,claimRequest} from "../../ai-gateway/analysis/scientificChecks.mjs";
import {prepareIsap} from "../../ai-gateway/analysis/isap.mjs";

import {experimentById} from "../../gui/src/experimentCatalog.js";
import {researchContext} from "../../ai-gateway/analysis/scientificReport.mjs";
import {makeDocx} from "../../gui/src/ai/reportExport.mjs";

test("Word export adds catalog information to legacy reports without changing their text",()=>{
 const original="Сохранённое заключение";
 const xml=new TextDecoder().decode(makeDocx(original,"E1"));
 assert.ok(xml.includes(original)&&xml.includes(experimentById("E1").article.title));
});

const seed=20260716;
const packet=(experiment,result)=>buildExperimentPacket({experiment,runId:"checked",result});
async function inspect(experiment,result,claims){
 const p=await packet(experiment,result),profile=buildChecks(p,result);
 const v=inspectClaims(profile,{claims});
 assert.equal(v.corrected,Object.keys(claims).length);
 const text=checkedText(profile,v);
 const {article,objective}=experimentById(experiment);
 const research=researchContext(p);
 const review=JSON.parse(claimRequest(profile,{}).messages[1].content).research;
 const docx=new TextDecoder().decode(makeDocx(text,experiment));
 for(const [key,value] of Object.entries({articleAuthors:article.authors,articleTitle:article.title,objective})){
  assert.ok(value);
  assert.equal(research[key],value);
  assert.equal(review[key],value);
  assert.ok(text.includes(value),experiment+" "+key);
  assert.equal(docx.split(value).length,2,experiment+" DOCX "+key);
 }
 assert.equal(text.match(/^## /gm).length,7);
 assert.doesNotMatch(text,/\b[FR]\d+\b|_pHolm|undefined|NaN/);
 assert.equal(JSON.stringify(claimRequest(profile,{}).messages).includes('"truth"'),false);
 return text;
}
test("E1 checks the marginal weighting effect separately from the combined effect",async()=>{
 const result=JSON.parse(JSON.stringify(simulateRun({seed,n_agents:50,n_byzantine:10,n_steps:200,attack_start_step:20,trim_each_side:10},"collusion",0,0,true).result));
 const text=await inspect("E1",result,{weight:"да",baseline:"нет",readmission:"нет",exact:"да"});
 assert.match(text,/абсолютные ошибки методов/);
 assert.match(text,/0,04946/);
 assert.match(text,/0,04948/);
 assert.match(text,/повторных/);
});
test("E2 rejects claims of target achievement, no false responses and significant contrasts",async()=>{
 const config=validate({...DEFAULTS,mode:"custom",groups:[2,2,2],m:40,reps:16,series:"matched",scenario:3,seed});
 const records=units(config).map(u=>compute(config,u)),audit=runEvidence(config,records,"complete");
 const result=JSON.parse(JSON.stringify({id:"uncertainty",modelVersion:VERSION,config,records,runEvidence:audit,complete:true,metricIntegrity:{valid:true},...presentationResults(records,config.alpha,audit)}));
 const text=await inspect("E2",result,{target:"да",loss:"да",falseAlarm:"да"});
 assert.match(text,/Ноль входит в 4 из 4/);
 assert.match(text,/не доказывает её недостижимость/);
});
test("E3 distinguishes frequency and extent, E5 separates direct and cascading damage, E6 checks trends",async()=>{
 const params={seed,agents:8,runs:20,steps:6};
 const spread=await inspect("E3",executeStudy("probgraph",params),{frequency:"да",extent:"да"});
 assert.match(spread,/71,25 %/);
 const damage=await inspect("E5",executeStudy("cascade",params),{direct:"да",majority:"да",danger:"нет"});
 assert.match(damage,/A1, A2, A3, A4/);
 const risk=await inspect("E6",executeStudy("misinformation",{...params,agents:7}),{majority:"да",trend:"да",risk:"да",significance:"да"});
 assert.match(risk,/показатель правильности снизился/);
});
test("E4 replays the path and does not infer uniqueness",async()=>{
 const result=executeStudy("petri",{runs:1,agents:7,steps:3});
 const text=await inspect("E4",result,{unique:"да",transfers:"да"});
 assert.match(text,/последующих передач — 2/);
 result.witness[1]="t=1: передача A1 → A7";
 await assert.rejects(packet("E4",result),{code:"SOURCE_AUDIT_FAILED"});
});
test("E7 rechecks phase counts, completeness and paired deltas on the actual simulator",async()=>{
 const design={protocol:"comparison",seed:20261225,runs:1,beta:.1};
 const r={version:"T3-E1-1",mode:"t3",design,operationalAuthorization:false,...runOperatorComparison(design)};
 await inspect("E7",r,{all:"да"});
 const plan=await prepareIsap({experiment:"E7",result:r,runId:"t3"});
 assert.equal(plan.identity.profileId,"e7.comparison");
 for(const mutate of [x=>x.rows.pop(),x=>x.rows[0].phases.operational.correctCount++,x=>x.contrasts[1].deltaLoss.mean+=.1]){
  const altered=structuredClone(r);mutate(altered);
  await assert.rejects(packet("E7",altered),{code:"SOURCE_AUDIT_FAILED"});
 }
});
