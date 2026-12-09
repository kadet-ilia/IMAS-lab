import {GatewayError} from "../core/gateway.mjs";

const operations=Object.freeze({
  models:Object.freeze({url:"https://openrouter.ai/api/v1/models",method:"GET",bytes:8*1024*1024,timeout:15000}),
  chat:Object.freeze({url:"https://openrouter.ai/api/v1/chat/completions",method:"POST",bytes:256*1024,timeout:120000})
});
const fail=code=>{throw new GatewayError(code);};
async function readJson(response,maxBytes){
  const declared=response.headers.get("content-length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes)){
    await response.body?.cancel().catch(()=>{});fail("UPSTREAM_TOO_LARGE");
  }
  if(!response.body)fail("BAD_PROVIDER_RESPONSE");
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,text="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>maxBytes)fail("UPSTREAM_TOO_LARGE");
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  }catch(e){
    await reader.cancel().catch(()=>{});
    if(e instanceof GatewayError)throw e;
    fail("BAD_PROVIDER_RESPONSE");
  }finally{reader.releaseLock();}
}
export function openRouterTransport({apiKey,fetchImpl=globalThis.fetch}){
  if(typeof apiKey!=="string"||!apiKey||apiKey.length>512||!/^[!-~]+$/.test(apiKey))fail("BAD_PROVIDER_SECRET");
  if(typeof fetchImpl!=="function")fail("NETWORK_UNAVAILABLE");
  return async function request(operation,{body,signal}={}){
    if(!Object.hasOwn(operations,operation))fail("NETWORK_POLICY_DENIED");
    const spec=operations[operation];
    if(spec.method==="GET"&&body!==undefined)fail("NETWORK_POLICY_DENIED");
    if(signal?.aborted)fail("CANCELLED");
    const controller=new AbortController(),onAbort=()=>controller.abort();
    signal?.addEventListener("abort",onAbort,{once:true});
    if(signal?.aborted)onAbort();
    const timer=setTimeout(()=>controller.abort(),spec.timeout);
    try{
      const response=await fetchImpl(spec.url,{method:spec.method,redirect:"error",cache:"no-store",
        headers:{Authorization:"Bearer "+apiKey,Accept:"application/json",...(spec.method==="POST"?{"Content-Type":"application/json"}:{})},
        ...(spec.method==="POST"?{body:JSON.stringify(body)}:{}),signal:controller.signal});
      if(response.redirected||(response.url&&response.url!==spec.url)||response.status>=300&&response.status<400){
        await response.body?.cancel().catch(()=>{});fail("NETWORK_POLICY_DENIED");
      }
      if(!response.ok){
        await response.body?.cancel().catch(()=>{});
        fail(({401:"PROVIDER_AUTH_FAILED",403:"PROVIDER_FORBIDDEN",402:"PROVIDER_PAYMENT_REQUIRED",429:"PROVIDER_RATE_LIMIT",404:"PROVIDER_NOT_AVAILABLE"})[response.status]||
          (response.status>=500?"PROVIDER_UNAVAILABLE":"PROVIDER_REQUEST_FAILED"));
      }
      const result=await readJson(response,spec.bytes);
      if(controller.signal.aborted)fail(signal?.aborted?"CANCELLED":"TIMEOUT");
      return result;
    }catch(e){
      if(controller.signal.aborted)fail(signal?.aborted?"CANCELLED":"TIMEOUT");
      if(e instanceof GatewayError)throw e;
      fail("PROVIDER_NETWORK_FAILED");
    }finally{clearTimeout(timer);signal?.removeEventListener("abort",onAbort);}
  };
}
