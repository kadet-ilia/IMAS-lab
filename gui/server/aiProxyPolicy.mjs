import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
const fail=code=>{throw new GatewayError(code);};
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export function proxyPublicEnabled(env){
 return env.AI_GATEWAY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"&&env.AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED==="true";
}
export function approvedProxySource(env,sourceSha256){
 if(!proxyPublicEnabled(env))return false;
 const raw=env.AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256??"";
 if(typeof raw!=="string"||raw.length>10000)fail("BAD_PROVIDER_CONFIG");
 const hashes=raw.split(",").map(s=>s.trim()).filter(Boolean);
 if(hashes.some(h=>!sha(h))||new Set(hashes).size!==hashes.length)fail("BAD_PROVIDER_CONFIG");
 return proxyPublicEnabled(env)&&sha(sourceSha256)&&hashes.includes(sourceSha256);
}
export function proxyProviderEnv(env,{sourceSha256,externalConsent}={}){
 if(!proxyPublicEnabled(env))fail("PROXY_PUBLIC_ANALYSIS_DISABLED");
 if(!approvedProxySource(env,sourceSha256))fail("PROXY_SOURCE_NOT_APPROVED");
 if(externalConsent!==true)fail("EXTERNAL_CONSENT_REQUIRED");
 return proxyOperatorEnv(env);
}
// Interactive standard analysis only: authorization is the operator's launch.
// ISAP continues to call proxyProviderEnv with the exact source allowlist.
export function proxyOperatorEnv(env){
 if(!proxyPublicEnabled(env))fail("PROXY_PUBLIC_ANALYSIS_DISABLED");
 return {...env,AI_GATEWAY_OPENROUTER_ENABLED:"false",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"false",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"false",AI_GATEWAY_OPENWEBUI_ENABLED:"false",AI_GATEWAY_GEMINI_ENABLED:"false",AI_GATEWAY_ZAI_ENABLED:"false",AI_GATEWAY_GIGACHAT_ENABLED:"false",__selectedCloud:undefined,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true"};
}
