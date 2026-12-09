import {GatewayError} from "../core/gateway.mjs";
import {quotaConfig} from "../security/quota.mjs";
export function openRouterConfig(env={}){
  for(const name of ["AI_GATEWAY_ENABLED","AI_GATEWAY_OPENROUTER_ENABLED"]){
    if(env[name]!==undefined&&!["true","false"].includes(env[name]))throw new GatewayError("BAD_PROVIDER_CONFIG");
  }
  if(env.AI_GATEWAY_ENABLED!=="true"||env.AI_GATEWAY_OPENROUTER_ENABLED!=="true")return null;
  const key=env.OPENROUTER_API_KEY;
  if(typeof key!=="string"||key.length<8||key.length>512||!/^[!-~]+$/.test(key))throw new GatewayError("BAD_PROVIDER_SECRET");
  // P0: immutable origin and mandatory free-only. Never expose this object over HTTP.
  return Object.freeze({apiKey:key,freeOnly:true,limits:quotaConfig(env)});
}

export function ollamaConfigs(env={},runtime){
 const modes=["local","cloud","proxy"];
 for(const key of ["AI_GATEWAY_OLLAMA_LOCAL_ENABLED","AI_GATEWAY_OLLAMA_CLOUD_ENABLED","AI_GATEWAY_OLLAMA_PROXY_ENABLED","AI_GATEWAY_OLLAMA_LOCAL_ATTESTED"]){
  if(env[key]!==undefined&&!["true","false"].includes(env[key]))throw new GatewayError("BAD_PROVIDER_CONFIG");
 }
 if(env.AI_GATEWAY_ENABLED!=="true")return [];
 if(env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED==="true")throw new GatewayError("LOCAL_ATTESTATION_CONFLICT");
 return modes.filter(mode=>env["AI_GATEWAY_OLLAMA_"+mode.toUpperCase()+"_ENABLED"]==="true").map(mode=>{
  if(mode!=="cloud"&&runtime!=="local")throw new GatewayError("LOCAL_RUNTIME_REQUIRED");
  const key=mode==="cloud"?env.OLLAMA_API_KEY:null;
  if(mode==="cloud"&&(typeof key!=="string"||key.length<8||key.length>512||!/^[!-~]+$/.test(key)))throw new GatewayError("BAD_PROVIDER_SECRET");
  const raw=env["AI_GATEWAY_OLLAMA_"+mode.toUpperCase()+"_MODELS"]??"";
  if(typeof raw!=="string"||raw.length>10000)throw new GatewayError("BAD_PROVIDER_CONFIG");
  const allowedModels=raw.split(",").map(s=>s.trim()).filter(Boolean);
  if(new Set(allowedModels).size!==allowedModels.length||allowedModels.some(m=>!/^[A-Za-z0-9._:/-]{1,200}$/.test(m)))throw new GatewayError("BAD_PROVIDER_CONFIG");
  return Object.freeze({mode,apiKey:key,allowedModels:Object.freeze(allowedModels),verifiedLocal:mode==="local"&&env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED==="true",limits:quotaConfig(env)});
 });
}
export function gatewayConfigured(env,runtime){
 const open=openRouterConfig(env),ollama=ollamaConfigs(env,runtime);
 return Boolean(open||ollama.length);
}
