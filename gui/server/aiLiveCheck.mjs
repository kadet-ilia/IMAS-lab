import {loadLocalSecrets} from "./aiSecrets.mjs";
// Explicit operator-only synthetic smoke test. Never import into the web application.
import {localGateway} from "./aiLocalRuntime.mjs";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {SMOKE_PROMPT,validateSmokeModel,smokeVerdict} from "../../ai-gateway/core/smoke.mjs";
let settings;try{settings=loadLocalSecrets();}catch(e){console.error("Local configuration:",e.code??"LOCAL_CONFIG_FAILED");process.exit(1);}
const args=process.argv.slice(2);
const connections=["openrouter-default","ollama-local","ollama-cloud","ollama-proxy","openwebui-local"];
const listing=args[0]==="--list";
if((listing?args.length!==2:args.length!==3||args[0]!=="--live")){
 console.error("Usage: node gui/server/aiLiveCheck.mjs --live CONNECTION_ID MODEL_ID (or --list CONNECTION_ID)");
 process.exitCode=2;
}else{
 let session;
 try{
  if(!connections.includes(args[1]))throw new GatewayError("BAD_CONNECTION");
  if(!listing){
   if(settings.AI_GATEWAY_LIVE_CHECK!=="true")throw new GatewayError("LIVE_CHECK_DISABLED");
   if(args[1]==="ollama-local"&&settings.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true")throw new GatewayError("LOCAL_ATTESTATION_CONFLICT");
   validateSmokeModel(args[2]);
  }
  const env={...settings,AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OPENROUTER_ENABLED:String(args[1]==="openrouter-default"),
   AI_GATEWAY_OLLAMA_LOCAL_ENABLED:String(args[1]==="ollama-local"),AI_GATEWAY_OLLAMA_CLOUD_ENABLED:String(args[1]==="ollama-cloud"),AI_GATEWAY_OLLAMA_PROXY_ENABLED:String(args[1]==="ollama-proxy"),AI_GATEWAY_OPENWEBUI_ENABLED:String(args[1]==="openwebui-local")};
  session=await localGateway({env,subject:"live-check"});
  if(listing){
   console.log(JSON.stringify({connectionId:args[1],models:session.catalog.map(m=>({modelId:m.modelId,eligible:m.eligible,executionLocation:m.executionLocation,availability:m.availability}))},null,2));
  }else{
  const model=session.gateway.listModels().find(m=>m.connectionId===args[1]&&m.modelId===args[2]);
  if(!model){
   console.error(JSON.stringify({eligibleModels:session.gateway.listModels().filter(m=>m.connectionId===args[1]).map(m=>m.modelId)}));
   throw new GatewayError("MODEL_NOT_REGISTERED");
  }
  const ollama=args[1].startsWith("ollama-");
  const result=await session.gateway.generate({connectionId:args[1],modelId:args[2],dataClass:"PUBLIC",externalConsent:true,
   freeOnly:args[1]==="openrouter-default",maxOutputTokens:ollama||args[1]==="openwebui-local"?1024:256,messages:[{role:"user",content:SMOKE_PROMPT}]},{subject:"live-check",temperature:0,...(ollama?{thinking:false}:{})});
  const verdict=smokeVerdict(result.text);
  console.log(JSON.stringify({modelId:result.modelId,connectionId:result.connectionId,nonEmpty:!!result.text,...verdict,usage:result.usage??null,validationStatus:result.validationStatus}));
  if(!verdict.formatCorrect)throw new GatewayError("SYNTHETIC_FORMAT_MISMATCH");
  if(!verdict.arithmeticCorrect)throw new GatewayError("SYNTHETIC_ANSWER_MISMATCH");
  }
 }catch(e){console.error("Live check failed:",typeof e.code==="string"&&/^[A-Z_]+$/.test(e.code)?e.code:"CHECK_FAILED");process.exitCode=1;}
 finally{session?.close();}
}
