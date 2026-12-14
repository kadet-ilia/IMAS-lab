import {createGateway,GATEWAY_VERSION} from "./gateway.mjs";
import {operatorAuthorized} from "../security/authorization.mjs";
const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...extra
}});
export function isAiPath(path){return path==="/api/ai"||path.startsWith("/api/ai/");}
export async function handleAiRequest(request,{runtime,env={},discover}){
  const path=new URL(request.url).pathname;
  const enabled=env.AI_GATEWAY_ENABLED==="true";
  if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405,{Allow:"GET"});
  if(path==="/api/ai/health")return json({version:GATEWAY_VERSION,enabled,status:enabled?"metadata_only":"disabled",generationEnabled:false});
  if(!enabled)return json({error:"GATEWAY_DISABLED"},503);
  if(!await operatorAuthorized(request,env.AI_GATEWAY_OPERATOR_TOKEN))return json({error:"UNAUTHORIZED"},401,{"WWW-Authenticate":"Bearer"});
  const gateway=createGateway({runtime});
  // Discovery is an explicitly enabled, authenticated metadata operation; no inference route.
  if(path==="/api/ai/models"&&[env.AI_GATEWAY_OPENROUTER_ENABLED,env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED,env.AI_GATEWAY_OLLAMA_CLOUD_ENABLED,env.AI_GATEWAY_OLLAMA_PROXY_ENABLED,env.AI_GATEWAY_OPENWEBUI_ENABLED].includes("true")){
    if(typeof discover!=="function")return json({error:"DISCOVERY_UNAVAILABLE"},503);
    try{return json({models:await discover()});}
    catch(e){return json({error:e?.code==="QUOTA_DENIED"?"QUOTA_DENIED":"DISCOVERY_UNAVAILABLE"},e?.code==="QUOTA_DENIED"?429:503);}
  }
  if(path==="/api/ai/providers"){
    const flags={gemini:[env.AI_GATEWAY_GEMINI_ENABLED],zai:[env.AI_GATEWAY_ZAI_ENABLED],gigachat:[env.AI_GATEWAY_GIGACHAT_ENABLED],openrouter:[env.AI_GATEWAY_OPENROUTER_ENABLED],ollama:[env.AI_GATEWAY_OLLAMA_LOCAL_ENABLED,env.AI_GATEWAY_OLLAMA_CLOUD_ENABLED,env.AI_GATEWAY_OLLAMA_PROXY_ENABLED],openwebui:[env.AI_GATEWAY_OPENWEBUI_ENABLED]};
    return json({providers:gateway.listProviders().map(p=>({...p,configured:flags[p.providerId].includes("true")}))});
  }
  if(path==="/api/ai/models")return json({models:gateway.listModels()});
  // No inference, administrative URL mutation, or secret retrieval endpoints in v0.1.
  return json({error:"NOT_FOUND"},404);
}
