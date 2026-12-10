import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {benchmarkMessages,scoreBenchmark,summarizeBenchmark} from "../../ai-gateway/analysis/localBenchmark.mjs";
import {checkPrefix} from "../../ai-gateway/analysis/benchmarkResume.mjs";
import {localGateway} from "./aiLocalRuntime.mjs";
const fail=code=>{throw new GatewayError(code);};
const blocked=new Set(["QUOTA_DENIED","QUOTA_UNAVAILABLE","PROVIDER_AUTH_FAILED","PROVIDER_FORBIDDEN","PROVIDER_PAYMENT_REQUIRED","PROVIDER_RATE_LIMIT","DATA_POLICY_DENIED","BAD_PROVIDER_CONFIG","BAD_PROVIDER_SECRET","NETWORK_POLICY_DENIED","MODEL_NOT_REGISTERED","CANCELLED","BENCHMARK_HTTP_CONSENT_REQUIRED","LOCAL_ATTESTATION_CONFLICT","TIMEOUT","PROVIDER_NETWORK_FAILED","PROVIDER_UNAVAILABLE"]);
export function benchmarkEnv(env,connectionId){
 if(env.AI_GATEWAY_ENABLED!=="true")fail("LOCAL_ANALYSIS_DISABLED");
 if(!["ollama-local","openwebui-local"].includes(connectionId))fail("DATA_POLICY_DENIED");
 const ollama=connectionId==="ollama-local";
 if(ollama&&(env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED!=="true"||env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED!=="true"))fail("DATA_POLICY_DENIED");
 if(ollama&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true")fail("LOCAL_ATTESTATION_CONFLICT");
 if(!ollama&&(env.AI_GATEWAY_OPENWEBUI_ENABLED!=="true"||env.AI_GATEWAY_OPENWEBUI_ATTESTED!=="true"))fail("DATA_POLICY_DENIED");
 return {...env,AI_GATEWAY_OPENROUTER_ENABLED:"false",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",AI_GATEWAY_OPENWEBUI_ENABLED:String(!ollama),AI_GATEWAY_OLLAMA_LOCAL_ENABLED:String(ollama)};
}
export function benchmarkModelIds(env,connectionId){
 const scoped=benchmarkEnv(env,connectionId);
 const raw=scoped[connectionId==="ollama-local"?"AI_GATEWAY_OLLAMA_LOCAL_MODELS":"AI_GATEWAY_OPENWEBUI_MODELS"]??"";
 if(typeof raw!=="string"||raw.length>10000)fail("BAD_PROVIDER_CONFIG");
 const ids=raw.split(",").map(x=>x.trim()).filter(Boolean);
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(x=>! /^[A-Za-z0-9._:/-]{1,200}$/.test(x)))fail("BAD_PROVIDER_CONFIG");
 return ids;
}
export async function runLocalBenchmark({env,plan,allowHttpSynthetic=false,signal,openGateway=localGateway,onRow=async()=>{},priorRows=[]}){
 if(env.AI_GATEWAY_LIVE_CHECK!=="true")fail("LIVE_CHECK_DISABLED");
 const allowed=benchmarkModelIds(env,plan.connectionId);
 if(plan.models.some(m=>!allowed.includes(m)))fail("MODEL_NOT_REGISTERED");
 const scoped=benchmarkEnv(env,plan.connectionId);
 const http=plan.connectionId==="openwebui-local"&&String(scoped.AI_GATEWAY_OPENWEBUI_ORIGIN).startsWith("http:");
 if(http&&(!allowHttpSynthetic||scoped.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED!=="true"))fail("BENCHMARK_HTTP_CONSENT_REQUIRED");
 const rows=checkPrefix(plan,priorRows).slice();let stopCode=null;
 for(const trial of plan.trials.slice(rows.length)){
  if(signal?.aborted){stopCode="CANCELLED";break;}
  let session,started=Date.now(),localOnlyTransportVerified=false,row;
  try{
   // New catalog per trial: no reuse of expired provider metadata. Each catalog and inference has its own durable reservation.
   session=await openGateway({env:scoped,subject:"local-benchmark",signal});
   const model=session.gateway.listModels().find(m=>m.connectionId===plan.connectionId&&m.modelId===trial.modelId);
   if(!model||model.executionLocation!=="local"||model.freeVerified!==true)fail("MODEL_NOT_REGISTERED");
   localOnlyTransportVerified=model.verifiedLocal===true&&model.transportSecurity!=="plaintext";
   if(!localOnlyTransportVerified&&!(http&&allowHttpSynthetic&&model.transportSecurity==="plaintext"))fail("DATA_POLICY_DENIED");
   started=Date.now();
   const result=await session.gateway.generate({connectionId:plan.connectionId,modelId:trial.modelId,dataClass:localOnlyTransportVerified?"LOCAL_ONLY":"PUBLIC",externalConsent:!localOnlyTransportVerified,freeOnly:true,maxOutputTokens:plan.maxOutputTokens,messages:benchmarkMessages(trial.caseId)},{subject:"local-benchmark",temperature:0,signal,...(plan.connectionId==="ollama-local"?{thinking:false}:{})});
   row={...trial,transport:"completed",elapsedMs:Math.max(0,Date.now()-started),localOnlyTransportVerified,usage:result.usage??null,...scoreBenchmark(trial.caseId,result.text)};
  }catch(e){
   const code=e instanceof GatewayError&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"BENCHMARK_FAILED";
   row={...trial,transport:code,elapsedMs:Math.max(0,Date.now()-started),localOnlyTransportVerified,usage:null,formatCorrect:false,exactCorrect:false,correctFields:0};
   if(blocked.has(code))stopCode=code;
  }finally{session?.close();}
  rows.push(row);await onRow(row);
  if(stopCode)break;
 }
 return {rows,stopCode,completed:rows.length===plan.trials.length&&stopCode===null,summary:summarizeBenchmark(plan,rows)};
}
