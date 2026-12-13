import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {createOpenWebUIAdapter} from "../../ai-gateway/providers/openwebui/adapter.mjs";
import {openWebUIConfig} from "../../ai-gateway/config/providerConfig.mjs";

const flags={
 "ollama-local":"AI_GATEWAY_OLLAMA_LOCAL_ENABLED",
 "ollama-cloud":"AI_GATEWAY_OLLAMA_CLOUD_ENABLED",
 "openrouter-default":"AI_GATEWAY_OPENROUTER_ENABLED",
 "openwebui-local":"AI_GATEWAY_OPENWEBUI_ENABLED"
};
const secrets={"ollama-cloud":"OLLAMA_API_KEY","openrouter-default":"OPENROUTER_API_KEY","openwebui-local":"OPENWEBUI_API_KEY"};
const fail=code=>{throw new GatewayError(code);};
export const directCloud=id=>id==="ollama-cloud"||id==="openrouter-default";
export const publicSource=(env,hash)=>Boolean(hash)&&(env.AI_GATEWAY_COMPANION_PUBLIC_SHA256||"").split(",").map(s=>s.trim()).includes(hash);

export function onlyProvider(env,id){
 if(!Object.hasOwn(flags,id))fail("BAD_REQUEST");
 const selected={...env,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"false"};
 for(const [name,flag] of Object.entries(flags))if(name!==id)selected[flag]="false";
 return selected;
}

// The operator may change only the port of a loopback service. Never forward a
// previously saved WebUI credential to another port or inherit its attestation.
export function connectionPatch(env,body){
 const id=body?.connectionId;
 if(typeof id!=="string"||!Object.hasOwn(flags,id)||Object.keys(body).some(k=>!["connectionId","port","apiKey","attest"].includes(k)))fail("BAD_REQUEST");
 const patch={[flags[id]]:"true"};
 if(directCloud(id)){
  if(body.port!==undefined||body.attest!==undefined)fail("BAD_REQUEST");
 }else{
  if(body.attest!==undefined&&typeof body.attest!=="boolean")fail("BAD_REQUEST");
  if(!Number.isInteger(body.port)||body.port<1||body.port>65535)fail("BAD_REQUEST");
  const web=id==="openwebui-local";
  const prefix=web?"AI_GATEWAY_OPENWEBUI":"AI_GATEWAY_OLLAMA_LOCAL";
  const prior=env[prefix+"_ORIGIN"]||(!web?"http://127.0.0.1:11434":"");
  const origin=(web?"https":"http")+"://127.0.0.1:"+body.port;
  if(prior!==origin){
   if(web&&!body.apiKey)fail("BAD_PROVIDER_SECRET");
   patch[prefix+"_ATTESTED"]="false";
  }
  if(body.attest===true)patch[prefix+"_ATTESTED"]="true";
  if(!web&&env.AI_GATEWAY_OLLAMA_PROXY_ENABLED==="true"&&patch[prefix+"_ATTESTED"]==="true")fail("LOCAL_ATTESTATION_CONFLICT");
  patch[prefix+"_ORIGIN"]=origin;
 }
 if(body.apiKey!==undefined){
  if(!secrets[id]||typeof body.apiKey!=="string"||!/^([!-~]){8,512}$/.test(body.apiKey))fail("BAD_PROVIDER_SECRET");
  patch[secrets[id]]=body.apiKey;
 }
 return patch;
}

const modelLists={
 "ollama-local":"AI_GATEWAY_OLLAMA_LOCAL_MODELS",
 "ollama-cloud":"AI_GATEWAY_OLLAMA_CLOUD_MODELS",
 "openwebui-local":"AI_GATEWAY_OPENWEBUI_MODELS"
};
export async function connectProvider({env,baseline=env,body,discover,openGateway,signal,dist,fetchImpl}){
 const {permitModel,...input}=body;
 const list=Object.hasOwn(modelLists,input.connectionId)?modelLists[input.connectionId]:null;
 const sessionChoice=!!list&&!baseline[list]?.trim();
 if(permitModel!==undefined&&(!sessionChoice||typeof permitModel!=="string"||!/^[A-Za-z0-9._:/-]{1,200}$/.test(permitModel)))fail("BAD_REQUEST");
 const id=body.connectionId,patch=connectionPatch(env,input);
 if(permitModel!==undefined)patch[list]=permitModel;
 const selected=onlyProvider({...env,...patch},id);
 let models;
 if(id==="ollama-local"){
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
   (id==="ollama-cloud"?m.executionLocation==="cloud":m.verifiedLocal&&m.transportSecurity!=="plaintext")))fail("DATA_POLICY_DENIED");
 Object.assign(env,patch);
 return {models,providers:[{connectionId:id,sessionChoice,status:"reachable",modelCount:models.length}]};
}
