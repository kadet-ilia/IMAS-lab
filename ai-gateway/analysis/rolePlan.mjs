import {GatewayError} from "../core/gateway.mjs";
import {hashJSON} from "./canonical.mjs";
import {buildRoleRegistry} from "./roleRegistry.mjs";
import {ROLES} from "./localBenchmark.mjs";
const fail=code=>{throw new GatewayError(code);};

// Offline planning only. A benchmark is not a credential, runtime authorization,
// proof of model weights or independent scientific qualification.
export async function buildRolePlan({report,journal,assignments}){
 if(!assignments||typeof assignments!=="object"||Array.isArray(assignments)||
    Object.keys(assignments).length!==ROLES.length||
    ROLES.some(role=>!Object.hasOwn(assignments,role)||typeof assignments[role]!=="string"))fail("BAD_ROLE_ASSIGNMENTS");
 const registry=await buildRoleRegistry([{report,journal}]);
 if(!report.completed)fail("ROLE_SERIES_INCOMPLETE");
 const selected=ROLES.map(role=>{
  const passport=registry.models.find(p=>p.modelId===assignments[role]&&p.connectionId===report.plan.connectionId);
  const series=passport?.series[0];
  if(!series?.preliminaryRoleCandidates.includes(role))fail("ROLE_MODEL_NOT_QUALIFIED");
  return {role,connectionId:passport.connectionId,modelId:passport.modelId,
   evidenceReportSha256:series.reportSha256,
   localOnlyTransportVerified:series.localOnlyTransportVerified,
   metrics:series.metrics,caseEvidence:series.cases.filter(c=>registry.roles.find(r=>r.role===role).caseIds.includes(c.caseId))};
 });
 const critic=selected.find(r=>r.role==="critic");
 if(selected.some(r=>r.role!=="critic"&&r.modelId===critic.modelId))fail("ROLE_CRITIC_NOT_DISTINCT");
 const distinctModelCount=new Set(selected.map(r=>r.modelId)).size;
 const plan={
  schemaVersion:"imas-reviewed-role-plan-v1",
  benchmarkReportSha256:report.reportSha256,
  benchmarkSuiteSha256:report.metadata.suiteSha256,
  connectionId:report.plan.connectionId,
  sourceCommit:report.metadata.sourceCommit??null,
  benchmarkTransport:report.metadata.transport,
  assignmentMethod:"manual_explicit",
  assignmentStatus:"candidate_plan_only",
  roles:selected,
  distinctModelCount,
  criticDistinctModelId:true,
  stages:[
   {id:"prepare",kind:"deterministic",dependsOn:[]},
   {id:"analyst",kind:"llm",dependsOn:["prepare"]},
   {id:"statistician",kind:"llm",dependsOn:["prepare"]},
   {id:"domain-expert",kind:"llm",dependsOn:["prepare"]},
   {id:"critic",kind:"llm",dependsOn:["analyst","statistician","domain-expert"]},
   {id:"reconcile",kind:"deterministic",dependsOn:["critic"]},
   {id:"editor",kind:"llm",dependsOn:["reconcile"]},
   {id:"verify",kind:"deterministic",dependsOn:["editor"]},
  ],
  dispatchPolicy:"not_implemented_sequential_planned",
  scientificAcceptance:false,operationalApproval:false,executionAuthorized:false,
  limitations:["Distinct model IDs do not establish independent weights or errors","Fixed synthetic cases do not establish scientific qualification","Current model identity, locality, permissions and transport must be revalidated before execution","This plan grants no authorization to execute or transmit research data"],
 };
 return {...plan,planSha256:await hashJSON(plan)};
}
