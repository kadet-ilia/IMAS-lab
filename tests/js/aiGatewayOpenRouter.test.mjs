import test from "node:test";
import assert from "node:assert/strict";
import {OPENROUTER_MODELS,zeroPricing,catalogModels} from "../../ai-gateway/providers/openrouter/models.mjs";
import {createOpenRouterAdapter} from "../../ai-gateway/providers/openrouter/adapter.mjs";
import {openRouterConfig} from "../../ai-gateway/config/providerConfig.mjs";
import {openRouterTransport} from "../../ai-gateway/security/networkPolicy.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
const id=OPENROUTER_MODELS[0].modelId,decider=OPENROUTER_MODELS[2].modelId;
const key="fixture-not-a-real-key",env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OPENROUTER_ENABLED:"true",OPENROUTER_API_KEY:key};
const messages=[{role:"user",content:"synthetic public test"}];
const row=(modelId=id,pricing={prompt:"0",completion:"0",request:"0"})=>({id:modelId,pricing,architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32768,supported_parameters:["max_tokens"]});
const response=(model=id)=>({model,choices:[{finish_reason:"stop",message:{role:"assistant",content:"fixture response"}}],usage:{cost:0}});
const json=(value,status=200)=>Response.json(value,{status});
const request={modelId:id,messages,maxOutputTokens:128};
test("allowlist has seven exact IDs, six chat models and one decisions model",()=>{
 assert.equal(OPENROUTER_MODELS.length,7);
 assert.equal(new Set(OPENROUTER_MODELS.map(m=>m.modelId)).size,7);
 assert.equal(OPENROUTER_MODELS.filter(m=>m.api==="chat").length,6);
 assert.equal(OPENROUTER_MODELS.find(m=>m.modelId===decider).api,"decisions");
});
test("catalog rejects ambiguous, missing, paid or unknown prices, and excludes Decider from chat",()=>{
 for(const bad of [{prompt:"0"}, {prompt:"0",completion:"0.1"}, {prompt:"0",completion:"0",request:null}, {prompt:false,completion:0}, {prompt:"",completion:0}, {prompt:0,completion:0,request:"0.00001"}])
  assert.equal(zeroPricing(bad),false);
 assert.equal(zeroPricing({prompt:0,completion:"0.0000",request:"0"}),true);
 const catalog=catalogModels({data:[row(),row(decider),row("unlisted/model:free")]});
 assert.equal(catalog.filter(m=>m.eligible).length,1);
 assert.equal(catalog.find(m=>m.modelId===decider).eligible,false);
 assert.equal(catalogModels({data:[row(),row()]}).find(m=>m.modelId===id).availability,"ambiguous");
 assert.equal(catalogModels({data:[row(id,{prompt:"0",completion:"1"})]})[0].eligible,false);
 assert.throws(()=>catalogModels({data:{}}));
});
test("disabled config ignores key; strict flags and secrets fail closed",()=>{
 assert.equal(openRouterConfig({}),null);
 assert.equal(openRouterConfig({AI_GATEWAY_ENABLED:"true"}),null);
 assert.throws(()=>openRouterConfig({...env,AI_GATEWAY_ENABLED:"yes"}),{code:"BAD_PROVIDER_CONFIG"});
 assert.throws(()=>openRouterConfig({...env,OPENROUTER_API_KEY:"bad\nheader"}),{code:"BAD_PROVIDER_SECRET"});
 assert.equal(openRouterConfig(env).freeOnly,true);
});
test("adapter sends only fixed HTTPS routes and free-only limits; never calls Decider",async()=>{
 const calls=[];const a=createOpenRouterAdapter({apiKey:key,fetchImpl:async(url,init)=>{calls.push({url,init});return url.endsWith("/models")?json({data:OPENROUTER_MODELS.map(m=>row(m.modelId))}):json(response());}});
 await assert.rejects(a.generate(request),{code:"PRICE_VERIFICATION_EXPIRED"});
 const catalog=await a.listModels();assert.equal(catalog.filter(m=>m.eligible).length,6);
 assert.deepEqual(await a.generate(request),{text:"fixture response"});
 assert.equal(calls.length,2);
 assert.equal(calls[0].url,"https://openrouter.ai/api/v1/models");
 assert.equal(calls[1].url,"https://openrouter.ai/api/v1/chat/completions");
 assert.equal(calls[1].init.redirect,"error");
 const body=JSON.parse(calls[1].init.body);
 assert.equal(body.model,id);assert.equal(body.stream,false);
 assert.equal(body.provider.allow_fallbacks,false);
 assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0,image:0});
 assert.equal(body.models,undefined);assert.equal(body.tools,undefined);
 await assert.rejects(a.generate({...request,modelId:decider}),{code:"MODEL_NOT_REGISTERED"});
 await assert.rejects(a.generate({...request,modelId:id.replace(":free","")}),{code:"MODEL_NOT_REGISTERED"});
 assert.equal(calls.length,2);
});
test("stale catalog, failed refresh and changed pricing prevent generation",async()=>{
 let now=10000,mode="free",posts=0;
 const a=createOpenRouterAdapter({apiKey:key,clock:()=>now,fetchImpl:async(url)=>{
  if(url.endsWith("/models"))return mode==="fail"?json({},503):json({data:[row(id,{prompt:0,completion:mode==="paid"?1:0})]});
  posts++;return json(response());
 }});
 await a.listModels();now+=60001;
 await assert.rejects(a.generate(request),{code:"PRICE_VERIFICATION_EXPIRED"});
 mode="paid";await a.listModels();
 await assert.rejects(a.generate(request),{code:"PRICE_NOT_VERIFIED"});
 mode="fail";await assert.rejects(a.listModels(),{code:"PROVIDER_UNAVAILABLE"});
 await assert.rejects(a.generate(request),{code:"PRICE_VERIFICATION_EXPIRED"});
 assert.equal(posts,0);
});
test("network policy denies arbitrary operations, redirects and oversized response",async()=>{
 let calls=0;
 const net=openRouterTransport({apiKey:key,fetchImpl:async()=>{calls++;return new Response(null,{status:302,headers:{Location:"https://other.invalid"}});}});
 await assert.rejects(net("https://other.invalid"),{code:"NETWORK_POLICY_DENIED"});
 assert.equal(calls,0);
 await assert.rejects(net("models"),{code:"NETWORK_POLICY_DENIED"});
 const big=openRouterTransport({apiKey:key,fetchImpl:async()=>new Response("x",{headers:{"Content-Length":"99999999"}})});
 await assert.rejects(big("models"),{code:"UPSTREAM_TOO_LARGE"});
 const chunked=openRouterTransport({apiKey:key,fetchImpl:async()=>new Response("x".repeat(256*1024+1))});
 await assert.rejects(chunked("chat",{body:{}}),{code:"UPSTREAM_TOO_LARGE"});
});
test("nonzero reported cost, incorrect model, truncated content and tool response are rejected",async()=>{
 let result=response();
 const a=createOpenRouterAdapter({apiKey:key,fetchImpl:async(url)=>url.endsWith("/models")?json({data:[row()]}):json(result)});
 await a.listModels();
 result={...response(),usage:{cost:0.01}};await assert.rejects(a.generate(request),{code:"UNEXPECTED_PROVIDER_COST"});
 result=response("other/model");await assert.rejects(a.generate(request),{code:"BAD_PROVIDER_RESPONSE"});
 result=response();result.choices[0].finish_reason="length";await assert.rejects(a.generate(request),{code:"BAD_PROVIDER_RESPONSE"});
 result=response();result.choices[0].message.tool_calls=[{}];await assert.rejects(a.generate(request),{code:"BAD_PROVIDER_RESPONSE"});
});
test("quota failure and disabled provider prevent network; explicit external consent before generation",async()=>{
 let calls=0,reservations=0;
 const fetchImpl=async(url)=>{calls++;return url.endsWith("/models")?json({data:[row()]}):json(response());};
 const disabled=await createConfiguredGateway({runtime:"worker",env:{},fetchImpl});
 assert.equal(disabled.catalog.length,0);
 await assert.rejects(createConfiguredGateway({runtime:"worker",env,subject:"operator",fetchImpl}),{code:"QUOTA_UNAVAILABLE"});
 await assert.rejects(createConfiguredGateway({runtime:"worker",env,subject:"operator",reserve:async()=>false,fetchImpl}),{code:"QUOTA_DENIED"});
 assert.equal(calls,0);
 const {gateway}=await createConfiguredGateway({runtime:"worker",env,subject:"operator",reserve:async()=>{reservations++;return true;},fetchImpl});
 const input={connectionId:"openrouter-default",...request,dataClass:"PUBLIC"};
 await assert.rejects(gateway.generate(input,{subject:"operator"}),{code:"EXTERNAL_CONSENT_REQUIRED"});
 await assert.rejects(gateway.generate({...input,dataClass:"LOCAL_ONLY"},{subject:"operator"}),{code:"DATA_POLICY_DENIED"});
 assert.equal(calls,1);assert.equal(reservations,1);
 const result=await gateway.generate({...input,externalConsent:true,freeOnly:false},{subject:"operator"});
 assert.equal(result.validationStatus,"unverified");assert.equal(calls,2);assert.equal(reservations,2);
});
test("core enforces OpenRouter free-only even when caller requests otherwise",async()=>{
 const gateway=createGateway({runtime:"worker",reserve:async()=>true,connections:[{providerId:"openrouter",connectionId:"test",models:[{modelId:id,executionLocation:"cloud",freeVerified:false}],adapter:{generate:async()=>assert.fail("paid dispatch")}}]});
 await assert.rejects(gateway.generate({connectionId:"test",...request,dataClass:"PUBLIC",externalConsent:true,freeOnly:false},{subject:"operator"}),{code:"PRICE_NOT_VERIFIED"});
});
