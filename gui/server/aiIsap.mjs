// Local operator CLI. Never imported by the browser or Worker. No cloud fallback.
import {SOURCE_MAX_BYTES} from "../../ai-gateway/analysis/sourceLimits.mjs";
import {readFile,stat,writeFile,lstat} from "node:fs/promises";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {prepareIsap} from "../../ai-gateway/analysis/isap.mjs";
import {loadLocalSecrets} from "./aiSecrets.mjs";
import {executeIsap} from "./aiIsapExecutor.mjs";
const args=process.argv.slice(2);
const [mode,sourcePath,runId,sourceCommit,outputPath,connectionId,modelId,planSha256]=args;
const live=mode==="--live";
const controller=new AbortController();
const cancel=()=>controller.abort();
process.once("SIGINT",cancel);process.once("SIGTERM",cancel);
try{
 if((mode!=="--prepare"&&!live)||args.length!==(live?8:5)||!/^[-A-Za-z0-9._:/]{1,200}$/.test(runId??"")||! /^[a-f0-9]{40}$/i.test(sourceCommit??"")||
  live&&!/^[a-f0-9]{64}$/.test(planSha256??""))throw new GatewayError("ISAP_BAD_COMMAND");
 try{await lstat(outputPath);throw new GatewayError("ISAP_OUTPUT_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
 const info=await stat(sourcePath);
 if(!info.isFile()||info.size>SOURCE_MAX_BYTES)throw new GatewayError("INVALID_SOURCE_FILE");
 const result=JSON.parse((await readFile(sourcePath,"utf8")).replace(/^\uFEFF/,""));
 const source={experiment:"E1",runId,sourceCommit,result};
 const plan=await prepareIsap(source);
 if(!live){
  await writeFile(outputPath,JSON.stringify(plan,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify({profile:plan.identity.profileId,blocks:plan.requests.length-1,providerCallsPlanned:plan.requests.length,planSha256:plan.planSha256,maxContextBytes:Math.max(...plan.requests.map(x=>x.contextBytes)),providerCalls:0},null,2));
 }else{
  if(planSha256!==plan.planSha256)throw new GatewayError("ISAP_PLAN_MISMATCH");
  const env=loadLocalSecrets();
  if(env.AI_GATEWAY_ENABLED!=="true"||env.AI_GATEWAY_LOCAL_ANALYSIS_ENABLED!=="true"||env.AI_GATEWAY_LIVE_CHECK!=="true")throw new GatewayError("LOCAL_ANALYSIS_DISABLED");
  const report=await executeIsap({env,checkpointPath:outputPath+".checkpoints",source,connectionId,modelId,
   expectedPlanSha256:planSha256,signal:controller.signal,onProgress:({event,...progress})=>
    console.log(JSON.stringify({isap:event,planned:plan.requests.length,...progress}))});

  await writeFile(outputPath,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify({status:report.status,blocks:report.blockCount,reportSha256:report.reportSha256,scientificAcceptance:false},null,2));
 }
}catch(e){
 console.error("ISAP failed:",typeof e.code==="string"&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"ISAP_FAILED",typeof e.reason==="string"&&/^[A-Z_]{1,80}$/.test(e.reason)?e.reason:"");
 console.error("Usage: node gui/server/aiIsap.mjs --prepare TRACE_JSON RUN_ID SOURCE_COMMIT PLAN_JSON");
 console.error("       node gui/server/aiIsap.mjs --live TRACE_JSON RUN_ID SOURCE_COMMIT REPORT_JSON CONNECTION_ID MODEL_ID PLAN_SHA256");
 process.exitCode=1;
}finally{process.removeListener("SIGINT",cancel);process.removeListener("SIGTERM",cancel);}
