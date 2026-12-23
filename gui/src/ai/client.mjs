// No external endpoints or persisted credentials. A local operator explicitly
// initiates each request; loading an experiment never invokes AI.
import {SOURCE_ENVELOPE_MAX_BYTES} from "../../../ai-gateway/analysis/sourceLimits.mjs";
export function operatorOrigin(location=globalThis.location){
 return location?.protocol==="http:"&&location.hostname==="127.0.0.1"&&/^http:\/\/127\.0\.0\.1(?::\d+)?$/.test(location.origin)?location.origin:null;
}
export async function aiRequest(path,{token,trustedLocalSession=false,body,signal,fetchImpl=globalThis.fetch,location=globalThis.location}={}){
 const origin=operatorOrigin(location);
 if(!origin)throw Error("LOCAL_ORIGIN_REQUIRED");
 if(!["/api/ai/local/status","/api/ai/local/catalog","/api/ai/providers","/api/ai/models","/api/ai/local/connection","/api/ai/local/prepare","/api/ai/local/analyze"].includes(path))throw Error("BAD_REQUEST");
 if(!["/api/ai/local/status","/api/ai/local/catalog"].includes(path)&&!(trustedLocalSession&&["/api/ai/local/connection","/api/ai/local/prepare","/api/ai/local/analyze"].includes(path))&&(typeof token!=="string"||token.length<32||token.length>512))throw Error("UNAUTHORIZED");
 const localPath=path.startsWith("/api/ai/local/");
 const headers={Accept:"application/json",...(localPath?{"X-IMAS-Local-Session":"1"}:{}),...(token&&!["/api/ai/local/status","/api/ai/local/catalog"].includes(path)?{Authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})};
 const response=await fetchImpl(origin+path,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body),signal,credentials:localPath?"same-origin":"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
 if(!response.headers.get("content-type")?.includes("application/json"))throw Error("LOCAL_RUNTIME_REQUIRED");
 let data;try{data=await response.json();}catch{throw Error("BAD_API_RESPONSE");}
 if(!response.ok)throw Error(typeof data?.error==="string"&&/^[A-Z_]{1,80}$/.test(data.error)?data.error:"BAD_API_RESPONSE");
 return data;
}
export const eligibleLocal=m=>m?.eligible===true&&m.executionLocation==="local"&&m.verifiedLocal===true&&m.transportSecurity!=="plaintext"&&["ollama-local","openwebui-local"].includes(m.connectionId);
export const eligibleWebHttp=m=>m?.eligible===true&&m.connectionId==="openwebui-local"&&["local","unknown"].includes(m.executionLocation)&&m.verifiedLocal!==true&&m.transportSecurity==="plaintext"&&m.publicOnly===true;
export const eligibleProxy=m=>m?.eligible===true&&m.executionLocation==="cloud"&&m.verifiedLocal!==true&&m.connectionId==="ollama-proxy";
export function snapshotSource(experiment,result,runId,section){
 if(!/^E[1-7]$/.test(experiment)||!/^[A-Za-z0-9._:/-]{1,200}$/.test(runId)||!result||typeof result!=="object"||Array.isArray(result))throw Error("INVALID_SOURCE_IDENTITY");
 const json=JSON.stringify({experiment,runId,result,...(section?{section}:{})});
 if(new TextEncoder().encode(json).length>SOURCE_ENVELOPE_MAX_BYTES)throw Error("PAYLOAD_TOO_LARGE");
 return JSON.parse(json);
}

export function composeZaiKey(id="",secret=""){
 if(typeof id!=="string"||typeof secret!=="string")throw Error("ZAI_KEY_PARTS_INVALID");
 id=id.trim();secret=secret.trim();
 if(!id&&!secret)return undefined;
 const part=/^[A-Za-z0-9_-]+$/;
 const key=id+"."+secret;
 if(!part.test(id)||!part.test(secret)||key.length<8||key.length>2048)throw Error("ZAI_KEY_PARTS_INVALID");
 return key;
}
