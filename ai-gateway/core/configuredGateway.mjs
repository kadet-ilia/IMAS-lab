import {createGateway,GatewayError} from "./gateway.mjs";
import {openRouterConfig} from "../config/providerConfig.mjs";
import {createOpenRouterAdapter} from "../providers/openrouter/adapter.mjs";

// Internal trusted-server factory. Public generation routes are deliberately absent.
// A catalog call itself consumes a quota reservation, conservatively.
export async function createConfiguredGateway({runtime,env,subject,reserve,fetchImpl,signal}={}){
  if(!["worker","local"].includes(runtime))throw new GatewayError("BAD_RUNTIME");
  const config=openRouterConfig(env);
  if(!config)return {gateway:createGateway({runtime}),catalog:[]};
  if(typeof subject!=="string"||!subject||subject.length>200)throw new GatewayError("BAD_SUBJECT");
  if(typeof reserve!=="function")throw new GatewayError("QUOTA_UNAVAILABLE");
  if(signal?.aborted)throw new GatewayError("CANCELLED");
  const adapter=createOpenRouterAdapter({apiKey:config.apiKey,fetchImpl});
  if(await reserve({subject,connectionId:"openrouter-default",modelId:"catalog",maxOutputTokens:0})!==true)
    throw new GatewayError("QUOTA_DENIED");
  if(signal?.aborted)throw new GatewayError("CANCELLED");
  const catalog=await adapter.listModels({signal});
  const gateway=createGateway({runtime,reserve,connections:[{providerId:"openrouter",connectionId:"openrouter-default",
    adapter,models:catalog.filter(m=>m.eligible)}]});
  return {gateway,catalog};
}
