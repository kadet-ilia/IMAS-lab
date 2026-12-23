import {GatewayError} from "../core/gateway.mjs";
import {canonicalJSON,hashJSON} from "./canonical.mjs";
import {CASES,benchmarkPlan,benchmarkSuiteSha256,isBenchmarkStopCode,summarizeBenchmark} from "./localBenchmark.mjs";
const fail=code=>{throw new GatewayError(code);};
const same=(a,b)=>canonicalJSON(a)===canonicalJSON(b);
const trialKey=({modelId,caseId,repeat})=>({modelId,caseId,repeat});
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export function benchmarkCoverage(plan,rows){
 const summarize=(rr,expected)=>{
  const received=rr.filter(r=>r.transport==="completed"),formatted=received.filter(r=>r.formatCorrect===true),correct=received.filter(r=>r.exactCorrect===true);
  return {expected,attempted:rr.length,notAttempted:expected-rr.length,received:received.length,transportFailures:rr.length-received.length,formatCorrect:formatted.length,exactCorrect:correct.length,coverage:rr.length/expected,transportSuccessRate:rr.length?received.length/rr.length:null,formatRateAmongReceived:received.length?formatted.length/received.length:null,exactRateAmongReceived:received.length?correct.length/received.length:null,exactRateAmongAttempted:rr.length?correct.length/rr.length:null,exactRateAgainstPlan:correct.length/expected};
 };
 return {overall:summarize(rows,plan.trials.length),models:plan.models.map(modelId=>({modelId,...summarize(rows.filter(r=>r.modelId===modelId),plan.repeat*CASES.length)}))};
}
export function checkPrefix(plan,rows){
 if(!Array.isArray(rows)||rows.length>plan.trials.length)fail("BAD_BENCHMARK_ROWS");
 for(let i=0;i<rows.length;i++){
  const r=rows[i],c=CASES.find(x=>x.id===plan.trials[i].caseId),n=Object.keys(c.expected).length;
  if(!plain(r)||!same(trialKey(r),plan.trials[i])||typeof r.transport!=="string"||! /^(completed|[A-Z_]{1,80})$/.test(r.transport)||!Number.isSafeInteger(r.elapsedMs)||r.elapsedMs<0||typeof r.localOnlyTransportVerified!=="boolean"||typeof r.formatCorrect!=="boolean"||typeof r.exactCorrect!=="boolean"||!Number.isInteger(r.correctFields)||r.correctFields<0||r.correctFields>n)fail("BAD_BENCHMARK_ROWS");
  if(r.transport==="completed"){
   if(r.totalFields!==n||r.exactCorrect!==(r.formatCorrect&&r.correctFields===n)||!r.formatCorrect&&r.correctFields!==0)fail("BAD_BENCHMARK_ROWS");
  }else if(r.formatCorrect||r.exactCorrect||r.correctFields!==0||r.usage!==null)fail("BAD_BENCHMARK_ROWS");
 }
 return rows;
}
async function verifyProtocol(m,plan){
 const p=benchmarkPlan(plan);
 if(!same(p,plan)||m.schemaVersion!==p.schemaVersion||m.connectionId!==p.connectionId||!same(m.models,p.models)||m.repeat!==p.repeat||m.trialCount!==p.trials.length||m.caseCount!==CASES.length||m.maxGatewayCalls!==p.maxGatewayCalls||m.maxReservedOutputTokens!==p.maxReservedOutputTokens||m.suiteSha256!==await benchmarkSuiteSha256()||!["plaintext","local_or_tls"].includes(m.transport)||typeof m.allowHttpSynthetic!=="boolean"||!Number.isInteger(m.timeoutMs)||m.timeoutMs<120000||m.timeoutMs>600000||m.scientificAcceptance!==false)fail("BENCHMARK_PROTOCOL_MISMATCH");
 return p;
}

function verifyTransport(m,rows){
 if(m.transport==="plaintext"&&(!m.allowHttpSynthetic||rows.some(r=>r.localOnlyTransportVerified)))fail("BAD_BENCHMARK_REPORT");
}

export async function verifyBenchmarkReport(report,journal){
 if(!plain(report)||!plain(report.metadata)||!plain(report.plan)||!sha(report.reportSha256))fail("BAD_BENCHMARK_REPORT");
 const {reportSha256,...body}=report;
 if(await hashJSON(body)!==reportSha256)fail("BENCHMARK_HASH_MISMATCH");
 const m=report.metadata,p=await verifyProtocol(m,report.plan);
 checkPrefix(p,report.rows);
 if(!same(summarizeBenchmark(p,report.rows),report.summary)||typeof report.completed!=="boolean"||report.completed!==(report.rows.length===p.trials.length&&report.stopCode===null))fail("BAD_BENCHMARK_REPORT");
 if(report.coverage!==undefined&&!same(report.coverage,benchmarkCoverage(p,report.rows)))fail("BAD_BENCHMARK_REPORT");
 verifyTransport(m,report.rows);
 if(!Array.isArray(journal)||journal.length!==report.rows.length+2||!same(journal[0],{type:"plan",metadata:m,plan:p})||!same(journal.slice(1,-1),report.rows.map(row=>({type:"trial",row})))||!same(journal.at(-1),{type:"summary",completed:report.completed,stopCode:report.stopCode,summary:report.summary,reportSha256}))fail("BENCHMARK_JOURNAL_MISMATCH");
 return p;
}

export async function recoverBenchmarkJournal(journal, {id, sourceJournalSha256, discardedTail, recoveredAt}) {
 const [header, ...entries] = journal;
 if (header?.type !== "plan" || !plain(header.metadata) || !plain(header.plan)) {
  fail("BENCHMARK_JOURNAL_MISMATCH");
 }
 const plan = await verifyProtocol(header.metadata, header.plan);
 const ending = entries.at(-1)?.type === "summary" ? entries.pop() : null;
 if (entries.some(entry => entry?.type !== "trial")) fail("BENCHMARK_JOURNAL_MISMATCH");
 const rows = checkPrefix(plan, entries.map(entry => entry.row));
 verifyTransport(header.metadata, rows);
 // A child can crash while copying inherited trials. Refuse to replay that ambiguous prefix.
 const inheritedCount = header.metadata.resume?.inheritedCount ?? 0;
 if (!Number.isInteger(inheritedCount) || inheritedCount < 0 || inheritedCount > rows.length ||
     rows.slice(inheritedCount, -1).some(row => isBenchmarkStopCode(row.transport))) {
  fail("BENCHMARK_JOURNAL_MISMATCH");
 }
 const summary = summarizeBenchmark(plan, rows);
 const lastCode = rows.at(-1)?.transport;
 const terminalFailure = rows.length > inheritedCount && isBenchmarkStopCode(lastCode);
 let stopCode = terminalFailure ? lastCode : rows.length < plan.trials.length ? "PROCESS_INTERRUPTED" : null;
 if (ending) {
  if (!sha(ending.reportSha256) || !same(ending.summary, summary) ||
      (terminalFailure ? ending.stopCode !== lastCode :
       !(rows.length === plan.trials.length ? ending.stopCode === null :
         ["CANCELLED", "PROCESS_INTERRUPTED"].includes(ending.stopCode))) ||
      ending.completed !== (rows.length === plan.trials.length && ending.stopCode === null)) {
   fail("BENCHMARK_JOURNAL_MISMATCH");
  }
  stopCode = ending.stopCode;
 }
 const metadata = {
  ...header.metadata,
  id,
  recovery: {
   sourceId: header.metadata.id,
   sourceJournalSha256,
   declaredReportSha256: ending?.reportSha256 ?? null,
   discardedTail,
   recoveredAt,
  },
 };
 const completed = rows.length === plan.trials.length && stopCode === null;
 const report = {
  metadata, plan, rows, completed, stopCode, summary,
  coverage: benchmarkCoverage(plan, rows),
  limitations: ["Recovered from a journal without a verified original JSON report", "Synthetic benchmark observations only"],
 };
 report.reportSha256 = await hashJSON(report);
 return {
  report,
  journal: [
   {type: "plan", metadata, plan},
   ...rows.map(row => ({type: "trial", row})),
   {type: "summary", completed, stopCode, summary, reportSha256: report.reportSha256},
  ],
 };
}
export async function resumeBenchmark(report,journal,{retryStopped=false,timeoutMs,transport,gatewayVersion}={}){
 const plan=await verifyBenchmarkReport(report,journal);
 if(report.completed||report.stopCode===null)fail("BENCHMARK_NOT_RESUMABLE");
 if(timeoutMs!==report.metadata.timeoutMs||transport!==report.metadata.transport||gatewayVersion!==report.metadata.gatewayVersion)fail("BENCHMARK_PROTOCOL_MISMATCH");
 const rows=report.rows.slice();
 let replacedTrial=null;
 if(retryStopped){
  const last=rows.at(-1);
  if(!last||last.transport!==report.stopCode||last.transport==="completed")fail("BENCHMARK_RETRY_NOT_ALLOWED");
  replacedTrial=rows.pop();
 }
 if(rows.length===plan.trials.length)fail("BENCHMARK_NOT_RESUMABLE");
 return {plan,priorRows:rows,provenance:{parentId:report.metadata.id,parentReportSha256:report.reportSha256,parentSourceCommit:report.metadata.sourceCommit??null,previousStopCode:report.stopCode,inheritedCount:rows.length,replacedTrial},remainingTrials:plan.trials.length-rows.length};
}
