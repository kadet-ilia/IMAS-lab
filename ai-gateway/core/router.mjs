import {GatewayError} from "./gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
const key=m=>m.connectionId+"\u0000"+m.modelId;
// Selection is deterministic, operator-ranked, and makes no unmeasured quality claim.
export function routeModels(gateway,request,{policy="MANUAL",ranked=[],runtime="local",requiredCapabilities=[],minContext=0}={}){
 if(!["MANUAL","LOCAL_ONLY","LOCAL_FIRST","FREE_ONLY","CLOUD_ONLY","HYBRID"].includes(policy)||!["local","worker"].includes(runtime))fail("BAD_ROUTING_POLICY");
 if(!["PUBLIC","LOCAL_ONLY","RESTRICTED"].includes(request?.dataClass)||request.dataClass==="RESTRICTED")fail("DATA_POLICY_DENIED");
 if(!Array.isArray(ranked)||ranked.length>100||ranked.some(x=>!x||typeof x.connectionId!=="string"||typeof x.modelId!=="string")||
  !Array.isArray(requiredCapabilities)||requiredCapabilities.some(x=>typeof x!=="string")||!Number.isSafeInteger(minContext)||minContext<0)fail("BAD_ROUTING_POLICY");
 const ordered=new Map(ranked.map((m,i)=>[key(m),i]));
 const isLocal=m=>runtime==="local"&&m.executionLocation==="local"&&m.verifiedLocal&&m.transportSecurity!=="plaintext";
 const localRequired=policy==="LOCAL_ONLY"||request.dataClass==="LOCAL_ONLY";
 const explicit=policy==="MANUAL"||policy==="HYBRID";
 const models=gateway.listModels().filter(m=>{
  if(m.executionLocation==="unknown"||localRequired&&!isLocal(m)||policy==="CLOUD_ONLY"&&m.executionLocation!=="cloud")return false;
  if(!isLocal(m)&&request.externalConsent!==true)return false;
  if((request.freeOnly===true||policy==="FREE_ONLY"||m.providerId==="openrouter")&&!m.freeVerified)return false;
  if(requiredCapabilities.some(c=>!m.capabilities?.includes(c))||minContext>0&&!(m.contextWindow>=minContext))return false;
  if(explicit)return m.connectionId===request.connectionId&&m.modelId===request.modelId;
  return ranked.length===0||ordered.has(key(m));
 });
 models.sort((a,b)=>(policy==="LOCAL_FIRST"?Number(isLocal(b))-Number(isLocal(a)):0)||
  (ordered.get(key(a))??1000)-(ordered.get(key(b))??1000)||(key(a)<key(b)?-1:key(a)>key(b)?1:0));
 if(!models.length)fail("NO_ELIGIBLE_MODEL");
 return models;
}
export async function generateRouted(gateway,request,options={}){
 const models=routeModels(gateway,request,options),primary=models[0];
 const fallback=options.fallback===true;
 // No automatic transition between local/cloud or free/unknown price classes.
 // Even with consent, a local-primary run never fails over to cloud.
 const candidates=fallback?[primary,...models.slice(1).filter(m=>m.executionLocation===primary.executionLocation&&m.verifiedLocal===primary.verifiedLocal&&m.freeVerified===primary.freeVerified&&m.transportSecurity===primary.transportSecurity).slice(0,2)]:[primary];
 const attempts=[];let emitted=false;
 for(const m of candidates){
  if(options.signal?.aborted)fail("CANCELLED");
  try{
   const result=await gateway.generate({...request,connectionId:m.connectionId,modelId:m.modelId,
    ...(options.policy==="FREE_ONLY"?{freeOnly:true}:{}),...(options.policy==="LOCAL_ONLY"?{dataClass:"LOCAL_ONLY"}:{})},
    {subject:options.subject,signal:options.signal,...(typeof options.onDelta==="function"?{onDelta:d=>{emitted=true;options.onDelta(d);}}:{})});
   return {...result,attempts:[...attempts,{connectionId:m.connectionId,modelId:m.modelId,outcome:"completed"}]};
  }catch(e){
   attempts.push({connectionId:m.connectionId,modelId:m.modelId,outcome:e.code??"PROVIDER_FAILED"});
   if(emitted||!["PROVIDER_UNAVAILABLE","PROVIDER_NOT_AVAILABLE"].includes(e.code)||m===candidates.at(-1))throw e;
  }
 }
}
