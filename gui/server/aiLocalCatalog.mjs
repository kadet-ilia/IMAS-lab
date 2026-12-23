import {ollamaConfigs,openWebUIConfig} from "../../ai-gateway/config/providerConfig.mjs";
import {createOllamaAdapter} from "../../ai-gateway/providers/ollama/adapter.mjs";
import {createOpenWebUIAdapter} from "../../ai-gateway/providers/openwebui/adapter.mjs";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
// Explicit read-only diagnostics. No generation, paid endpoints, or browser-supplied origins.
// Separate from inference quota: at most one probe every five seconds per process.
export async function discoverLocalCatalog({env={},fetchImpl,signal}={}){
 const models=[],providers=[{providerId:"openrouter",configured:env.AI_GATEWAY_OPENROUTER_ENABLED==="true",status:"cloud_not_probed"}];
 async function probe(providerId,connectionId,configured,create){
  try{
   const adapter=create(),listed=await adapter.listModels({signal});
   const rows=connectionId==="ollama-proxy"?listed.filter(m=>m.executionLocation==="cloud"):listed;
   models.push(...rows.map(m=>({...m,providerId,connectionId,eligible:configured&&m.eligible===true})));
   providers.push({providerId,connectionId,configured,status:"reachable",modelCount:rows.length});
  }catch(e){
   if(signal?.aborted)throw new GatewayError("CANCELLED");
   providers.push({providerId,connectionId,configured,status:"error",code:e instanceof GatewayError&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"DISCOVERY_UNAVAILABLE",modelCount:0});
  }
 }
 const ollamaEnabled=env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED==="true";
 await probe("ollama","ollama-local",ollamaEnabled,()=>{
  const config=ollamaConfigs({...env,AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:ollamaEnabled&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED!=="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED==="true"?"true":"false"},"local")[0];
  return createOllamaAdapter({...config,fetchImpl});
 });
 const proxyEnabled=env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true";
 if(proxyEnabled)await probe("ollama","ollama-proxy",true,()=>{
  const config=ollamaConfigs({...env,AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"false",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false"},"local")[0];
  return createOllamaAdapter({...config,fetchImpl});
 });
 else providers.push({providerId:"ollama",connectionId:"ollama-proxy",configured:false,status:"not_configured",modelCount:0});
 if(proxyEnabled&&env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED==="true"&&ollamaEnabled){
  const local=providers.find(p=>p.connectionId==="ollama-local");
  if(local?.status==="reachable"){local.status="policy_blocked";local.code="LOCAL_ATTESTATION_CONFLICT";}
 }
 const webEnabled=env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OPENWEBUI_ENABLED==="true";
 if(webEnabled)await probe("openwebui","openwebui-local",true,()=>createOpenWebUIAdapter({...openWebUIConfig(env,"local"),fetchImpl}));
 else providers.push({providerId:"openwebui",connectionId:"openwebui-local",configured:false,status:"not_configured",modelCount:0});
 return {providers,models};
}
