import {cloudIds} from "./aiCloud.mjs";
import {proxyProviderEnv} from "./aiProxyPolicy.mjs";
import {onlyProvider} from "./aiConnection.mjs";
import {analyzeIsap} from "../../ai-gateway/analysis/isap.mjs";
import {localGateway,localTimeoutConfig} from "./aiLocalRuntime.mjs";
import {operatorProviderEnv} from "./aiOperatorAnalysis.mjs";
import {openIsapJournal} from "./aiIsapJournal.mjs";

export async function executeIsap({env,checkpointPath,onProgress,openGateway=localGateway,reserveAttempt,...options}){
 const {connectionId,externalConsent,freeOnly,cloudToken}=options;
 const providerEnv=connectionId==="ollama-proxy"?onlyProvider(proxyProviderEnv(env,{sourceSha256:options.approvedPublicSource,externalConsent}),connectionId)
  :cloudIds.includes(connectionId)&&externalConsent===true&&cloudToken?onlyProvider({...env,[connectionId.toUpperCase()+"_API_KEY"]:cloudToken},connectionId)
  :connectionId==="ollama-cloud"&&externalConsent===true&&cloudToken&&env.AI_GATEWAY_OLLAMA_CLOUD_ENABLED==="true"
  ?onlyProvider({...env,OLLAMA_API_KEY:cloudToken},connectionId)
  :connectionId==="openrouter-default"&&externalConsent===true&&freeOnly===true&&cloudToken
  ?{...env,AI_GATEWAY_OPENROUTER_ENABLED:"true",OPENROUTER_API_KEY:cloudToken,
    AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false",
    AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"false",AI_GATEWAY_OPENWEBUI_ENABLED:"false"}
  :operatorProviderEnv(env,connectionId);
 const journal=await openIsapJournal(checkpointPath);
 try{
  return await analyzeIsap(null,{...options,
   openGateway:({subject,signal})=>{
    reserveAttempt?.();
    return openGateway({env:providerEnv,subject,signal});
   },
   onStage:stage=>onProgress?.({event:"stage_started",...stage,timeoutMs:localTimeoutConfig(providerEnv)}),
   journal:{
    async load(...args){
     const saved=await journal.load(...args);
     onProgress?.({event:"resume",completed:saved.length});
     return saved;
    },
    async recordAttempt(attempt){
     await journal.recordAttempt(attempt);
     const {rejectedText,...metadata}=attempt;
     onProgress?.({event:"attempt",...metadata});
    },
    async append(entry){
     await journal.append(entry);
     onProgress?.({event:"checkpoint",blockId:entry.blockId,completed:entry.index+1});
    },
   }});
 }finally{await journal.close();}
}
