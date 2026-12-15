import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {createOpenWebUIAdapter} from "../../ai-gateway/providers/openwebui/adapter.mjs";
import {openWebUIConfig} from "../../ai-gateway/config/providerConfig.mjs";

import {cloudIds,scopes} from "./aiCloud.mjs";
import {openWebUIOrigin} from "../../ai-gateway/security/openWebUIOrigin.mjs";
export const flags={
 "ollama-proxy":"AI_GATEWAY_OLLAMA_PROXY_ENABLED",
 ...Object.fromEntries(cloudIds.map(id=>[id,"AI_GATEWAY_"+id.toUpperCase()+"_ENABLED"])),
 "ollama-local":"AI_GATEWAY_OLLAMA_LOCAL_ENABLED",
 "ollama-cloud":"AI_GATEWAY_OLLAMA_CLOUD_ENABLED",
 "openrouter-default":"AI_GATEWAY_OPENROUTER_ENABLED",
 "openwebui-local":"AI_GATEWAY_OPENWEBUI_ENABLED"
};
export const secrets={...Object.fromEntries(cloudIds.map(id=>[id,id.toUpperCase()+"_API_KEY"])),"ollama-cloud":"OLLAMA_API_KEY","openrouter-default":"OPENROUTER_API_KEY","openwebui-local":"OPENWEBUI_API_KEY"};
const fail=code=>{throw new GatewayError(code);};
export const directCloud=id=>cloudIds.includes(id)||id==="ollama-cloud"||id==="openrouter-default";
export const publicSource=(env,hash)=>Boolean(hash)&&(env.AI_GATEWAY_COMPANION_PUBLIC_SHA256||"").split(",").map(s=>s.trim()).includes(hash);

export function onlyProvider(env,id){
 if(!Object.hasOwn(flags,id))fail("BAD_REQUEST");
 const selected={...env,__selectedCloud:cloudIds.includes(id)?id:undefined};
 if(id==="ollama-proxy")selected.AI_GATEWAY_OLLAMA_LOCAL_ATTESTED="false";
 for(const [name,flag] of Object.entries(flags))if(name!==id)selected[flag]="false";
 return selected;
}

// For local IPv4 endpoints, never forward a
// previously saved WebUI credential to another port or inherit its attestation.
export function connectionPatch(env,body){
 const id=body?.connectionId;
 if(typeof id!=="string"||!Object.hasOwn(flags,id)||Object.keys(body).some(k=>!["connectionId","port","ip","apiKey","attest","scope","modelName","protocol"].includes(k)))fail("BAD_REQUEST");
 if(body.protocol!==undefined&&(id!=="openwebui-local"||!["http","https"].includes(body.protocol)))fail("BAD_REQUEST");
 const patch={[flags[id]]:"true"};
 if(directCloud(id)){
  if(body.port!==undefined||body.ip!==undefined||body.attest!==undefined)fail("BAD_REQUEST");
  if(id==="gigachat"){
   patch.GIGACHAT_SCOPE=body.scope??env.GIGACHAT_SCOPE??scopes[0];
   if(!scopes.includes(patch.GIGACHAT_SCOPE))fail("BAD_REQUEST");
  }
  if(id==="zai"&&body.modelName!==undefined){
   if(typeof body.modelName!=="string"||!/^[A-Za-z0-9._:/-]{0,200}$/.test(body.modelName))fail("BAD_REQUEST");
   patch.ZAI_MODEL=body.modelName;
  }
 }else{
  if(body.attest!==undefined&&typeof body.attest!=="boolean")fail("BAD_REQUEST");
  if(!Number.isInteger(body.port)||body.port<1||body.port>65535)fail("BAD_REQUEST");
  const web=id==="openwebui-local";
  const proxy=id==="ollama-proxy";
  const prefix=web?"AI_GATEWAY_OPENWEBUI":proxy?"AI_GATEWAY_OLLAMA_PROXY":"AI_GATEWAY_OLLAMA_LOCAL";
  if(proxy)patch.AI_GATEWAY_OLLAMA_LOCAL_ENABLED="false";
  else if(!web&&body.ip!==undefined)patch.AI_GATEWAY_OLLAMA_PROXY_ENABLED="false";
  const prior=env[prefix+"_ORIGIN"]||(!web?"http://127.0.0.1:11434":"");
  const ip=body.ip??"127.0.0.1";
  if(typeof ip!=="string"||!/^[0-9.]+$/.test(ip))fail("BAD_REQUEST");
  // Respect the saved scheme unless an operator explicitly selects another.
  // HTTP is a server-side opt-in; no fallback or automatic downgrade.
  const protocol=web?(body.protocol??(prior.startsWith("http://")?"http":"https")):"http";
  if(web&&protocol==="http"&&env.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED!=="true")fail("OPENWEBUI_HTTP_DISABLED");
  const origin=openWebUIOrigin(protocol+"://"+ip+":"+body.port,{allowHttp:true});
  const previous=prior?openWebUIOrigin(prior,{allowHttp:true}):"";
  if(previous!==origin){
   if(web&&!body.apiKey)fail("BAD_PROVIDER_SECRET");
   if(!proxy)patch[prefix+"_ATTESTED"]="false";
  }
  if(web&&protocol==="http"){
   if(body.attest===true)fail("DATA_POLICY_DENIED");
   patch[prefix+"_ATTESTED"]="false";
  }else if(!proxy&&body.attest!==undefined)patch[prefix+"_ATTESTED"]=String(body.attest);
  if(!web&&body.ip===undefined&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"&&patch[prefix+"_ATTESTED"]==="true")fail("LOCAL_ATTESTATION_CONFLICT");
  patch[prefix+"_ORIGIN"]=origin;
 }
 if(body.apiKey!==undefined){
  if(!secrets[id]||typeof body.apiKey!=="string"||!/^([!-~]){8,2048}$/.test(body.apiKey)||(!cloudIds.includes(id)&&body.apiKey.length>512))fail("BAD_PROVIDER_SECRET");
  patch[secrets[id]]=body.apiKey;
 }
 return patch;
}

export const modelLists={
 "ollama-proxy":"AI_GATEWAY_OLLAMA_PROXY_MODELS",
 "ollama-local":"AI_GATEWAY_OLLAMA_LOCAL_MODELS",
 "ollama-cloud":"AI_GATEWAY_OLLAMA_CLOUD_MODELS",
 "openwebui-local":"AI_GATEWAY_OPENWEBUI_MODELS"
};
export async function connectProvider({env,baseline=env,body,discover,openGateway,signal,dist,fetchImpl}){
 const {permitModel,...input}=body;
 const list=Object.hasOwn(modelLists,input.connectionId)?modelLists[input.connectionId]:null;
 const sessionChoice=!!list&&!baseline[list]?.trim()&&!(input.connectionId==="openwebui-local"&&(input.protocol==="http"||input.protocol===undefined&&env.AI_GATEWAY_OPENWEBUI_ORIGIN?.startsWith("http://")));
 if(permitModel!==undefined&&(!sessionChoice||typeof permitModel!=="string"||!/^[A-Za-z0-9._:/-]{1,200}$/.test(permitModel)))fail("BAD_REQUEST");
 const id=body.connectionId,patch=connectionPatch(env,input);
 if(permitModel!==undefined)patch[list]=permitModel;
 const selected=onlyProvider({...env,...patch},id);
 let models;
 if(id==="ollama-local"||id==="ollama-proxy"){
  const catalog=await discover({env:selected,signal});
  const provider=catalog.providers.find(p=>p.connectionId===id);
  if(provider?.status==="error")fail(provider.code||"DISCOVERY_UNAVAILABLE");
  models=catalog.models.filter(m=>m.connectionId===id);
 }else if(id==="openwebui-local"){
  const adapter=createOpenWebUIAdapter({...openWebUIConfig(selected,"local"),fetchImpl});
  models=(await adapter.listModels({signal})).map(m=>({...m,connectionId:id,providerId:"openwebui"}));
 }else{
  const session=await openGateway({env:selected,subject:"operator",dist,signal});
  try{
   if(session.discoveryErrors?.length)fail(session.discoveryErrors[0].code);
   models=session.catalog.filter(m=>m.connectionId===id);
  }finally{session.close();}
 }
 if(signal.aborted)fail("CANCELLED");
 if(permitModel!==undefined&&!models.some(m=>m.modelId===permitModel&&m.eligible&&
   (id==="ollama-cloud"||id==="ollama-proxy"?m.executionLocation==="cloud":m.verifiedLocal&&m.transportSecurity!=="plaintext")))fail("DATA_POLICY_DENIED");
 Object.assign(env,patch);
 return {models,providers:[{connectionId:id,sessionChoice,status:"reachable",modelCount:models.length}]};
}
