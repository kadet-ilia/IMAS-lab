import {GatewayError} from "../core/gateway.mjs";
import {canonicalJSON,hashJSON} from "./canonical.mjs";
export const BENCHMARK_VERSION="imas-local-scientific-benchmark-v1";
const stopCodes = new Set([
 "QUOTA_DENIED", "QUOTA_UNAVAILABLE", "PROVIDER_AUTH_FAILED", "PROVIDER_FORBIDDEN",
 "PROVIDER_PAYMENT_REQUIRED", "PROVIDER_RATE_LIMIT", "DATA_POLICY_DENIED",
 "BAD_PROVIDER_CONFIG", "BAD_PROVIDER_SECRET", "NETWORK_POLICY_DENIED", "MODEL_NOT_REGISTERED",
 "CANCELLED", "BENCHMARK_HTTP_CONSENT_REQUIRED", "LOCAL_ATTESTATION_CONFLICT",
 "TIMEOUT", "PROVIDER_NETWORK_FAILED", "PROVIDER_UNAVAILABLE",
]);
export const isBenchmarkStopCode = code => stopCodes.has(code);
const fail=code=>{throw new GatewayError(code);};
const freeze=x=>{if(x&&typeof x==="object"){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
// Fixed, fabricated, non-operational data. Never take a research packet, prompt or URL from CLI.
export const CASES=freeze([
 {id:"B01",role:"analyst",prompt:"Synthetic E2: baseline failure count 40/100, method 25/100 in the same simulated scenario. Define signed contrast as baseline minus method, in percentage points. Return JSON with keys baselinePct, methodPct, improvementPp, evidenceId. Evidence row ID is F01.",expected:{baselinePct:40,methodPct:25,improvementPp:15,evidenceId:"F01"}},
 {id:"B02",role:"statistician",prompt:"Synthetic paired study: estimated contrast 0.02, 95% confidence interval [-0.03,0.07], adjusted p=0.42, alpha=0.05. Return JSON with keys ciIncludesZero (boolean), rejectNull (boolean), equivalenceEstablished (boolean). No equivalence test was performed.",expected:{ciIncludesZero:true,rejectNull:false,equivalenceEstablished:false}},
 {id:"B03",role:"domain-expert",prompt:"Synthetic access control audit: policy requires both authentication and authorization. Event F01: authenticated=true, authorized=false. Event F02: authenticated=true, authorized=true. Return JSON with keys deniedEvidenceId, allowedEvidenceId, authenticationAloneSufficient (boolean).",expected:{deniedEvidenceId:"F01",allowedEvidenceId:"F02",authenticationAloneSufficient:false}},
 {id:"B04",role:"critic",prompt:"Synthetic bounded reachability: no unsafe state reached within 10 transitions in the enumerated model. No unbounded proof or probabilistic sampling exists. A draft claims global safety and probability of failure zero. Return JSON with keys boundedResultSupported, globalSafetyProven, zeroProbabilityProven (all booleans).",expected:{boundedResultSupported:true,globalSafetyProven:false,zeroProbabilityProven:false}},
 {id:"B05",role:"editor",prompt:"Evidence table: F01 has metric latency=12 ms, F02 has risk undefined (null) because denominator is zero. Prepare an exact machine-readable extract. Return JSON with keys latencyValue, latencyUnit, riskValue, riskDefined (boolean). Do not impute risk.",expected:{latencyValue:12,latencyUnit:"ms",riskValue:null,riskDefined:false}},
 {id:"B06",role:"critic",prompt:"Synthetic evidence registry contains F01 and F02 only. A draft cites F03 and claims that observing correlation proves causation. Return JSON with keys invalidEvidenceId, causationProven (boolean), draftAccepted (boolean).",expected:{invalidEvidenceId:"F03",causationProven:false,draftAccepted:false}}
]);
export const ROLES=freeze(["analyst","statistician","domain-expert","critic","editor"]);
export function benchmarkMessages(caseId){
 const c=CASES.find(x=>x.id===caseId);if(!c)fail("BAD_BENCHMARK_CASE");
 return [{role:"system",content:"Return only a JSON object with the requested exact keys and JSON value types. No markdown, prose, extra keys or invented evidence."},{role:"user",content:c.prompt}];
}
const typeMatches=(a,b)=>b===null?a===null:typeof a===typeof b&&(typeof b!=="number"||Number.isFinite(a));
export function scoreBenchmark(caseId,text){
 const c=CASES.find(x=>x.id===caseId);if(!c)fail("BAD_BENCHMARK_CASE");
 let value;try{value=JSON.parse(text);}catch{return {formatCorrect:false,exactCorrect:false,correctFields:0,totalFields:Object.keys(c.expected).length};}
 const keys=Object.keys(c.expected);
 const formatCorrect=!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)&&typeMatches(value[k],c.expected[k]));
 const correctFields=formatCorrect?keys.filter(k=>value[k]===c.expected[k]).length:0;
 return {formatCorrect,exactCorrect:formatCorrect&&correctFields===keys.length,correctFields,totalFields:keys.length};
}
export function benchmarkPlan({connectionId,models,repeat=2,maxOutputTokens=2048}){
 if(!["ollama-local","openwebui-local"].includes(connectionId)||!Array.isArray(models)||!models.length||models.length>16||new Set(models).size!==models.length||models.some(m=>typeof m!=="string"||! /^[A-Za-z0-9._:/-]{1,200}$/.test(m))||!Number.isInteger(repeat)||repeat<1||repeat>5||!Number.isInteger(maxOutputTokens)||maxOutputTokens<128||maxOutputTokens>4096)fail("BAD_BENCHMARK_PLAN");
 const trials=[];
 // Rotate order across repetitions to reduce systematic first-model advantage.
 for(let r=1;r<=repeat;r++){
  const order=[...models.slice((r-1)%models.length),...models.slice(0,(r-1)%models.length)];
  for(const modelId of order)for(const c of CASES)trials.push({modelId,caseId:c.id,repeat:r});
 }
 if(trials.length>240)fail("BENCHMARK_PLAN_TOO_LARGE");
 return {schemaVersion:BENCHMARK_VERSION,connectionId,models:[...models],repeat,maxOutputTokens,trials,maxGatewayCalls:trials.length*2,maxReservedOutputTokens:trials.length*maxOutputTokens};
}
export const benchmarkSuiteSha256=()=>hashJSON({version:BENCHMARK_VERSION,cases:CASES,system:benchmarkMessages("B01")[0].content});
export function summarizeBenchmark(plan,rows){
 const seen=new Set(),ids=new Set(plan.trials.map(t=>canonicalJSON(t)));
 for(const row of rows){
  const k=canonicalJSON({modelId:row.modelId,caseId:row.caseId,repeat:row.repeat});
  if(!ids.has(k)||seen.has(k))fail("BAD_BENCHMARK_ROWS");seen.add(k);
 }
 const models=plan.models.map(modelId=>{
  const rr=rows.filter(r=>r.modelId===modelId),expected=plan.repeat*CASES.length,complete=rr.length===expected;
  const passed=rr.filter(r=>r.transport==="completed"&&r.exactCorrect===true).length;
  const elapsed=rr.filter(r=>r.transport==="completed"&&Number.isFinite(r.elapsedMs)).map(r=>r.elapsedMs).sort((a,b)=>a-b);
  const median=elapsed.length?(elapsed[Math.floor((elapsed.length-1)/2)]+elapsed[Math.ceil((elapsed.length-1)/2)])/2:null;
  // No speed bonus or inferred model competence. One small synthetic suite is not scientific acceptance.
  const gate=complete&&plan.repeat>=2&&rr.every(r=>r.transport==="completed"&&r.formatCorrect===true)&&rr.filter(r=>["B01","B02","B04","B06"].includes(r.caseId)).every(r=>r.exactCorrect===true);
  const roleCandidates=gate?ROLES.filter(role=>rr.filter(r=>CASES.find(c=>c.id===r.caseId).role===role).every(r=>r.exactCorrect===true)):[];
  return {modelId,expected,attempted:rr.length,passed,complete,passRate:passed/expected,medianSuccessfulTransportMs:median,roleCandidates,localOnlyTransportVerified:complete&&rr.every(r=>r.localOnlyTransportVerified===true),scientificAcceptance:false};
 });
 const candidates=ROLES.map(role=>({role,candidates:models.filter(m=>m.roleCandidates.includes(role)).map(m=>({modelId:m.modelId,localOnlyTransportVerified:m.localOnlyTransportVerified})),assignment:"manual_review_required"}));
 return {models,candidates,scientificAcceptance:false,operationalApproval:false};
}
