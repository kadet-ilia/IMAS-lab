// Node-only, repository-relative local configuration. Never import from browser or Worker.
import {readFileSync,lstatSync,writeFileSync,existsSync} from "node:fs";
import {resolve,isAbsolute} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {randomBytes} from "node:crypto";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
export const SECRET_FILE="ai-secrets.local.json";
export const allowed=new Set(["AI_GATEWAY_GEMINI_ENABLED","AI_GATEWAY_ZAI_ENABLED","AI_GATEWAY_GIGACHAT_ENABLED","GEMINI_API_KEY","ZAI_API_KEY","ZAI_MODEL","GIGACHAT_API_KEY","GIGACHAT_SCOPE","AI_GATEWAY_OLLAMA_PROXY_ORIGIN","AI_UI_PROVIDER","AI_UI_SELECTION","AI_UI_STANDARD_BYTES","AI_UI_ISAP_BYTES","AI_UI_MAX_TOKENS","AI_UI_MODE","AI_UI_MAX_CALLS","AI_UI_PEER","AI_UI_SELECTIONS","AI_GATEWAY_ENABLED","AI_GATEWAY_LOCAL_ANALYSIS_ENABLED","AI_GATEWAY_LOCAL_TIMEOUT_MS","AI_GATEWAY_PORT","AI_GATEWAY_OPERATOR_TOKEN","AI_GATEWAY_TRUSTED_LOCAL_SESSION","AI_GATEWAY_OLLAMA_LOCAL_ENABLED","AI_GATEWAY_OLLAMA_LOCAL_ORIGIN","AI_GATEWAY_OLLAMA_LOCAL_ATTESTED","AI_GATEWAY_OLLAMA_LOCAL_MODELS","AI_GATEWAY_OLLAMA_CLOUD_ENABLED","OLLAMA_API_KEY","AI_GATEWAY_OLLAMA_CLOUD_MODELS","AI_GATEWAY_OLLAMA_PROXY_ENABLED","AI_GATEWAY_OLLAMA_PROXY_MODELS","AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED","AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256","AI_GATEWAY_OPENWEBUI_ENABLED","AI_GATEWAY_OPENWEBUI_ORIGIN","AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED","AI_GATEWAY_OPENWEBUI_API_VERSION","OPENWEBUI_API_KEY","AI_GATEWAY_OPENWEBUI_ATTESTED","AI_GATEWAY_OPENWEBUI_MODELS","AI_GATEWAY_OPENROUTER_ENABLED","OPENROUTER_API_KEY","AI_GATEWAY_QUOTA_DB","AI_GATEWAY_DAILY_CALLS","AI_GATEWAY_MINUTE_CALLS","AI_GATEWAY_SUBJECT_DAILY_CALLS","AI_GATEWAY_DAILY_OUTPUT_TOKENS","AI_GATEWAY_LIVE_CHECK","AI_GATEWAY_COMPANION_ORIGIN","AI_GATEWAY_COMPANION_PUBLIC_SHA256"]);
const fail=code=>{throw new GatewayError(code);};
export function loadLocalSecrets({env=process.env,rootDir=root,resolveQuota=true}={}){
 const path=resolve(rootDir,SECRET_FILE);let info;
 try{info=lstatSync(path);}catch(e){if(e.code==="ENOENT")return {...env};fail("LOCAL_CONFIG_UNREADABLE");}
 if(!info.isFile()||info.isSymbolicLink()||info.size>65536)fail("LOCAL_CONFIG_INVALID");
 let parsed;
 try{parsed=JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,""));}catch{fail("LOCAL_CONFIG_INVALID_JSON");}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))fail("LOCAL_CONFIG_INVALID");
 for(const [key,value] of Object.entries(parsed)){
  if(!allowed.has(key)||typeof value!=="string"||value.length>10000||/[\u0000-\u001f\u007f]/.test(value))fail("LOCAL_CONFIG_INVALID");
  if((key.endsWith("_ENABLED")||key.endsWith("_ATTESTED")||key.endsWith("_ALLOWED")||["AI_GATEWAY_LIVE_CHECK","AI_GATEWAY_TRUSTED_LOCAL_SESSION"].includes(key))&&!["true","false"].includes(value))fail("LOCAL_CONFIG_INVALID");
 }
 const merged={...env,...parsed};
 if(resolveQuota&&merged.AI_GATEWAY_QUOTA_DB&&!isAbsolute(merged.AI_GATEWAY_QUOTA_DB))merged.AI_GATEWAY_QUOTA_DB=resolve(rootDir,merged.AI_GATEWAY_QUOTA_DB);
 return merged;
}
// Local console diagnostics only: never print credentials, addresses, tokens or model names.
export function localSecretsSummary(env,{rootDir=root}={}){
 const providers=[
  ["ollama-local","AI_GATEWAY_OLLAMA_LOCAL_ENABLED",null],
  ["ollama-proxy","AI_GATEWAY_OLLAMA_PROXY_ENABLED",null],
  ["ollama-cloud","AI_GATEWAY_OLLAMA_CLOUD_ENABLED","OLLAMA_API_KEY"],
  ["openwebui-local","AI_GATEWAY_OPENWEBUI_ENABLED","OPENWEBUI_API_KEY"],
  ["openrouter-default","AI_GATEWAY_OPENROUTER_ENABLED","OPENROUTER_API_KEY"],
  ["gemini","AI_GATEWAY_GEMINI_ENABLED","GEMINI_API_KEY"],
  ["zai","AI_GATEWAY_ZAI_ENABLED","ZAI_API_KEY"],
  ["gigachat","AI_GATEWAY_GIGACHAT_ENABLED","GIGACHAT_API_KEY"]
 ];
 return {filePresent:existsSync(resolve(rootDir,SECRET_FILE)),
  gatewayEnabled:env.AI_GATEWAY_ENABLED==="true",analysisEnabled:env.AI_GATEWAY_LOCAL_ANALYSIS_ENABLED==="true",
  operatorTokenPresent:!!env.AI_GATEWAY_OPERATOR_TOKEN,trustedLocalSession:env.AI_GATEWAY_TRUSTED_LOCAL_SESSION==="true",
  selectedProvider:providers.some(([id])=>id===env.AI_UI_PROVIDER)?env.AI_UI_PROVIDER:null,
  providers:Object.fromEntries(providers.map(([id,flag,key])=>[id,{enabled:env[flag]==="true",...(key?{hasKey:!!env[key]}:{})}]))};
}
export function initializeLocalSecrets({rootDir=root}={}){
 const target=resolve(rootDir,SECRET_FILE);
 try{
  const template=JSON.parse(readFileSync(resolve(rootDir,"ai-secrets.example.json"),"utf8"));
  template.AI_GATEWAY_OPERATOR_TOKEN=randomBytes(32).toString("hex");
  writeFileSync(target,JSON.stringify(template,null,2)+"\n",{flag:"wx",mode:0o600});
  return true;
 }catch(e){if(e.code==="EEXIST")return false;fail("LOCAL_CONFIG_INIT_FAILED");}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  if(!["--init","--check"].includes(process.argv[2]))fail("LOCAL_CONFIG_BAD_COMMAND");
  if(process.argv[2]==="--init")console.log(initializeLocalSecrets()?"Created "+SECRET_FILE+"; edit local settings before use.":"Existing local configuration preserved.");
  const env=loadLocalSecrets();
  const summary=localSecretsSummary(env);
  console.log("[AI config] "+JSON.stringify(summary));
  if(process.argv[2]==="--check"&&!summary.filePresent)process.exitCode=1;
 }catch(e){console.error("Local configuration:",e instanceof GatewayError?e.code:"LOCAL_CONFIG_FAILED");process.exitCode=1;}
}
