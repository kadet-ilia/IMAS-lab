import {GatewayError,LIMITS} from "../../core/gateway.mjs";
import {ollamaTransport} from "../../security/networkPolicy.mjs";
import {lines,parseEvent,appendText,usageOf} from "../../core/streams.mjs";
import {localOllamaQueue} from "../../core/localQueue.mjs";
const fail=code=>{throw new GatewayError(code);};
const idOk=x=>typeof x==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(x);
const remote=m=>Boolean(m?.remote_model||m?.remote_host||m?.details?.remote_model||m?.details?.remote_host)||/(?:[-:]cloud)(?::|$)/i.test(m?.name??m?.model??"");
export function createOllamaAdapter({mode,apiKey,verifiedLocal=false,allowedModels=[],fetchImpl,clock=Date.now,queue=localOllamaQueue}){
 const request=ollamaTransport({mode,apiKey,fetchImpl});
 if(!Array.isArray(allowedModels)||allowedModels.some(m=>!idOk(m)))fail("BAD_PROVIDER_CONFIG");
 const allow=new Set(allowedModels);
 let catalog=null,checkedAt=null,busy=false;
 const fresh=()=>{if(!catalog||checkedAt===null||clock()<checkedAt||clock()-checkedAt>60000)fail("MODEL_CATALOG_EXPIRED");};
 const eligible=id=>{fresh();if(!catalog.find(m=>m.modelId===id&&m.eligible))fail("MODEL_NOT_REGISTERED");};
 async function listModels({signal}={}){
  catalog=null;checkedAt=null;
  const payload=await request("models",{signal});
  if(!Array.isArray(payload?.models)||payload.models.length>5000)fail("BAD_PROVIDER_CATALOG");
  const counts=new Map();
  for(const m of payload.models){const id=m?.name??m?.model;if(idOk(id))counts.set(id,(counts.get(id)??0)+1);}
  catalog=payload.models.flatMap(m=>{
   const modelId=m?.name??m?.model;
   if(!idOk(modelId)||counts.get(modelId)!==1||(m.name&&m.model&&m.name!==m.model))return [];
   const local=mode==="local"&&verifiedLocal===true&&!remote(m)&&/^[a-f0-9]{64}$/i.test(m.digest??"");
   const cloud=mode==="cloud"||(mode==="proxy"&&remote(m));
   const location=local?"local":cloud?"cloud":"unknown";
   return [{modelId,executionLocation:location,verifiedLocal:local,freeVerified:local,availability:"listed",
    eligible:allow.has(modelId)&&location!=="unknown",structuredOutput:local?"supported_by_api":"unsupported_or_unknown",mode}];
  });
  checkedAt=clock();return catalog.map(m=>({...m}));
 }
 async function generate({modelId,messages,maxOutputTokens,signal,onDelta,responseSchema,nativeGenerate=false}){
  eligible(modelId);
  if(!Array.isArray(messages)||!messages.length||messages.length>16||messages.some(m=>!m||!["system","user"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||Object.keys(m).some(k=>!["role","content"].includes(k))))fail("BAD_MESSAGES");
  if(new TextEncoder().encode(JSON.stringify(messages)).length>LIMITS.requestBytes)fail("REQUEST_TOO_LARGE");
  if(!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>LIMITS.outputTokens)fail("BAD_OUTPUT_LIMIT");
  const dispatch=async()=>{
   eligible(modelId);
   if(busy)fail("PROVIDER_BUSY");busy=true;
   try{
   const body={model:modelId,messages:messages.map(({role,content})=>({role,content})),stream:typeof onDelta==="function",options:{num_predict:maxOutputTokens},tools:[]};
   if(responseSchema&&mode==="local")body.format=responseSchema;
   if(nativeGenerate){
    if(body.stream||messages.filter(m=>m.role==="user").length!==1||messages.filter(m=>m.role==="system").length>1)fail("BAD_NATIVE_GENERATION");
    const native={model:modelId,prompt:messages.find(m=>m.role==="user").content,stream:false,options:body.options,...(body.format?{format:body.format}:{})};
    const system=messages.find(m=>m.role==="system");if(system)native.system=system.content;
    const r=await request("generate",{body:native,signal});
    if(r?.error||r?.model!==modelId||r.done!==true||r.done_reason!=="stop"||typeof r.response!=="string"||!r.response.trim()||new TextEncoder().encode(r.response).length>LIMITS.responseBytes)fail("BAD_PROVIDER_RESPONSE");
    return {text:r.response,usage:usageOf(r.prompt_eval_count,r.eval_count,null)};
   }
   if(body.stream)return await request("chat",{body,signal,consume:(response,limit,s)=>readOllama(response,limit,s,modelId,onDelta)});
   const r=await request("chat",{body,signal});
   verify(r,modelId);
   if(r.done!==true||r.done_reason!=="stop"||typeof r.message?.content!=="string"||!r.message.content.trim()||new TextEncoder().encode(r.message.content).length>LIMITS.responseBytes)fail("BAD_PROVIDER_RESPONSE");
   return {text:r.message.content,usage:usageOf(r.prompt_eval_count,r.eval_count,null)};
   }finally{busy=false;}
  };
  return mode==="cloud"?dispatch():queue.run(dispatch,signal);
 }
 async function showModel(modelId,{signal}={}){
  eligible(modelId);
  const r=await request("show",{body:{model:modelId},signal});
  if(!r||typeof r!=="object"||Array.isArray(r)||r.error)fail("BAD_PROVIDER_RESPONSE");
  const short=x=>typeof x==="string"&&x.length<=100?x:null;
  return {modelId,family:short(r.details?.family),parameterSize:short(r.details?.parameter_size),quantization:short(r.details?.quantization_level),capabilities:Array.isArray(r.capabilities)?r.capabilities.filter(x=>typeof x==="string"&&/^[a-z_]{1,40}$/.test(x)).slice(0,30):[]};
 }
 async function runningModels({signal}={}){
  if(mode==="cloud")fail("LOCAL_RUNTIME_REQUIRED");fresh();
  const r=await request("ps",{signal});if(!Array.isArray(r?.models))fail("BAD_PROVIDER_RESPONSE");
  const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
  return r.models.filter(m=>catalog.some(x=>x.eligible&&x.modelId===(m?.name??m?.model))).map(m=>({modelId:m.name??m.model,bytes:integer(m.size),vramBytes:integer(m.size_vram),contextLength:integer(m.context_length)}));
 }
 return Object.freeze({listModels,generate,showModel,runningModels});
}
function verify(r,id){
 if(r?.error||r?.model!==id||r.message?.role!=="assistant"||r.message?.tool_calls?.length)fail("BAD_PROVIDER_RESPONSE");
}
async function readOllama(response,limit,signal,modelId,onDelta){
 if(!response.headers.get("content-type")?.includes("application/x-ndjson"))fail("BAD_PROVIDER_RESPONSE");
 let text="",done=false,usage=null;
 for await(const line of lines(response,limit,signal)){
  if(!line.trim())continue;if(done)fail("BAD_PROVIDER_RESPONSE");
  const r=parseEvent(line);verify(r,modelId);
  text=appendText(text,r.message.content,LIMITS.responseBytes,onDelta);
  if(r.done===true){if(r.done_reason!=="stop")fail("BAD_PROVIDER_RESPONSE");done=true;usage=usageOf(r.prompt_eval_count,r.eval_count,null);}
 }
 if(!done||!text.trim())fail("INCOMPLETE_STREAM");
 return {text,usage};
}
