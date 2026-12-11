import {GatewayError} from "../core/gateway.mjs";
import {benchmarkCoverage, verifyBenchmarkReport} from "./benchmarkResume.mjs";
import {CASES, ROLES, summarizeBenchmark} from "./localBenchmark.mjs";

// Each series is evaluated independently. A resumed series and its parent share observations.
export async function buildRoleRegistry(series) {
 const models = new Map();
 const sources = new Set();
 for await (const {report, journal} of series) {
  const plan = await verifyBenchmarkReport(report, journal);
  if (sources.has(report.reportSha256)) continue;
  sources.add(report.reportSha256);

  const metadata = report.metadata;
  const summary = summarizeBenchmark(plan, report.rows);
  const coverage = benchmarkCoverage(plan, report.rows);
  for (const [index, result] of summary.models.entries()) {
   const {modelId} = result;
   const key = JSON.stringify([plan.connectionId, modelId]);
   if (!models.has(key)) models.set(key, {connectionId: plan.connectionId, modelId, series: []});
   const rows = report.rows.filter(row => row.modelId === modelId);
   const {modelId: _, ...metrics} = coverage.models[index];
   const parentHash = metadata.resume?.parentReportSha256;
   models.get(key).series.push({
    reportSha256: report.reportSha256,
    parentReportSha256: typeof parentHash === "string" && /^[a-f0-9]{64}$/.test(parentHash)
     ? parentHash : null,
    recoveredFromJournal: metadata.recovery !== undefined,
    protocol: {
     suiteSha256: metadata.suiteSha256,
     gatewayVersion: metadata.gatewayVersion ?? null,
     sourceCommit: metadata.sourceCommit ?? null,
     repeat: plan.repeat,
     maxOutputTokens: plan.maxOutputTokens,
     timeoutMs: metadata.timeoutMs,
     transport: metadata.transport,
    },
    seriesCompleted: report.completed,
    stopCode: report.stopCode,
    metrics,
    localOnlyTransportVerified: result.localOnlyTransportVerified,
    preliminaryRoleCandidates: result.roleCandidates,
    cases: CASES.map(({id}) => {
     const attempts = rows.filter(row => row.caseId === id);
     return {
      caseId: id,
      attempted: attempts.length,
      exact: attempts.filter(row => row.exactCorrect).length,
     };
    }),
   });
  }
 }
 if (sources.size === 0) throw new GatewayError("BENCHMARK_REPORT_REQUIRED");

 const passports = [...models.values()].sort((a, b) =>
  a.connectionId.localeCompare(b.connectionId, "en") || a.modelId.localeCompare(b.modelId, "en"));
 for (const passport of passports) {
  passport.series.sort((a, b) => a.reportSha256.localeCompare(b.reportSha256, "en"));
 }
 return {
  schemaVersion: "imas-role-registry-v1",
  sourceCount: sources.size,
  roles: ROLES.map(role => ({
   role,
   caseIds: CASES.filter(c => c.role === role).map(c => c.id),
   assignment: "manual_review_required",
  })),
  models: passports,
  scientificAcceptance: false,
  operationalApproval: false,
 };
}
