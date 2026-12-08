import {createGateway,GATEWAY_VERSION} from "./gateway.mjs";
import {operatorAuthorized} from "../security/authorization.mjs";
const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...extra
}});
export function isAiPath(path){return path==="/api/ai"||path.startsWith("/api/ai/");}
export async function handleAiRequest(request,{runtime,env={}}){
  const path=new URL(request.url).pathname;
  const enabled=env.AI_GATEWAY_ENABLED==="true";
  if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405,{Allow:"GET"});
  if(path==="/api/ai/health")return json({version:GATEWAY_VERSION,enabled,status:enabled?"foundation_only":"disabled",generationEnabled:false});
  if(!enabled)return json({error:"GATEWAY_DISABLED"},503);
  if(!await operatorAuthorized(request,env.AI_GATEWAY_OPERATOR_TOKEN))return json({error:"UNAUTHORIZED"},401,{"WWW-Authenticate":"Bearer"});
  const gateway=createGateway({runtime});
  if(path==="/api/ai/providers")return json({providers:gateway.listProviders()});
  if(path==="/api/ai/models")return json({models:gateway.listModels()});
  // No inference, administrative URL mutation, or secret retrieval endpoints in v0.1.
  return json({error:"NOT_FOUND"},404);
}
