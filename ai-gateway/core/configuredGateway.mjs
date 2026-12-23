import {createGateway,GatewayError,LIMITS,checkedLocalTimeout} from "./gateway.mjs";
import {openRouterConfig,ollamaConfigs,openWebUIConfig} from "../config/providerConfig.mjs";
import {createOpenRouterAdapter} from "../providers/openrouter/adapter.mjs";
import {createOllamaAdapter} from "../providers/ollama/adapter.mjs";
import {createOpenWebUIAdapter} from "../providers/openwebui/adapter.mjs";

// Catalog calls count toward the same conservative global reservation budget.
// Provider discovery failures are isolated; no stale metadata is retained.
export async function createConfiguredGateway({runtime,env,subject,reserve,fetchImpl,localOllamaFetch,signal,audit,localTimeoutMs=LIMITS.timeoutMs}={}){
 if(!["worker","local"].includes(runtime))throw new GatewayError("BAD_RUNTIME");
 if(localOllamaFetch!==undefined&&(runtime!=="local"||typeof localOllamaFetch!=="function"))throw new GatewayError("BAD_RUNTIME");
 checkedLocalTimeout(localTimeoutMs);
 if(runtime!=="local"&&localTimeoutMs!==LIMITS.timeoutMs)throw new GatewayError("BAD_LOCAL_TIMEOUT");
 const config=openRouterConfig(env),ollama=ollamaConfigs(env,runtime),webui=openWebUIConfig(env,runtime);
 if(!config&&!ollama.length&&!webui)return {gateway:createGateway({runtime}),catalog:[],discoveryErrors:[]};
 if(typeof subject!=="string"||!subject||subject.length>200)throw new GatewayError("BAD_SUBJECT");
 if(typeof reserve!=="function")throw new GatewayError("QUOTA_UNAVAILABLE");
 const specs=[
  ...(config?[{providerId:"openrouter",connectionId:"openrouter-default",adapter:createOpenRouterAdapter({apiKey:config.apiKey,fetchImpl})}]:[]),
  ...ollama.map(c=>({providerId:"ollama",connectionId:"ollama-"+c.mode,adapter:createOllamaAdapter({...c,fetchImpl:c.mode==="local"?(localOllamaFetch??fetchImpl):fetchImpl,...(c.mode==="local"?{localTimeoutMs}:{})})})),
  ...(webui?[{providerId:"openwebui",connectionId:"openwebui-local",adapter:createOpenWebUIAdapter({...webui,fetchImpl,localTimeoutMs})}]:[])
 ];
 const connections=[],catalog=[],discoveryErrors=[];
 for(const spec of specs){
  if(signal?.aborted)throw new GatewayError("CANCELLED");
  let permit;
  try{permit=await reserve({subject,connectionId:spec.connectionId,modelId:"catalog",maxOutputTokens:0});}catch{throw new GatewayError("QUOTA_UNAVAILABLE");}
  if(permit!==true)throw new GatewayError("QUOTA_DENIED");
  if(signal?.aborted)throw new GatewayError("CANCELLED");
  try{
   const models=await spec.adapter.listModels({signal});
   catalog.push(...models.map(m=>({...m,providerId:spec.providerId,connectionId:spec.connectionId})));
   connections.push({...spec,models:models.filter(m=>m.eligible)});
  }catch(e){
   if(signal?.aborted||e.code==="CANCELLED")throw new GatewayError("CANCELLED");
   discoveryErrors.push({providerId:spec.providerId,connectionId:spec.connectionId,code:e instanceof GatewayError?e.code:"DISCOVERY_UNAVAILABLE"});
   if(specs.length===1)throw e;
  }
 }
 if(!connections.length)throw new GatewayError("DISCOVERY_UNAVAILABLE");
 async function inspectOllama({connectionId,modelId,operation},options={}){
  const c=connections.find(x=>x.providerId==="ollama"&&x.connectionId===connectionId);
  if(!c||!["show","ps"].includes(operation)||operation==="show"&&!c.models.some(m=>m.modelId===modelId))throw new GatewayError("MODEL_NOT_REGISTERED");
  if(options.signal?.aborted)throw new GatewayError("CANCELLED");
  let permit;try{permit=await reserve({subject,connectionId,modelId:operation==="show"?modelId:"running-models",maxOutputTokens:0});}catch{throw new GatewayError("QUOTA_UNAVAILABLE");}
  if(permit!==true)throw new GatewayError("QUOTA_DENIED");
  if(options.signal?.aborted)throw new GatewayError("CANCELLED");
  return operation==="show"?c.adapter.showModel(modelId,options):c.adapter.runningModels(options);
 }
 return {gateway:createGateway({runtime,reserve,connections,audit,localTimeoutMs}),catalog,discoveryErrors,inspectOllama};
}
