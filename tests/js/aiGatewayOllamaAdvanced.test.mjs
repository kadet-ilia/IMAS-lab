import test from "node:test";
import assert from "node:assert/strict";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {generateStructured,checkedSchema,parseStructured} from "../../ai-gateway/core/structured.mjs";
import {createLocalQueue} from "../../ai-gateway/core/localQueue.mjs";
import {ollamaConfigs} from "../../ai-gateway/config/providerConfig.mjs";
const id="gemma:4b",cloud="qwen:cloud";
const localEnv={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:id};
const cloudEnv={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"true",OLLAMA_API_KEY:"fixture-key",AI_GATEWAY_OLLAMA_CLOUD_MODELS:cloud};
const schema={type:"object",properties:{summary:{type:"string"},count:{type:"integer"}},required:["summary","count"],additionalProperties:false};
const request=(mode,modelId)=>({connectionId:"ollama-"+mode,modelId,dataClass:"PUBLIC",externalConsent:true,maxOutputTokens:64,messages:[{role:"user",content:"synthetic fixture"}]});
const response=(model,content)=>({model,message:{role:"assistant",content},done:true,done_reason:"stop",prompt_eval_count:5,eval_count:3});
test("local attestation cannot coexist with an enabled cloud proxy on the same origin",()=>{
 assert.throws(()=>ollamaConfigs({...localEnv,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true"},"local"),{code:"LOCAL_ATTESTATION_CONFLICT"});
});
test("schema subset rejects references, unsupported constraints and extra output fields",()=>{
 assert.throws(()=>checkedSchema({...schema,$ref:"https://other.invalid"}),{code:"BAD_RESPONSE_SCHEMA"});
 assert.throws(()=>checkedSchema({...schema,required:["summary"]}),{code:"BAD_RESPONSE_SCHEMA"});
 assert.throws(()=>parseStructured('{"summary":"ok","count":1,"extra":true}',checkedSchema(schema)),{code:"STRUCTURED_RESPONSE_INVALID"});
 assert.throws(()=>parseStructured('{"summary":"ok","count":1.5}',checkedSchema(schema)),{code:"STRUCTURED_RESPONSE_INVALID"});
 assert.deepEqual(parseStructured('{"summary":"ok","count":1}',checkedSchema(schema)),{summary:"ok",count:1});
});
test("local sends schema format; cloud uses text only; correction reserves a new call",async()=>{
 for(const [mode,model,env] of [["local",id,localEnv],["cloud",cloud,cloudEnv]]){
  let reserves=0;const bodies=[];
  const {gateway}=await createConfiguredGateway({runtime:"local",env,subject:"operator",reserve:async()=>{reserves++;return true;},fetchImpl:async(url,init)=>{
   if(url.endsWith("/tags"))return Response.json({models:[{name:model,digest:"a".repeat(64)}]});
   bodies.push(JSON.parse(init.body));
   return Response.json(response(model,bodies.length===1?"invalid":'{"summary":"ok","count":2}'));
  }});
  const result=await generateStructured(gateway,request(mode,model),{subject:"operator",schema,correctOnce:true});
  assert.deepEqual(result.structured,{summary:"ok",count:2});assert.equal(result.validationStatus,"unverified");
  assert.equal(reserves,3);assert.equal(bodies.length,2);
  assert.equal(bodies[0].format!==undefined,mode==="local");
  assert.match(bodies[1].messages.at(-1).content,/Previous output failed structural validation/);
  assert.ok(!JSON.stringify(bodies[1]).includes('"invalid"'));
 }
});
test("native generate and metadata use fixed paths with quota; unregistered model denied",async()=>{
 const paths=[];let reserves=0;
 const {gateway,inspectOllama}=await createConfiguredGateway({runtime:"local",env:localEnv,subject:"operator",reserve:async()=>{reserves++;return true;},fetchImpl:async(url,init)=>{
  paths.push(new URL(url).pathname);
  if(url.endsWith("/tags"))return Response.json({models:[{name:id,digest:"a".repeat(64)}]});
  if(url.endsWith("/show"))return Response.json({details:{family:"gemma",parameter_size:"4B",quantization_level:"Q4"},capabilities:["completion"],modelfile:"DO NOT EXPOSE"});
  if(url.endsWith("/ps"))return Response.json({models:[{name:id,size:42,size_vram:12,context_length:4096},{name:"private"}]});
  assert.equal(JSON.parse(init.body).prompt,"synthetic fixture");
  return Response.json({model:id,response:"ok",done:true,done_reason:"stop"});
 }});
 const result=await gateway.generate(request("local",id),{subject:"operator",nativeGenerate:true});assert.equal(result.text,"ok");
 const info=await inspectOllama({connectionId:"ollama-local",operation:"show",modelId:id});assert.equal(info.family,"gemma");assert.equal(info.modelfile,undefined);
 const running=await inspectOllama({connectionId:"ollama-local",operation:"ps"});assert.deepEqual(running,[{modelId:id,bytes:42,vramBytes:12,contextLength:4096}]);
 await assert.rejects(inspectOllama({connectionId:"ollama-local",operation:"show",modelId:"unknown"}),{code:"MODEL_NOT_REGISTERED"});
 assert.deepEqual(paths,["/api/tags","/api/generate","/api/show","/api/ps"]);assert.equal(reserves,4);
});
test("shared FIFO serializes work, bounds backlog and cancels waiting jobs",async()=>{
 const q=createLocalQueue({capacity:2});let release;
 const first=q.run(()=>new Promise(r=>{release=r;}));
 await Promise.resolve();
 const ac=new AbortController();const cancelled=q.run(()=>assert.fail("cancelled ran"),ac.signal);
 const order=[];const second=q.run(async()=>{order.push("second");});
 await assert.rejects(q.run(()=>assert.fail("overflow ran")),{code:"PROVIDER_BUSY"});
 ac.abort();await assert.rejects(cancelled,{code:"CANCELLED"});release();await first;await second;
 assert.deepEqual(order,["second"]);
 assert.equal(await q.run(async()=>42),42);
});
