import {GatewayError,LIMITS,checkedLocalTimeout} from "../core/gateway.mjs";
import {openWebUIOrigin} from "./openWebUIOrigin.mjs";

const operations=Object.freeze({
  models:Object.freeze({url:"https://openrouter.ai/api/v1/models",method:"GET",bytes:8*1024*1024,timeout:15000}),
  chat:Object.freeze({url:"https://openrouter.ai/api/v1/chat/completions",method:"POST",bytes:256*1024,timeout:120000})
});
const fail=code=>{throw new GatewayError(code);};
export async function readJson(response,maxBytes){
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
// Classify only allowlisted system error codes; never return upstream messages or URLs.
export function networkErrorCode(error){
 const codes=[error?.code,error?.cause?.code,...(Array.isArray(error?.cause?.errors)?error.cause.errors.slice(0,8).map(e=>e?.code):[])];
 const match=(...values)=>codes.some(c=>values.includes(c));
 if(match("ERR_SSL_PACKET_LENGTH_TOO_LONG","ERR_SSL_WRONG_VERSION_NUMBER","ERR_SSL_UNKNOWN_PROTOCOL","ERR_SSL_HTTP_REQUEST","ERR_SSL_UNEXPECTED_MESSAGE"))return "PROVIDER_TLS_PROTOCOL";
 if(match("CERT_HAS_EXPIRED","CERT_NOT_YET_VALID","DEPTH_ZERO_SELF_SIGNED_CERT","SELF_SIGNED_CERT_IN_CHAIN","UNABLE_TO_GET_ISSUER_CERT","UNABLE_TO_GET_ISSUER_CERT_LOCALLY","UNABLE_TO_VERIFY_LEAF_SIGNATURE","ERR_TLS_CERT_ALTNAME_INVALID","CERT_SIGNATURE_FAILURE"))return "PROVIDER_CERTIFICATE";
 if(match("ENOTFOUND","EAI_AGAIN"))return "PROVIDER_DNS_FAILED";
 if(match("ECONNREFUSED"))return "PROVIDER_CONNECTION_REFUSED";
 if(match("ECONNRESET","EPIPE","UND_ERR_SOCKET"))return "PROVIDER_CONNECTION_RESET";
 if(match("ETIMEDOUT","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_BODY_TIMEOUT"))return "PROVIDER_SOCKET_TIMEOUT";
 if(match("ENETUNREACH","EHOSTUNREACH","ENETDOWN","EHOSTDOWN"))return "PROVIDER_NETWORK_UNREACHABLE";
 return "PROVIDER_NETWORK_FAILED";
}
function fixedTransport({apiKey,fetchImpl=globalThis.fetch,ops}){
  if(apiKey!==null&&(typeof apiKey!=="string"||!apiKey||apiKey.length>512||!/^[!-~]+$/.test(apiKey)))fail("BAD_PROVIDER_SECRET");
  if(typeof fetchImpl!=="function")fail("NETWORK_UNAVAILABLE");
  return async function request(operation,{body,signal,consume}={}){
    if(!Object.hasOwn(ops,operation))fail("NETWORK_POLICY_DENIED");
    const spec=ops[operation];
    if(spec.method==="GET"&&body!==undefined)fail("NETWORK_POLICY_DENIED");
    if(signal?.aborted)fail("CANCELLED");
    const controller=new AbortController(),onAbort=()=>controller.abort();
    signal?.addEventListener("abort",onAbort,{once:true});
    if(signal?.aborted)onAbort();
    const timer=setTimeout(()=>controller.abort(),spec.timeout);
    try{
      const response=await fetchImpl(spec.url,{method:spec.method,redirect:"error",cache:"no-store",
        headers:{...(apiKey===null?{}:{Authorization:"Bearer "+apiKey}),Accept:consume?"text/event-stream, application/x-ndjson":"application/json",...(spec.method==="POST"?{"Content-Type":"application/json"}:{})},
        ...(spec.method==="POST"?{body:JSON.stringify(body)}:{}),signal:controller.signal});
      if(response.redirected||(response.url&&response.url!==spec.url)||response.status>=300&&response.status<400){
        await response.body?.cancel().catch(()=>{});fail("NETWORK_POLICY_DENIED");
      }
      if(!response.ok){
        await response.body?.cancel().catch(()=>{});
        fail(({401:"PROVIDER_AUTH_FAILED",403:"PROVIDER_FORBIDDEN",402:"PROVIDER_PAYMENT_REQUIRED",429:"PROVIDER_RATE_LIMIT",404:"PROVIDER_NOT_AVAILABLE"})[response.status]||
          (response.status>=500?"PROVIDER_UNAVAILABLE":"PROVIDER_REQUEST_FAILED"));
      }
      const result=consume?await consume(response,1024*1024,controller.signal):await readJson(response,spec.bytes);
      if(controller.signal.aborted)fail(signal?.aborted?"CANCELLED":"TIMEOUT");
      return result;
    }catch(e){
      if(controller.signal.aborted)fail(signal?.aborted?"CANCELLED":"TIMEOUT");
      if(e instanceof GatewayError)throw e;
      fail(networkErrorCode(e));
    }finally{clearTimeout(timer);signal?.removeEventListener("abort",onAbort);}
  };
}

export function openRouterTransport({apiKey,fetchImpl}){
 if(apiKey===null||apiKey===undefined)fail("BAD_PROVIDER_SECRET");
 return fixedTransport({apiKey,fetchImpl,ops:operations});
}
// Exact loopback or private IPv4. No DNS, public hosts or arbitrary paths.
export function ollamaTransport({mode,apiKey,fetchImpl,localOrigin="http://127.0.0.1:11434",localTimeoutMs=LIMITS.timeoutMs}){
 if(!["local","proxy","cloud"].includes(mode))fail("BAD_PROVIDER_CONFIG");
 if(mode==="cloud"&&(apiKey===null||apiKey===undefined))fail("BAD_PROVIDER_SECRET");
 if(mode!=="cloud"&&(typeof localOrigin!=="string"||!/^http:\/\/[0-9.]+:[1-9][0-9]{0,4}$/.test(localOrigin)||Number(localOrigin.split(":").at(-1))>65535))fail("NETWORK_POLICY_DENIED");
 if(mode!=="cloud")openWebUIOrigin(localOrigin,{allowHttp:true});
 checkedLocalTimeout(localTimeoutMs);
 const timeout=mode==="local"?localTimeoutMs:LIMITS.timeoutMs;
 const origin=mode==="cloud"?"https://ollama.com":localOrigin;
 return fixedTransport({apiKey:mode==="cloud"?apiKey:null,fetchImpl,ops:{
  models:{url:origin+"/api/tags",method:"GET",bytes:8*1024*1024,timeout:15000},
  chat:{url:origin+"/api/chat",method:"POST",bytes:256*1024,timeout:timeout},
  show:{url:origin+"/api/show",method:"POST",bytes:2*1024*1024,timeout:15000},
  ps:{url:origin+"/api/ps",method:"GET",bytes:2*1024*1024,timeout:15000},
  generate:{url:origin+"/api/generate",method:"POST",bytes:256*1024,timeout:timeout}
 }});
}

export function openWebUITransport({origin,apiKey,allowHttp=false,apiVersion="api",fetchImpl,localTimeoutMs=LIMITS.timeoutMs}){
 if(apiKey===null||apiKey===undefined)fail("BAD_PROVIDER_SECRET");
 checkedLocalTimeout(localTimeoutMs);
 const base=openWebUIOrigin(origin,{allowHttp});
 if(!["api","api/v1"].includes(apiVersion))fail("BAD_PROVIDER_CONFIG");
 return fixedTransport({apiKey,fetchImpl,ops:{
  models:{url:base+"/"+apiVersion+"/models",method:"GET",bytes:4*1024*1024,timeout:15000},
  chat:{url:base+"/"+apiVersion+"/chat/completions",method:"POST",bytes:256*1024,timeout:localTimeoutMs}
 }});
}
