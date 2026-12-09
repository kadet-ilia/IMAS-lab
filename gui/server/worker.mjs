export {AiQuotaObject} from "../../ai-gateway/security/quotaWorker.mjs";
import {workerGateway} from "./aiRuntime.mjs";
import {handleAiRequest,isAiPath} from "../../ai-gateway/core/http.mjs";
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(isAiPath(path)){
      try{return await handleAiRequest(request,{runtime:"worker",env,discover:async()=> (await workerGateway({env,subject:"operator",signal:request.signal})).catalog});}
      catch{return new Response('{"error":"INTERNAL_ERROR"}',{status:500,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
    }
    return env.ASSETS.fetch(request);
  }
};
