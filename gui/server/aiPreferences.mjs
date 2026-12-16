import {writeFileSync,renameSync,unlinkSync,existsSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {allowed,loadLocalSecrets,SECRET_FILE} from "./aiSecrets.mjs";
import {flags,secrets,modelLists,connectionPatch} from "./aiConnection.mjs";
import {openWebUIOrigin} from "../../ai-gateway/security/openWebUIOrigin.mjs";
import {scopes} from "./aiCloud.mjs";
const fail=()=>{throw new GatewayError("LOCAL_CONFIG_INVALID");};
const hosts=["AI_GATEWAY_OLLAMA_LOCAL_ORIGIN","AI_GATEWAY_OLLAMA_PROXY_ORIGIN","AI_GATEWAY_OPENWEBUI_ORIGIN"];
const preferences=[...allowed].filter(k=>k.startsWith("AI_UI_"));
const editable=[...preferences,...hosts,...Object.values(secrets),...Object.values(modelLists),"GIGACHAT_SCOPE","ZAI_MODEL","AI_GATEWAY_OPENWEBUI_API_VERSION","AI_GATEWAY_OPENWEBUI_ATTESTED","AI_GATEWAY_OLLAMA_LOCAL_ATTESTED"];
const keys=new Set(Object.values(secrets));
const pick=(data,fields)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]));
export function publicPreferences(env){
 return {values:pick(env,[...editable.filter(k=>!keys.has(k)),"AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED"]),hasKey:Object.fromEntries(Object.entries(secrets).map(([id,k])=>[id,Boolean(env[k])]))};
}
function validate(data,policy=data){
 if(!data||typeof data!=="object"||Array.isArray(data))fail();
 for(const [k,v] of Object.entries(data))if(!allowed.has(k)||typeof v!=="string"||v.length>10000||/[\u0000-\u001f\u007f]/.test(v))fail();
 for(const [key,min,max] of [["AI_UI_STANDARD_BYTES",1024,61440],["AI_UI_ISAP_BYTES",4096,61440],["AI_UI_MAX_TOKENS",1,4096],["AI_UI_MAX_CALLS",1,512]])
  if(data[key]!==undefined&&(!/^\d+$/.test(data[key])||+data[key]<min||+data[key]>max))fail();
 if(data.AI_UI_PROVIDER!==undefined&&!Object.hasOwn(flags,data.AI_UI_PROVIDER))fail();
 if(data.AI_UI_MODE&&!["standard","isap"].includes(data.AI_UI_MODE))fail();
 if(data.GIGACHAT_SCOPE&&!scopes.includes(data.GIGACHAT_SCOPE))fail();
 if(data.AI_GATEWAY_OPENWEBUI_API_VERSION&&!["api","api/v1"].includes(data.AI_GATEWAY_OPENWEBUI_API_VERSION))fail();
 for(const k of hosts)if(data[k]){
  const web=k==="AI_GATEWAY_OPENWEBUI_ORIGIN";
  openWebUIOrigin(data[k],{allowHttp:!web||policy.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED==="true"});
  if(!web&&!data[k].startsWith("http://"))fail();
 }
 for(const k of keys)if(data[k]&&!/^[!-~]{8,2048}$/.test(data[k]))fail();
 for(const k of [...Object.values(modelLists),"ZAI_MODEL"])if(data[k]&&data[k].split(",").some(id=>!/^[A-Za-z0-9._:/-]{1,200}$/.test(id.trim())))fail();
 if(data.AI_UI_SELECTIONS){
  let map;
  try{map=JSON.parse(data.AI_UI_SELECTIONS);}catch{fail();}
  if(!map||Array.isArray(map)||typeof map!=="object")fail();
  for(const [id,value] of Object.entries(map))if(!Object.hasOwn(flags,id)||typeof value!=="string"||!/^[a-zA-Z0-9._:/-]{1,200}$/.test(value))fail();
 }
 if(data.AI_UI_SELECTION&&!/^[a-z-]+\|[a-zA-Z0-9._:/-]{1,200}$/.test(data.AI_UI_SELECTION))fail();
 for(const k of ["AI_UI_PEER","AI_GATEWAY_OPENWEBUI_ATTESTED","AI_GATEWAY_OLLAMA_LOCAL_ATTESTED"])if(data[k]!==undefined&&!["true","false"].includes(data[k]))fail();
}
export function savePreferences(patch,rootDir=fileURLToPath(new URL("../../",import.meta.url))){
 const path=resolve(rootDir,SECRET_FILE),tmp=path+"."+randomUUID()+".tmp";
 const merged={...loadLocalSecrets({env:{},rootDir,resolveQuota:false}),...patch};
 validate(merged);
 const text=JSON.stringify(merged,null,2)+"\n";
 if(Buffer.byteLength(text)>65536)fail();
 try{writeFileSync(tmp,text,{mode:0o600,flag:"wx"});renameSync(tmp,path);}
 catch{if(existsSync(tmp))unlinkSync(tmp);throw new GatewayError("LOCAL_CONFIG_WRITE_FAILED");}
}
// A per-dialog copy keeps tests, imports and Cancel isolated from running jobs.
export function preferenceSession(env,baseline,rootDir){
 const drafts=new Map();
 // Only fixed-endpoint cloud credentials can be refreshed independently of
 // server policy. WebUI keys must remain bound to their specific origin.
 const managed=Object.values(secrets).filter(k=>k!=="OPENWEBUI_API_KEY");
 const webFields=["AI_GATEWAY_OPENWEBUI_ORIGIN","OPENWEBUI_API_KEY"];
 const readKeys=()=>rootDir?pick(loadLocalSecrets({env:{},rootDir,resolveQuota:false}),[...managed,...webFields]):{};
 let disk=readKeys();
 function refreshKeys(){
  const next=readKeys();
  for(const key of managed){
   if(next[key]===disk[key])continue;
   const value=next[key]??"";
   for(const draft of drafts.values()){
    if(draft.values[key]===env[key])draft.values[key]=value;
   }
   baseline[key]=env[key]=value;
  }
  // Refresh WebUI origin and credential atomically; never reuse an old key at a new origin.
  if(webFields.some(k=>next[k]!==disk[k])){
   const priorOrigin=env.AI_GATEWAY_OPENWEBUI_ORIGIN??"http://127.0.0.1:3000";
   const origin=next.AI_GATEWAY_OPENWEBUI_ORIGIN??priorOrigin;
   if(origin!==priorOrigin&&!next.OPENWEBUI_API_KEY)fail();
   openWebUIOrigin(origin,{allowHttp:env.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED==="true"});
   const patch={AI_GATEWAY_OPENWEBUI_ORIGIN:origin,OPENWEBUI_API_KEY:next.OPENWEBUI_API_KEY??"",...(origin!==priorOrigin?{AI_GATEWAY_OPENWEBUI_ATTESTED:"false"}:{})};
   for(const draft of drafts.values())if(webFields.every(k=>draft.values[k]===env[k]))Object.assign(draft.values,patch);
   Object.assign(baseline,patch);Object.assign(env,patch);
  }
  disk=next;
 }
 return function configure(input){
  const {action,session}=input;
  for(const [id,d] of drafts)if(Date.now()-d.start>3600000)drafts.delete(id);
  if(action!=="cancel")refreshKeys();
  if(action==="begin"){
   if(drafts.size>=16)drafts.delete(drafts.keys().next().value);
   const id=randomUUID();drafts.set(id,{start:Date.now(),values:{...env}});
   return {session:id,...publicPreferences(env)};
  }
  const draft=drafts.get(session);
  if(!draft)fail();
  if(action==="cancel"){drafts.delete(session);return {cancelled:true};}
  if(action==="preview")return draft.values;
  if(action==="reset"){
   draft.values={...baseline};
   return publicPreferences(draft.values);
  }
  if(action==="import"){
   validate(input.file,draft.values);
   const patch=pick(input.file,editable);
   if(patch.AI_GATEWAY_OPENWEBUI_ORIGIN!==undefined&&patch.AI_GATEWAY_OPENWEBUI_ORIGIN!==draft.values.AI_GATEWAY_OPENWEBUI_ORIGIN&&!patch.OPENWEBUI_API_KEY)patch.OPENWEBUI_API_KEY="";
   // Imported endpoint changes require fresh operator attestation, regardless of scheme.
   if(patch.AI_GATEWAY_OPENWEBUI_ORIGIN!==undefined&&patch.AI_GATEWAY_OPENWEBUI_ORIGIN!==draft.values.AI_GATEWAY_OPENWEBUI_ORIGIN)patch.AI_GATEWAY_OPENWEBUI_ATTESTED="false";
   for(const name of Object.values(modelLists))if(baseline[name]?.trim())patch[name]=baseline[name];
   draft.values={...draft.values,...patch};
   return publicPreferences(draft.values);
  }
  if(!["apply","save"].includes(action))fail();
  const ui=pick(input.ui??{},preferences);validate(ui);
  const updated={...draft.values,...ui};
  // Catalog probes may temporarily enable other providers. Restore their flags.
  for(const flag of Object.values(flags)){
   if(Object.hasOwn(env,flag))updated[flag]=env[flag];
   else delete updated[flag];
  }
  if(input.connections!==undefined&&!Array.isArray(input.connections))fail();
  for(const item of input.connections??[]){
   const patch=connectionPatch(updated,item);
   // Never enable an unselected provider merely because its fields were edited.
   for(const flag of Object.values(flags))if(item.connectionId!==ui.AI_UI_PROVIDER)delete patch[flag];
   Object.assign(updated,patch);
  }
  const fields=[...editable,...Object.values(flags)];
  const patch=pick(updated,fields);
  validate(patch,updated);
  if(action==="save"){savePreferences(patch,rootDir);disk=readKeys();Object.assign(baseline,patch);}
  Object.assign(env,patch);
  drafts.delete(session);
  return publicPreferences(env);
 };
}
