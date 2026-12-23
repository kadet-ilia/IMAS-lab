import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {gatewayConfigured} from "../../ai-gateway/config/providerConfig.mjs";
import {cloudGateway,cloudIds} from "./aiCloud.mjs";
import {quotaConfig} from "../../ai-gateway/security/quota.mjs";
import {openLocalQuota} from "../../ai-gateway/security/quotaLocal.mjs";
import {GatewayError,checkedLocalTimeout} from "../../ai-gateway/core/gateway.mjs";
import {realpath,lstat} from "node:fs/promises";
import {isAbsolute,dirname,basename,join,relative,sep} from "node:path";
import {localOllamaHttpFetch} from "./aiOllamaHttp.mjs";
async function quotaPath(path,dist){
  if(typeof path!=="string"||!isAbsolute(path))throw new GatewayError("QUOTA_PATH_REQUIRED");
  const actual=join(await realpath(dirname(path)),basename(path));
  if(dist){
    const rel=relative(await realpath(dist),actual);
    if(!rel||(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep)))throw new GatewayError("QUOTA_PATH_DENIED");
  }
  try{const info=await lstat(actual);if(!info.isFile()||info.isSymbolicLink())throw new GatewayError("QUOTA_PATH_DENIED");}
  catch(e){if(e.code!=="ENOENT")throw e;}
  return actual;
}
export function localTimeoutConfig(env={}){
 const raw=env.AI_GATEWAY_LOCAL_TIMEOUT_MS??"300000";
 return checkedLocalTimeout(typeof raw==="string"&&/^[1-9][0-9]{5}$/.test(raw)?Number(raw):NaN);
}
export async function localGateway({env=process.env,subject,signal,fetchImpl,dist}){
  const localTimeoutMs=localTimeoutConfig(env);
  const cloud=cloudIds.includes(env.__selectedCloud);
  const configured=cloud||gatewayConfigured(env,"local");
  const quota=configured?openLocalQuota({path:await quotaPath(env.AI_GATEWAY_QUOTA_DB,dist),limits:quotaConfig(env)}):null;
  try{
    const result=cloud?await cloudGateway({env,id:env.__selectedCloud,subject,signal,fetchImpl,reserve:quota.reserve,audit:event=>console.info("ai-gateway",JSON.stringify(event))}):await createConfiguredGateway({runtime:"local",env,subject,signal,fetchImpl,localOllamaFetch:fetchImpl??localOllamaHttpFetch,localTimeoutMs,reserve:quota?quota.reserve:undefined,audit:event=>console.info("ai-gateway",JSON.stringify(event))});
    return {...result,close:()=>quota?.close()};
  }catch(e){quota?.close();throw e;}
}
