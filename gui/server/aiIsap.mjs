// Local operator CLI. Never imported by the browser or Worker. No cloud fallback.
import {readFile,stat,writeFile,lstat} from "node:fs/promises";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {prepareIsap,analyzeIsap} from "../../ai-gateway/analysis/isap.mjs";
import {loadLocalSecrets} from "./aiSecrets.mjs";
import {localGateway} from "./aiLocalRuntime.mjs";
import {operatorProviderEnv} from "./aiOperatorAnalysis.mjs";
import {openIsapJournal} from "./aiIsapJournal.mjs";
const args=process.argv.slice(2);
const [mode,sourcePath,runId,sourceCommit,outputPath,connectionId,modelId,planSha256]=args;
const live=mode==="--live";
let journal;
const controller=new AbortController();
const cancel=()=>controller.abort();
process.once("SIGINT",cancel);process.once("SIGTERM",cancel);
try{
 if((mode!=="--prepare"&&!live)||args.length!==(live?8:5)||!/^[-A-Za-z0-9._:/]{1,200}$/.test(runId??"")||! /^[a-f0-9]{40}$/i.test(sourceCommit??"")||
  live&&!/^[a-f0-9]{64}$/.test(planSha256??""))throw new GatewayError("ISAP_BAD_COMMAND");
 try{await lstat(outputPath);throw new GatewayError("ISAP_OUTPUT_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
 const info=await stat(sourcePath);
 if(!info.isFile()||info.size>32*1024*1024)throw new GatewayError("INVALID_SOURCE_FILE");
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
  const localEnv=operatorProviderEnv(env,connectionId);
  journal=await openIsapJournal(outputPath+".checkpoints");
  const report=await analyzeIsap(null,{source,connectionId,modelId,expectedPlanSha256:planSha256,signal:controller.signal,
   openGateway:({subject,signal})=>localGateway({env:localEnv,subject,signal}),
   onStage:stage=>console.log(JSON.stringify({isap:"stage_started",...stage,timeoutMs:Number(localEnv.AI_GATEWAY_LOCAL_TIMEOUT_MS??"300000")})),
   journal:{
    load:async(...a)=>{const saved=await journal.load(...a);console.log(JSON.stringify({isap:"resume",completed:saved.length,planned:plan.requests.length}));return saved;},
    recordAttempt:async event=>{await journal.recordAttempt(event);const {rejectedText,...meta}=event;console.log(JSON.stringify({isap:"attempt",...meta}));},
    append:async entry=>{await journal.append(entry);console.log(JSON.stringify({isap:"checkpoint",blockId:entry.blockId,completed:entry.index+1,planned:plan.requests.length}));}
   }});

  await writeFile(outputPath,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify({status:report.status,blocks:report.blockCount,reportSha256:report.reportSha256,scientificAcceptance:false},null,2));
 }
}catch(e){
 console.error("ISAP failed:",typeof e.code==="string"&&/^[A-Z_]{1,80}$/.test(e.code)?e.code:"ISAP_FAILED",typeof e.reason==="string"&&/^[A-Z_]{1,80}$/.test(e.reason)?e.reason:"");
 console.error("Usage: node gui/server/aiIsap.mjs --prepare TRACE_JSON RUN_ID SOURCE_COMMIT PLAN_JSON");
 console.error("       node gui/server/aiIsap.mjs --live TRACE_JSON RUN_ID SOURCE_COMMIT REPORT_JSON CONNECTION_ID MODEL_ID PLAN_SHA256");
 process.exitCode=1;
}finally{try{await journal?.close();}finally{process.removeListener("SIGINT",cancel);process.removeListener("SIGTERM",cancel);}}
