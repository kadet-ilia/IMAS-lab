import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {quotaConfig} from "../../ai-gateway/security/quota.mjs";
import {loadLocalSecrets} from "./aiSecrets.mjs";
import {localTimeoutConfig} from "./aiLocalRuntime.mjs";
import {discoverLocalCatalog} from "./aiLocalCatalog.mjs";
const code=e=>e instanceof GatewayError&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"DIAGNOSTIC_FAILED";
const ids=raw=>new Set(typeof raw==="string"?raw.split(",").map(x=>x.trim()).filter(Boolean):[]);
export async function diagnoseLocal({env={},fetchImpl,signal}={}){
 const issues=[];
 const cloudFlags=["AI_GATEWAY_OPENROUTER_ENABLED","AI_GATEWAY_OLLAMA_CLOUD_ENABLED","AI_GATEWAY_OLLAMA_PROXY_ENABLED"];
 if(cloudFlags.some(k=>env[k]==="true"))issues.push("CLOUD_RESERVE_ENABLED");
 const conflict=env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED==="true";
 if(conflict)issues.push("LOCAL_ATTESTATION_CONFLICT");
 if(env.AI_GATEWAY_ENABLED!=="true")issues.push("AI_GATEWAY_DISABLED");
 if(env.AI_GATEWAY_LOCAL_ANALYSIS_ENABLED!=="true")issues.push("LOCAL_ANALYSIS_DISABLED");
 let timeoutMs=null,quotas=null;
 try{timeoutMs=localTimeoutConfig(env);}catch(e){issues.push(code(e));}
 try{quotas=quotaConfig(env);}catch(e){issues.push(code(e));}
 const scoped={...env,AI_GATEWAY_OPENROUTER_ENABLED:"false",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",...(conflict?{AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"false"}:{})};
 const result=await discoverLocalCatalog({env:scoped,fetchImpl,signal});
 const connections=["ollama-local","openwebui-local"].map(connectionId=>{
  const providerId=connectionId==="ollama-local"?"ollama":"openwebui";
  const allowed=ids(env[providerId==="ollama"?"AI_GATEWAY_OLLAMA_LOCAL_MODELS":"AI_GATEWAY_OPENWEBUI_MODELS"]);
  const attested=env[providerId==="ollama"?"AI_GATEWAY_OLLAMA_LOCAL_ATTESTED":"AI_GATEWAY_OPENWEBUI_ATTESTED"]==="true";
  const provider=result.providers.find(p=>p.connectionId===connectionId);
  const rows=result.models.filter(m=>m.connectionId===connectionId);
  const models=rows.map(m=>{
   const reasons=[];
   if(!provider?.configured)reasons.push("PROVIDER_NOT_CONFIGURED");
   if(!allowed.has(m.modelId))reasons.push("MODEL_NOT_ALLOWLISTED");
   if(!attested)reasons.push("ATTESTATION_REQUIRED");
   if(providerId==="ollama"&&conflict)reasons.push("LOCAL_ATTESTATION_CONFLICT");
   if(m.executionLocation!=="local")reasons.push("LOCALITY_UNVERIFIED");
   if(m.transportSecurity==="plaintext")reasons.push("PLAINTEXT_PUBLIC_ONLY");
   if(!m.eligible&&!reasons.length)reasons.push("MODEL_NOT_ELIGIBLE");
   const localOnlyEligible=m.eligible===true&&m.executionLocation==="local"&&m.verifiedLocal===true&&m.transportSecurity!=="plaintext"&&!(providerId==="ollama"&&conflict);
   return {modelId:m.modelId,discovered:true,allowlisted:allowed.has(m.modelId),executionLocation:m.executionLocation,transportSecurity:m.transportSecurity??"loopback",providerEligible:m.eligible===true,localOnlyEligible,reasons,generationStatus:"not_tested",scientificQualification:"not_tested"};
  });
  return {connectionId,configured:provider?.configured===true,status:provider?.status??"not_configured",...(provider?.code?{code:provider.code}:{}),attested,discoveredCount:models.length,localOnlyEligibleCount:models.filter(m=>m.localOnlyEligible).length,missingAllowlisted:provider?.status==="reachable"?[...allowed].filter(id=>!models.some(m=>m.modelId===id)):null,models};
 });
 return {schemaVersion:"imas-local-diagnostics-v1",timeoutMs,quotas,issues,cloudReserve:cloudFlags.map(flag=>({flag,configured:env[flag]==="true",probed:false})),connections,generated:false,scientificAcceptance:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  if(process.argv.length!==2)throw new GatewayError("BAD_DIAGNOSTIC_ARGUMENTS");
  const report=await diagnoseLocal({env:loadLocalSecrets()});console.log(JSON.stringify(report,null,2));
  if(report.issues.length||report.connections.some(c=>c.configured&&c.status!=="reachable"))process.exitCode=1;
 }catch(e){console.error("Local diagnostics:",code(e));process.exitCode=1;}
}
