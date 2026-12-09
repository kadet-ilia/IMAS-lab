import {GatewayError} from "./gateway.mjs";
// Explicit same-connection candidate list; each attempt re-enters all gateway guards.
// No retry after any streamed text, cancellation, rate limit, authentication or pricing failure.
export async function generateWithFallback(gateway,request,{subject,signal,onDelta,alternatives=[]}={}){
 if(!Array.isArray(alternatives)||alternatives.length>2||alternatives.some(x=>typeof x!=="string"))throw new GatewayError("BAD_FALLBACK");
 const candidates=[request.modelId,...alternatives];
 if(new Set(candidates).size!==candidates.length)throw new GatewayError("BAD_FALLBACK");
 const registered=gateway.listModels();
 const primary=registered.find(m=>m.connectionId===request.connectionId&&m.modelId===request.modelId);
 if(!primary||candidates.some(id=>!registered.some(m=>m.connectionId===request.connectionId&&m.modelId===id&&m.executionLocation===primary.executionLocation&&m.freeVerified===primary.freeVerified&&m.verifiedLocal===primary.verifiedLocal)))throw new GatewayError("BAD_FALLBACK");
 let emitted=false;const attempts=[];
 for(const modelId of candidates){
  if(signal?.aborted)throw new GatewayError("CANCELLED");
  try{
   const result=await gateway.generate({...request,modelId},{subject,signal,...(typeof onDelta==="function"?{onDelta:d=>{emitted=true;onDelta(d);}}:{})});
   return {...result,attempts:[...attempts,{modelId,outcome:"completed"}]};
  }catch(e){
   attempts.push({modelId,outcome:e.code??"PROVIDER_FAILED"});
   if(emitted||!["PROVIDER_UNAVAILABLE","PROVIDER_NOT_AVAILABLE"].includes(e.code)||modelId===candidates.at(-1))throw e;
  }
 }
}
