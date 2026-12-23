import {GatewayError,LIMITS} from "../../core/gateway.mjs";
import {openWebUITransport} from "../../security/networkPolicy.mjs";
import {openWebUIOrigin} from "../../security/openWebUIOrigin.mjs";
import {sse,parseEvent,appendText,usageOf} from "../../core/streams.mjs";
import {createLocalQueue} from "../../core/localQueue.mjs";
const sharedQueue=createLocalQueue();
const fail=code=>{throw new GatewayError(code);};
const idOk=x=>typeof x==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(x);
export function createOpenWebUIAdapter({origin,apiKey,allowHttp=false,apiVersion="api",localTimeoutMs,attested=false,publicCatalog=false,allowedModels=[],fetchImpl,clock=Date.now,queue=sharedQueue}){
 const base=openWebUIOrigin(origin,{allowHttp});
 const transport=openWebUITransport({origin:base,apiKey,allowHttp,apiVersion,fetchImpl,localTimeoutMs});
 if(!Array.isArray(allowedModels)||allowedModels.some(m=>!idOk(m)))fail("BAD_PROVIDER_CONFIG");
 const allow=new Set(allowedModels);
 const publicHttp=publicCatalog===true&&allowHttp&&base.startsWith("http://");
 let catalog=null,checkedAt=null;
 function eligible(id){
  if(!catalog||checkedAt===null||clock()<checkedAt||clock()-checkedAt>60000)fail("MODEL_CATALOG_EXPIRED");
  if(!catalog.some(m=>m.modelId===id&&m.eligible))fail("MODEL_NOT_REGISTERED");
 }
 async function listModels({signal}={}){
  catalog=null;checkedAt=null;
  const r=await transport("models",{signal});
  if(!Array.isArray(r?.data)||r.data.length>5000)fail("BAD_PROVIDER_CATALOG");
  const counts=new Map();
  for(const row of r.data)if(idOk(row?.id))counts.set(row.id,(counts.get(row.id)??0)+1);
  // No inference on arbitrary discovered models. Operator attestation refers to the
  // exact allowlist and disabled external connections, tools, filters, pipes and RAG.
  catalog=r.data.filter(row=>idOk(row?.id)&&counts.get(row.id)===1).map(row=>({
   modelId:row.id,executionLocation:attested===true&&allow.has(row.id)?"local":"unknown",
   verifiedLocal:attested===true&&allow.has(row.id)&&base.startsWith("https:"),freeVerified:attested===true&&allow.has(row.id),
   eligible:attested===true&&allow.has(row.id)||publicHttp&&(!allow.size||allow.has(row.id)),publicOnly:publicHttp,availability:"listed",structuredOutput:"unknown",capabilities:["completion","streaming"],
   transportSecurity:base.startsWith("https:")?"tls":"plaintext"
  }));
  checkedAt=clock();return catalog.map(m=>({...m,capabilities:[...m.capabilities]}));
 }
 async function generate({modelId,messages,maxOutputTokens,signal,onDelta,temperature}){
  eligible(modelId);
  if(!Array.isArray(messages)||!messages.length||messages.length>16||messages.some(m=>!m||!["system","user"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||Object.keys(m).some(k=>!["role","content"].includes(k))))fail("BAD_MESSAGES");
  if(new TextEncoder().encode(JSON.stringify(messages)).length>LIMITS.requestBytes)fail("REQUEST_TOO_LARGE");
  if(!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>LIMITS.outputTokens)fail("BAD_OUTPUT_LIMIT");
  return queue.run(async()=>{
   eligible(modelId);
   const body={model:modelId,messages:messages.map(({role,content})=>({role,content})),max_tokens:maxOutputTokens,...(temperature!==undefined?{temperature}:{}),
    stream:typeof onDelta==="function",tools:[],tool_choice:"none",tool_ids:[],filter_ids:[],files:[],
    features:{web_search:false,code_interpreter:false,image_generation:false,memory:false}};
   if(body.stream){body.stream_options={include_usage:true};return transport("chat",{body,signal,consume:(r,limit,s)=>readStream(r,limit,s,modelId,onDelta)});}
   const r=await transport("chat",{body,signal});
   if(r?.error||r?.model!==modelId||!Array.isArray(r.choices)||r.choices.length!==1)fail("BAD_PROVIDER_RESPONSE");
   const c=r.choices[0];
   if(c?.finish_reason==="length")fail("OUTPUT_TRUNCATED");
   if(c?.finish_reason!=="stop"||c.message?.role!=="assistant"||c.message.tool_calls?.length||c.message.function_call)fail("BAD_PROVIDER_RESPONSE");
   const text=appendText("",c.message.content,LIMITS.responseBytes);
   if(!text.trim())fail("EMPTY_PROVIDER_RESPONSE");
   return {text,usage:checkedUsage(r.usage)};
  },signal);
 }
 return Object.freeze({listModels,generate});
}
function checkedUsage(u){
 const usage=usageOf(u?.prompt_tokens,u?.completion_tokens,u?.cost);
 if(u?.cost!==undefined&&usage.cost!==0)fail("UNEXPECTED_PROVIDER_COST");
 return usage;
}
async function readStream(response,limit,signal,modelId,onDelta){
 if(!response.headers.get("content-type")?.includes("text/event-stream"))fail("BAD_PROVIDER_RESPONSE");
 let text="",done=false,finish=false,usage=null;
 for await(const raw of sse(response,limit,signal)){
  if(done)fail("BAD_PROVIDER_RESPONSE");
  if(raw==="[DONE]"){done=true;continue;}
  const r=parseEvent(raw);
  if(r?.error||r?.model!==modelId||!Array.isArray(r.choices)||r.choices.length>1)fail("BAD_PROVIDER_RESPONSE");
  if(r.usage)usage=checkedUsage(r.usage);
  const c=r.choices[0];if(!c)continue;
  if(finish||c.error||c.delta?.tool_calls?.length||c.delta?.function_call||c.delta?.role&&c.delta.role!=="assistant")fail("BAD_PROVIDER_RESPONSE");
  text=appendText(text,c.delta?.content,LIMITS.responseBytes,onDelta);
  if(c.finish_reason!==undefined&&c.finish_reason!==null){if(c.finish_reason==="length")fail("OUTPUT_TRUNCATED");if(c.finish_reason!=="stop")fail("BAD_PROVIDER_RESPONSE");finish=true;}
 }
 if(!done||!finish)fail("INCOMPLETE_STREAM");
 if(!text.trim())fail("EMPTY_PROVIDER_RESPONSE");
 return {text,usage};
}
