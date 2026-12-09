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
