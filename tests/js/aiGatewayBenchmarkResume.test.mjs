import test from "node:test";
import assert from "node:assert/strict";
import {CASES,benchmarkPlan,benchmarkSuiteSha256,summarizeBenchmark} from "../../ai-gateway/analysis/localBenchmark.mjs";
import {benchmarkCoverage,recoverBenchmarkJournal,resumeBenchmark,verifyBenchmarkReport} from "../../ai-gateway/analysis/benchmarkResume.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {buildRoleRegistry} from "../../ai-gateway/analysis/roleRegistry.mjs";
import {runLocalBenchmark} from "../../gui/server/aiBenchmarkRuntime.mjs";
const plan=benchmarkPlan({connectionId:"openwebui-local",models:["fixture:local"],repeat:2});
const opts={timeoutMs:300000,transport:"plaintext",gatewayVersion:"0.4.1-dev"};
const good=t=>({...t,transport:"completed",elapsedMs:10,localOnlyTransportVerified:false,usage:null,formatCorrect:true,exactCorrect:true,correctFields:Object.keys(CASES.find(c=>c.id===t.caseId).expected).length,totalFields:Object.keys(CASES.find(c=>c.id===t.caseId).expected).length});
async function fixture(){
 const rows=[good(plan.trials[0]),{...plan.trials[1],transport:"TIMEOUT",elapsedMs:300000,localOnlyTransportVerified:false,usage:null,formatCorrect:false,exactCorrect:false,correctFields:0}];
 const metadata={id:"fixture",sourceCommit:null,schemaVersion:plan.schemaVersion,connectionId:plan.connectionId,models:plan.models,repeat:plan.repeat,caseCount:6,trialCount:12,maxGatewayCalls:24,maxReservedOutputTokens:24576,suiteSha256:await benchmarkSuiteSha256(),allowHttpSynthetic:true,scientificAcceptance:false,...opts};
 const report={metadata,plan,rows,completed:false,stopCode:"TIMEOUT",summary:summarizeBenchmark(plan,rows)};
 report.reportSha256=await hashJSON(report);
 const journal=[{type:"plan",metadata,plan},...rows.map(row=>({type:"trial",row})),{type:"summary",completed:false,stopCode:"TIMEOUT",summary:report.summary,reportSha256:report.reportSha256}];
 return {report,journal};
}
test("coverage separates absent results, format failure and timeout",()=>{
 const r=benchmarkCoverage(plan,[good(plan.trials[0]),{...good(plan.trials[1]),formatCorrect:false,exactCorrect:false,correctFields:0}]).overall;
 assert.equal(r.coverage,2/12);assert.equal(r.exactRateAmongReceived,1/2);assert.equal(r.exactRateAgainstPlan,1/12);assert.equal(r.notAttempted,10);
 assert.equal(benchmarkCoverage(plan,[]).overall.exactRateAmongReceived,null);
});
test("verify resume keeps completed observations, retries only explicitly stopped trial, records previous failure",async()=>{
 const {report,journal}=await fixture();
 assert.deepEqual(await verifyBenchmarkReport(report,journal),plan);
 const keep=await resumeBenchmark(report,journal,opts);assert.equal(keep.remainingTrials,10);
 const retry=await resumeBenchmark(report,journal,{...opts,retryStopped:true});assert.equal(retry.remainingTrials,11);assert.equal(retry.priorRows.length,1);assert.equal(retry.provenance.replacedTrial.transport,"TIMEOUT");assert.equal(retry.provenance.parentReportSha256,report.reportSha256);
 await assert.rejects(resumeBenchmark(report,journal,{...opts,timeoutMs:600000}),{code:"BENCHMARK_PROTOCOL_MISMATCH"});
 await assert.rejects(verifyBenchmarkReport({...report,stopCode:"CANCELLED"},journal),{code:"BENCHMARK_HASH_MISMATCH"});
 await assert.rejects(verifyBenchmarkReport(report,journal.slice(0,-1)),{code:"BENCHMARK_JOURNAL_MISMATCH"});
});
test("runtime resumes from exact prefix, never dispatches inherited results, keeps original failed attempt",async()=>{
 const {report,journal}=await fixture(),resume=await resumeBenchmark(report,journal,opts);
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LIVE_CHECK:"true",AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:"http://192.168.1.1:8080",AI_GATEWAY_OPENWEBUI_MODELS:"fixture:local"};
 let n=0;
 const result=await runLocalBenchmark({env,plan,priorRows:resume.priorRows,allowHttpSynthetic:true,openGateway:async()=>({gateway:{listModels:()=>[{connectionId:plan.connectionId,modelId:plan.models[0],executionLocation:"local",freeVerified:true,transportSecurity:"plaintext"}],generate:async({messages})=>{assert.equal(messages[1].content,CASES.find(c=>c.id===plan.trials[n+2].caseId).prompt);const c=CASES.find(c=>c.prompt===messages[1].content);n++;return {text:JSON.stringify(c.expected)};}},close(){}})});
 assert.equal(n,10);assert.equal(result.completed,true);assert.equal(result.rows[1].transport,"TIMEOUT");assert.equal(result.summary.models[0].passed,11);assert.deepEqual(result.summary.models[0].roleCandidates,[]);
});

test("journal recovery preserves a durable timeout and never requires the previous JSON", async () => {
 const {report, journal} = await fixture();
 const source = {id: "recovered", sourceJournalSha256: "a".repeat(64), discardedTail: true, recoveredAt: "2026-12-11"};
 const checkpoint = await recoverBenchmarkJournal(journal.slice(0, -1), source);
 const recovered = checkpoint.report;
 assert.equal(recovered.stopCode, "TIMEOUT");
 assert.deepEqual(recovered.rows, report.rows);
 assert.equal(recovered.metadata.recovery.sourceJournalSha256, source.sourceJournalSha256);
 assert.equal(recovered.metadata.recovery.discardedTail, true);
 assert.equal((await resumeBenchmark(recovered, checkpoint.journal, opts)).remainingTrials, 10);
 const withSummary = await recoverBenchmarkJournal(journal, source);
 assert.equal(withSummary.report.metadata.recovery.declaredReportSha256, report.reportSha256);
 await assert.rejects(recoverBenchmarkJournal([journal[0], journal[2]], source), {code: "BAD_BENCHMARK_ROWS"});
 await assert.rejects(recoverBenchmarkJournal([
  {...journal[0], metadata: {...report.metadata, resume: {inheritedCount: 2}}}, journal[1],
 ], source), {code: "BENCHMARK_JOURNAL_MISMATCH"});
});

test("registry retains independent candidate evidence without pooling or approving models", async () => {
 const incomplete = await fixture();
 const rows = plan.trials.map(good);
 const complete = await recoverBenchmarkJournal([
  incomplete.journal[0], ...rows.map(row => ({type: "trial", row})),
 ], {id: "complete", sourceJournalSha256: "b".repeat(64), discardedTail: false, recoveredAt: "2026-12-11"});
 const registry = await buildRoleRegistry([incomplete, complete, complete]);
 assert.deepEqual(await buildRoleRegistry([complete, incomplete]), registry);
 assert.equal(registry.sourceCount, 2);
 assert.equal(registry.scientificAcceptance, false);
 assert.equal(registry.operationalApproval, false);
 assert.ok(registry.roles.every(role => role.assignment === "manual_review_required"));
 const passport = registry.models[0];
 assert.equal(passport.connectionId, "openwebui-local");
 const candidateEvidence = passport.series.find(series => series.seriesCompleted);
 assert.equal(candidateEvidence.preliminaryRoleCandidates.length, 5);
 assert.equal(candidateEvidence.localOnlyTransportVerified, false);
 assert.equal(candidateEvidence.recoveredFromJournal, true);
 const stoppedEvidence = passport.series.find(series => !series.seriesCompleted);
 assert.deepEqual(stoppedEvidence.preliminaryRoleCandidates, []);
 assert.equal(stoppedEvidence.metrics.coverage, 2 / 12);
 await assert.rejects(buildRoleRegistry([{...incomplete, journal: incomplete.journal.slice(0, -1)}]), {
  code: "BENCHMARK_JOURNAL_MISMATCH",
 });
});
