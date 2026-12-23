import test from "node:test";
import assert from "node:assert/strict";
import {CASES,ROLES,benchmarkPlan,benchmarkSuiteSha256,summarizeBenchmark} from "../../ai-gateway/analysis/localBenchmark.mjs";
import {buildRolePlan} from "../../ai-gateway/analysis/rolePlan.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {prepareIsap,analyzeIsap} from "../../ai-gateway/analysis/isap.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {executeStudy} from "../../gui/src/research2027.js";
const models=["fixture:a","fixture:b","fixture:c"];
const assignments={"analyst":"fixture:a","statistician":"fixture:a","domain-expert":"fixture:c","critic":"fixture:b","editor":"fixture:a"};
async function pair({incomplete=false,wrong=false,local=false}={}){
 const plan=benchmarkPlan({connectionId:local?"ollama-local":"openwebui-local",models,repeat:2});
 const rows=plan.trials.slice(0,incomplete?12:undefined).map(t=>{
  const n=Object.keys(CASES.find(c=>c.id===t.caseId).expected).length;
  const exact=!(wrong&&t.modelId==="fixture:b"&&t.caseId==="B04");
  return {...t,transport:"completed",elapsedMs:10,localOnlyTransportVerified:local,usage:null,formatCorrect:true,exactCorrect:exact,correctFields:exact?n:n-1,totalFields:n};
 });
 const metadata={id:"fixture",schemaVersion:plan.schemaVersion,connectionId:plan.connectionId,models:plan.models,repeat:plan.repeat,caseCount:6,trialCount:plan.trials.length,maxGatewayCalls:plan.maxGatewayCalls,maxReservedOutputTokens:plan.maxReservedOutputTokens,suiteSha256:await benchmarkSuiteSha256(),transport:local?"local_or_tls":"plaintext",allowHttpSynthetic:!local,scientificAcceptance:false,timeoutMs:300000,gatewayVersion:"0.4.1-dev"};
 const report={metadata,plan,rows,completed:!incomplete,stopCode:incomplete?"CANCELLED":null,summary:summarizeBenchmark(plan,rows)};
 report.reportSha256=await hashJSON(report);
 return {report,journal:[{type:"plan",metadata,plan},...rows.map(row=>({type:"trial",row})),{type:"summary",completed:report.completed,stopCode:report.stopCode,summary:report.summary,reportSha256:report.reportSha256}]};
}
test("manual role plan binds verified evidence, uses distinct critic and cannot authorize execution",async()=>{
 const p=await pair(),r=await buildRolePlan({...p,assignments});
 assert.deepEqual(r.roles.map(x=>x.role),ROLES);
 assert.equal(r.distinctModelCount,3);
 assert.equal(r.benchmarkReportSha256,p.report.reportSha256);
 assert.equal(r.roles.every(x=>x.localOnlyTransportVerified===false),true);
 assert.equal(r.executionAuthorized,false);assert.equal(r.operationalApproval,false);
 assert.equal(r.scientificAcceptance,false);
 assert.deepEqual(r.stages.at(-1),{id:"verify",kind:"deterministic",dependsOn:["editor"]});
 const {planSha256,...body}=r;assert.equal(await hashJSON(body),planSha256);
});
test("rejects unqualified or unknown models and reused critic",async()=>{
 const p=await pair();
 await assert.rejects(buildRolePlan({...p,assignments:{...assignments,critic:"fixture:a"}}),{code:"ROLE_CRITIC_NOT_DISTINCT"});
 await assert.rejects(buildRolePlan({...p,assignments:{...assignments,editor:"unknown"}}),{code:"ROLE_MODEL_NOT_QUALIFIED"});
 await assert.rejects(buildRolePlan({...await pair({wrong:true}),assignments}),{code:"ROLE_MODEL_NOT_QUALIFIED"});
 await assert.rejects(buildRolePlan({...await pair({incomplete:true}),assignments}),{code:"ROLE_SERIES_INCOMPLETE"});
 await assert.rejects(buildRolePlan({...p,assignments:{...assignments,extra:"fixture:a"}}),{code:"BAD_ROLE_ASSIGNMENTS"});
});
test("rejects mismatched source hash and journal rather than trusting supplied scores",async()=>{
 const p=await pair();
 await assert.rejects(buildRolePlan({...p,report:{...p.report,stopCode:"TIMEOUT"},assignments}),{code:"BENCHMARK_HASH_MISMATCH"});
 await assert.rejects(buildRolePlan({...p,journal:p.journal.slice(0,-1),assignments}),{code:"BENCHMARK_JOURNAL_MISMATCH"});
});
test("ISAP executes the manually reviewed roles with the pinned revisions and shared evidence",async()=>{
 const rolePlan=await buildRolePlan({...await pair({local:true}),assignments});
 const source={experiment:"E4",runId:"role-test",result:executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7})};
 const plan=await prepareIsap(source),contexts=[];
 const modelRevisions=Object.fromEntries(models.map((id,i)=>[id,String(i).repeat(64)]));
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{
  providerId:"ollama",connectionId:"ollama-local",models:models.map(modelId=>({modelId,executionLocation:"local",verifiedLocal:true,modelRevision:modelRevisions[modelId]})),
  adapter:{generate:async({modelId,messages})=>{
   const context=JSON.parse(messages[1].content);contexts.push({modelId,context});
   const item={text:"Наблюдение по формальной достижимости.",evidenceIds:[context.block.evidence[0].id]};
   return {text:JSON.stringify({contextSha256:context.contextSha256,blockId:context.block.id,observations:[item],interpretation:item,limitations:item,conclusion:item})};
  }},
 }]});
 const options={source,connectionId:"ollama-local",modelId:"fixture:a",expectedPlanSha256:plan.planSha256,rolePlan,modelRevisions};
 await assert.rejects(analyzeIsap(gateway,{...options,modelRevisions:{...modelRevisions,"fixture:a":"f".repeat(64)}}),{code:"ROLE_MODEL_REVISION_CHANGED"});
 assert.equal(contexts.length,0);
 const report=await analyzeIsap(gateway,options);
 const critic=contexts.find(r=>r.context.role==="critic");
 assert.equal(critic.modelId,"fixture:b");
 assert.deepEqual(critic.context.block.evidence,plan.requests.at(-1).context.block.evidence);
 assert.deepEqual(critic.context.previous.map(r=>r.role),ROLES.slice(0,3));
 assert.deepEqual(report.modelRevisions,modelRevisions);
 assert.equal(report.reconciliation.semanticAgreementVerified,false);
});
