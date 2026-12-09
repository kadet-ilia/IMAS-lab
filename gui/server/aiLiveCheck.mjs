// Explicit operator-only smoke test. Never import into the web application.
import {localGateway} from "./aiLocalRuntime.mjs";
const args=process.argv.slice(2);
if(args.length!==3||args[0]!=="--live"||process.env.AI_GATEWAY_LIVE_CHECK!=="true"){
 console.error("Usage: AI_GATEWAY_LIVE_CHECK=true node gui/server/aiLiveCheck.mjs --live CONNECTION_ID MODEL_ID");
 process.exitCode=2;
}else{
 let session;
 try{
  if(!["openrouter-default","ollama-local","ollama-cloud","ollama-proxy"].includes(args[1]))throw new Error("BAD_CONNECTION");
  // Select exactly one connection. Avoid other provider discovery calls.
  const env={...process.env,AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OPENROUTER_ENABLED:String(args[1]==="openrouter-default"),
   AI_GATEWAY_OLLAMA_LOCAL_ENABLED:String(args[1]==="ollama-local"),AI_GATEWAY_OLLAMA_CLOUD_ENABLED:String(args[1]==="ollama-cloud"),AI_GATEWAY_OLLAMA_PROXY_ENABLED:String(args[1]==="ollama-proxy")};
  session=await localGateway({env,subject:"live-check"});
  const model=session.gateway.listModels().find(m=>m.connectionId===args[1]&&m.modelId===args[2]);
  if(!model)throw new Error("MODEL_NOT_REGISTERED");
  const result=await session.gateway.generate({connectionId:args[1],modelId:args[2],dataClass:"PUBLIC",externalConsent:true,
   freeOnly:args[1]==="openrouter-default",maxOutputTokens:256,messages:[{role:"user",content:"Synthetic arithmetic test: answer with the sum of two and two."}]},{subject:"live-check"});
  console.log(JSON.stringify({modelId:result.modelId,connectionId:result.connectionId,nonEmpty:!!result.text,usage:result.usage??null,validationStatus:result.validationStatus}));
 }catch(e){console.error("Live check failed:",typeof e.code==="string"&&/^[A-Z_]+$/.test(e.code)?e.code:"CHECK_FAILED");process.exitCode=1;}
 finally{session?.close();}
}
