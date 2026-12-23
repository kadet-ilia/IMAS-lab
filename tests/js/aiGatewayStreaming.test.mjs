import test from "node:test";
import assert from "node:assert/strict";
import {createOpenRouterAdapter} from "../../ai-gateway/providers/openrouter/adapter.mjs";
import {OPENROUTER_MODELS} from "../../ai-gateway/providers/openrouter/models.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {generateWithFallback} from "../../ai-gateway/core/retry.mjs";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {buildDecisionRequest,normalizeDecisionResponse,createDecisionsAdapter,DECIDER_ID} from "../../ai-gateway/providers/openrouter/decisions.mjs";
const id=OPENROUTER_MODELS[0].modelId;
const request={modelId:id,messages:[{role:"user",content:"fixture"}],maxOutputTokens:128};
const row={id,pricing:{prompt:0,completion:0},architecture:{input_modalities:["text"],output_modalities:["text"]}};
const event=x=>"data: "+JSON.stringify(x)+"\r\n\r\n";
const chunk=(delta,finish_reason=null)=>({model:id,choices:[{delta,finish_reason}]});
const final=event({model:id,choices:[],usage:{prompt_tokens:4,completion_tokens:2,cost:0}});
const done="data: [DONE]\r\n\r\n";
function stream(text){
 const bytes=new TextEncoder().encode(text);
 return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}}),{headers:{"Content-Type":"text/event-stream"}});
}
async function adapter(raw){
 const a=createOpenRouterAdapter({apiKey:"fixture-key",fetchImpl:async(url,init)=>{
  if(url.endsWith("/models"))return Response.json({data:[row]});
  assert.equal(JSON.parse(init.body).stream,true);return stream(raw);
 }});
 await a.listModels();return a;
}
test("SSE handles comments, split UTF-8/CRLF and usage",async()=>{
 const a=await adapter(": keepalive\r\n\r\n"+event(chunk({role:"assistant",content:"Пр"}))+event(chunk({content:"ивет"}))+event(chunk({},"stop"))+final+done);
 const deltas=[];
 assert.deepEqual(await a.generate({...request,onDelta:d=>deltas.push(d)}),{text:"Привет",usage:{inputTokens:4,outputTokens:2,cost:0}});
 assert.deepEqual(deltas,["Пр","ивет"]);
});
test("SSE rejects missing terminator, provider errors, nonzero cost and tool output",async()=>{
 for(const [raw,code] of [
  [event(chunk({content:"a"}))+event(chunk({},"stop")),"INCOMPLETE_STREAM"],
  [event({model:id,error:{message:"secret"}})+done,"BAD_PROVIDER_RESPONSE"],
  [event(chunk({content:"a"}))+event(chunk({},"stop"))+event({model:id,choices:[],usage:{cost:1}})+done,"UNEXPECTED_PROVIDER_COST"],
  [event(chunk({tool_calls:[{}]}))+done,"BAD_PROVIDER_RESPONSE"]
 ]){
  const a=await adapter(raw);await assert.rejects(a.generate({...request,onDelta:()=>{}}),{code});
 }
});
test("fallback reserves each attempt and logs only usage metadata",async()=>{
 let reservations=0;const audit=[];
 const gateway=createGateway({runtime:"worker",reserve:async()=>{reservations++;return true;},audit:e=>audit.push(e),connections:[{providerId:"openrouter",connectionId:"test",models:["a","b"].map(modelId=>({modelId,executionLocation:"cloud",freeVerified:true})),adapter:{generate:async({modelId})=>{
  if(modelId==="a")throw new GatewayError("PROVIDER_UNAVAILABLE");
  return {text:"private response",usage:{inputTokens:4,outputTokens:2,cost:0}};
 }}}]});
 const result=await generateWithFallback(gateway,{...request,connectionId:"test",modelId:"a",dataClass:"PUBLIC",externalConsent:true},{subject:"operator",alternatives:["b"]});
 assert.equal(result.modelId,"b");assert.equal(reservations,2);assert.equal(audit.length,2);
 assert.equal(audit[1].usage.outputTokens,2);assert.ok(!JSON.stringify(audit).includes("private response"));assert.ok(!JSON.stringify(audit).includes("fixture"));
});
test("fallback is not attempted on rate limit or partial stream",async()=>{
 for(const [code,partial] of [["PROVIDER_RATE_LIMIT",false],["PROVIDER_UNAVAILABLE",true]]){
  let calls=0;
  const gateway=createGateway({runtime:"worker",reserve:async()=>true,connections:[{providerId:"openrouter",connectionId:"test",models:["a","b"].map(modelId=>({modelId,executionLocation:"cloud",freeVerified:true})),adapter:{generate:async({onDelta})=>{calls++;if(partial)onDelta("draft");throw new GatewayError(code);}}}]});
  await assert.rejects(generateWithFallback(gateway,{...request,connectionId:"test",modelId:"a",dataClass:"PUBLIC",externalConsent:true},{subject:"operator",alternatives:["b"],onDelta:()=>{}}),{code});
  assert.equal(calls,1);
 }
});
test("Decider typed contract rejects refusal, invalid probabilities and unknown cost; transport off by default",async()=>{
 const input={state:"synthetic",question:"Is it synthetic?"};
 assert.equal(buildDecisionRequest(input).model,DECIDER_ID);
 const response={model:DECIDER_ID,answers:{assessment:{type:"noul",noul:0.9}},usage:{input_tokens:4,output_tokens:1,cost:0}};
 assert.equal(normalizeDecisionResponse(response).probability,0.9);
 assert.throws(()=>normalizeDecisionResponse({...response,usage:{}}),{code:"PRICE_NOT_VERIFIED"});
 assert.throws(()=>normalizeDecisionResponse({...response,answers:{assessment:{type:"refusal"}}}),{code:"DECISION_REFUSED"});
 assert.throws(()=>normalizeDecisionResponse({...response,answers:{assessment:{type:"noul",noul:1.1}}}),{code:"BAD_PROVIDER_RESPONSE"});
 await assert.rejects(createDecisionsAdapter({request:()=>assert.fail("live dispatch")}).decide(input),{code:"DECISIONS_NOT_ACCEPTED"});
 assert.equal((await createDecisionsAdapter({verifiedZeroPriceContract:true,request:async()=>response}).decide(input)).probability,0.9);
});
