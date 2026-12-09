import {GatewayError,LIMITS} from "../../core/gateway.mjs";
import {openRouterTransport} from "../../security/networkPolicy.mjs";
import {catalogModels,OPENROUTER_MODELS} from "./models.mjs";
import {sse,parseEvent,appendText,usageOf} from "../../core/streams.mjs";
const fail=code=>{throw new GatewayError(code);};
const bytes=value=>new TextEncoder().encode(value).length;
export function createOpenRouterAdapter({apiKey,fetchImpl,clock=Date.now}){
  const request=openRouterTransport({apiKey,fetchImpl});
  let catalog=null,checkedAt=null;
  async function listModels({signal}={}){
    // Invalidate on any refresh failure. Never reuse stale pricing.
    catalog=null;checkedAt=null;
    const payload=await request("models",{signal});
    try{catalog=catalogModels(payload);checkedAt=clock();return catalog.slice();}
    catch{fail("BAD_PROVIDER_CATALOG");}
  }
  async function generate({modelId,messages,maxOutputTokens,signal,onDelta,temperature}){
    if(!OPENROUTER_MODELS.some(m=>m.modelId===modelId&&m.api==="chat"))fail("MODEL_NOT_REGISTERED");
    const elapsed=clock()-checkedAt;
    if(!catalog||checkedAt===null||!Number.isFinite(elapsed)||elapsed<0||elapsed>60000)fail("PRICE_VERIFICATION_EXPIRED");
    const model=catalog.find(m=>m.modelId===modelId);
    if(!model?.eligible)fail("PRICE_NOT_VERIFIED");
    if(!Array.isArray(messages)||!messages.length||messages.length>16||messages.some(m=>!m||
      !["system","user"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||
      Object.keys(m).some(k=>!["role","content"].includes(k))))fail("BAD_MESSAGES");
    if(bytes(JSON.stringify(messages))>LIMITS.requestBytes)fail("REQUEST_TOO_LARGE");
    if(!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>LIMITS.outputTokens)fail("BAD_OUTPUT_LIMIT");
    const body={
      model:modelId,messages:messages.map(({role,content})=>({role,content})),max_tokens:maxOutputTokens,...(temperature!==undefined?{temperature}:{}),stream:typeof onDelta==="function",
      provider:{allow_fallbacks:false,require_parameters:true,max_price:{prompt:0,completion:0,request:0,image:0}},
      plugins:[],tool_choice:"none"
    };
    if(body.stream){
      body.stream_options={include_usage:true};
      return request("chat",{signal,body,consume:(response,limit,streamSignal)=>readChatStream(response,limit,streamSignal,modelId,onDelta)});
    }
    const payload=await request("chat",{signal,body});
    const choice=payload?.choices?.[0],message=choice?.message;
    // OpenRouter may return the same canonical ID without its :free routing suffix.
    if(![modelId,modelId.slice(0,-5)].includes(payload?.model)||payload.error||choice?.error||
      choice?.finish_reason!=="stop"||message?.role!=="assistant"||message.tool_calls?.length||
      typeof message?.content!=="string"||!message.content.trim()||bytes(message.content)>LIMITS.responseBytes)fail("BAD_PROVIDER_RESPONSE");
    if(payload.usage?.cost!==undefined&&payload.usage.cost!==0&&payload.usage.cost!=="0")fail("UNEXPECTED_PROVIDER_COST");
    return {text:message.content,...(payload.usage?.prompt_tokens!==undefined||payload.usage?.completion_tokens!==undefined?{usage:usageOf(payload.usage.prompt_tokens,payload.usage.completion_tokens,payload.usage.cost)}:{})};
  }
  return Object.freeze({listModels,generate});
}

function checkCost(usage){
 if(usage?.cost!==undefined&&usageOf(null,null,usage.cost).cost!==0)fail("UNEXPECTED_PROVIDER_COST");
}
async function readChatStream(response,limit,signal,modelId,onDelta){
 if(!response.headers.get("content-type")?.includes("text/event-stream"))fail("BAD_PROVIDER_RESPONSE");
 let text="",done=false,finish=false,usage=null;
 for await(const raw of sse(response,limit,signal)){
  if(done)fail("BAD_PROVIDER_RESPONSE");
  if(raw==="[DONE]"){done=true;continue;}
  const chunk=parseEvent(raw);
  if(chunk?.error||![modelId,modelId.slice(0,-5)].includes(chunk?.model))fail("BAD_PROVIDER_RESPONSE");
  if(chunk.usage){checkCost(chunk.usage);usage=usageOf(chunk.usage.prompt_tokens,chunk.usage.completion_tokens,chunk.usage.cost);}
  if(!Array.isArray(chunk.choices)||chunk.choices.length>1)fail("BAD_PROVIDER_RESPONSE");
  const c=chunk.choices[0];
  if(!c)continue;
  if(finish||c.error||c.delta?.tool_calls?.length||c.delta?.function_call||c.delta?.role&&c.delta.role!=="assistant")fail("BAD_PROVIDER_RESPONSE");
  text=appendText(text,c.delta?.content,LIMITS.responseBytes,onDelta);
  if(c.finish_reason!==null&&c.finish_reason!==undefined){if(c.finish_reason!=="stop")fail("BAD_PROVIDER_RESPONSE");finish=true;}
 }
 if(!done||!finish||!text.trim())fail("INCOMPLETE_STREAM");
 return {text,usage};
}
