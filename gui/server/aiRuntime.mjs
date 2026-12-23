import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {gatewayConfigured} from "../../ai-gateway/config/providerConfig.mjs";
import {workerQuota} from "../../ai-gateway/security/quotaWorker.mjs";
export async function workerGateway({env,subject,signal,fetchImpl}){
  const configured=gatewayConfigured(env,"worker");
  return createConfiguredGateway({runtime:"worker",env,subject,signal,fetchImpl,reserve:configured?workerQuota(env):undefined,audit:event=>console.info("ai-gateway",JSON.stringify(event))});
}
