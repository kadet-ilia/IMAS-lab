import {GatewayError,LIMITS} from "../../core/gateway.mjs";
import {ollamaTransport} from "../../security/networkPolicy.mjs";
import {lines,parseEvent,appendText,usageOf} from "../../core/streams.mjs";
import {localOllamaQueue} from "../../core/localQueue.mjs";
const fail=code=>{throw new GatewayError(code);};
const idOk=x=>typeof x==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(x);
const remote=m=>Boolean(m?.remote_model||m?.remote_host||m?.details?.remote_model||m?.details?.remote_host)||/(?:[-:]cloud)(?::|$)/i.test(m?.name??m?.model??"");
export function createOllamaAdapter({mode,apiKey,localOrigin,localTimeoutMs,verifiedLocal=false,allowedModels=[],fetchImpl,clock=Date.now,queue=localOllamaQueue}){
 const request=ollamaTransport({mode,apiKey,fetchImpl,localOrigin,localTimeoutMs});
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
   const isRemote=remote(m);
   if((mode==="local"&&isRemote)||(mode==="proxy"&&!isRemote))return [];
   const local=mode==="local"&&verifiedLocal===true&&/^[a-f0-9]{64}$/i.test(m.digest??"");
   const cloud=mode==="cloud"||mode==="proxy";
   const location=local?"local":cloud?"cloud":"unknown";
   return [{modelId,...(local?{modelRevision:m.digest.toLowerCase()}:{}),executionLocation:location,verifiedLocal:local,freeVerified:local,availability:"listed",
    eligible:allow.has(modelId)&&location!=="unknown",capabilities:Array.isArray(m.capabilities)?m.capabilities.filter(x=>typeof x==="string"&&/^[a-z_]{1,40}$/.test(x)).slice(0,30):[],contextWindow:Number.isSafeInteger(m.details?.context_length)&&m.details.context_length>0?m.details.context_length:null,structuredOutput:local?"supported_by_api":"unsupported_or_unknown",mode}];
  });
  checkedAt=clock();return catalog.map(m=>({...m}));
 }
 async function generate({modelId,messages,maxOutputTokens,signal,onDelta,responseSchema,nativeGenerate=false,thinking,temperature,contextTokens}){
  if(contextTokens&&mode==="local"&&checkedAt!==null&&clock()-checkedAt>60000){
   const revision=catalog?.find(m=>m.modelId===modelId&&m.eligible)?.modelRevision;
   if(!revision)fail("MODEL_NOT_REGISTERED");
   await listModels({signal});
   if(catalog.find(m=>m.modelId===modelId&&m.eligible)?.modelRevision!==revision){
    catalog=null;checkedAt=null;fail("ROLE_MODEL_REVISION_CHANGED");
   }
  }
  eligible(modelId);
  if(!Array.isArray(messages)||!messages.length||messages.length>16||messages.some(m=>!m||!["system","user"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||Object.keys(m).some(k=>!["role","content"].includes(k))))fail("BAD_MESSAGES");
  if(new TextEncoder().encode(JSON.stringify(messages)).length>LIMITS.requestBytes)fail("REQUEST_TOO_LARGE");
  if(!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>LIMITS.outputTokens)fail("BAD_OUTPUT_LIMIT");
  const dispatch=async()=>{
   eligible(modelId);
   if(busy)fail("PROVIDER_BUSY");busy=true;
   try{
   const body={model:modelId,messages:messages.map(({role,content})=>({role,content})),stream:typeof onDelta==="function",options:{num_predict:maxOutputTokens,...(mode==="local"&&contextTokens?{num_ctx:contextTokens}:{}),...(temperature!==undefined?{temperature}:{})},tools:[]};
   // Default to the provider's reasoning policy except for explicitly supported opt-out.
   const descriptor=catalog.find(m=>m.modelId===modelId);
   if(thinking===false&&descriptor.capabilities.includes("thinking"))body.think=false;
   if(responseSchema&&mode==="local")body.format=responseSchema;
   if(nativeGenerate){
    if(body.stream||messages.filter(m=>m.role==="user").length!==1||messages.filter(m=>m.role==="system").length>1)fail("BAD_NATIVE_GENERATION");
    const native={model:modelId,prompt:messages.find(m=>m.role==="user").content,stream:false,options:body.options,...(body.format?{format:body.format}:{}),...(body.think===false?{think:false}:{})};
    const system=messages.find(m=>m.role==="system");if(system)native.system=system.content;
    const r=await request("generate",{body:native,signal});
    if(r?.error||r?.model!==modelId)fail("BAD_PROVIDER_RESPONSE");
    verifyTerminal(r,r.response,r.thinking);
    return {text:r.response,usage:usageOf(r.prompt_eval_count,r.eval_count,null)};
   }
   if(body.stream)return await request("chat",{body,signal,consume:(response,limit,s)=>readOllama(response,limit,s,modelId,onDelta)});
   const r=await request("chat",{body,signal});
   verify(r,modelId);
   verifyTerminal(r,r.message?.content,r.message?.thinking);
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
function verifyTerminal(r,text,thinking){
 if(r.done!==true)fail("INCOMPLETE_STREAM");
 if(r.done_reason==="length")fail("OUTPUT_TRUNCATED");
 if(r.done_reason!=="stop")fail("BAD_PROVIDER_RESPONSE");
 if(typeof text!=="string"||new TextEncoder().encode(text).length>LIMITS.responseBytes)fail("BAD_PROVIDER_RESPONSE");
 if(!text.trim())fail(typeof thinking==="string"&&thinking.trim()?"THINKING_ONLY":"EMPTY_PROVIDER_RESPONSE");
}
function verify(r,id){
 if(r?.error||r?.model!==id||r.message?.role!=="assistant"||r.message?.tool_calls?.length)fail("BAD_PROVIDER_RESPONSE");
}
async function readOllama(response,limit,signal,modelId,onDelta){
 if(!response.headers.get("content-type")?.includes("application/x-ndjson"))fail("BAD_PROVIDER_RESPONSE");
 let text="",done=false,usage=null,hasThinking=false;
 for await(const line of lines(response,limit,signal)){
  if(!line.trim())continue;if(done)fail("BAD_PROVIDER_RESPONSE");
  const r=parseEvent(line);verify(r,modelId);
  if(typeof r.message.thinking==="string"&&r.message.thinking.trim())hasThinking=true;
  text=appendText(text,r.message.content,LIMITS.responseBytes,onDelta);
  if(r.done===true){if(r.done_reason==="length")fail("OUTPUT_TRUNCATED");if(r.done_reason!=="stop")fail("BAD_PROVIDER_RESPONSE");done=true;usage=usageOf(r.prompt_eval_count,r.eval_count,null);}
 }
 if(!done)fail("INCOMPLETE_STREAM");
 if(!text.trim())fail(hasThinking?"THINKING_ONLY":"EMPTY_PROVIDER_RESPONSE");
 return {text,usage};
}
