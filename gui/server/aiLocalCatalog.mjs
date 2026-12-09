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
   const adapter=create(),rows=await adapter.listModels({signal});
   models.push(...rows.map(m=>({...m,providerId,connectionId,eligible:configured&&m.eligible===true})));
   providers.push({providerId,configured,status:"reachable",modelCount:rows.length});
  }catch(e){
   if(signal?.aborted)throw new GatewayError("CANCELLED");
   providers.push({providerId,configured,status:"error",code:e instanceof GatewayError&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"DISCOVERY_UNAVAILABLE",modelCount:0});
  }
 }
 const ollamaEnabled=env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED==="true";
 await probe("ollama","ollama-local",ollamaEnabled,()=>{
  const config=ollamaConfigs({...env,AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:ollamaEnabled&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED!=="true"&&env.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED==="true"?"true":"false"},"local")[0];
  return createOllamaAdapter({...config,fetchImpl});
 });
 const webEnabled=env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OPENWEBUI_ENABLED==="true";
 if(webEnabled)await probe("openwebui","openwebui-local",true,()=>createOpenWebUIAdapter({...openWebUIConfig(env,"local"),fetchImpl}));
 else providers.push({providerId:"openwebui",configured:false,status:"not_configured",modelCount:0});
 return {providers,models};
}
