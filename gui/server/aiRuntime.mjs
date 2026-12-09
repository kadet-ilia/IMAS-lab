import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {openRouterConfig} from "../../ai-gateway/config/providerConfig.mjs";
import {workerQuota} from "../../ai-gateway/security/quotaWorker.mjs";
export async function workerGateway({env,subject,signal,fetchImpl}){
  const config=openRouterConfig(env);
  return createConfiguredGateway({runtime:"worker",env,subject,signal,fetchImpl,reserve:config?workerQuota(env):undefined});
}
