import test from "node:test";
import assert from "node:assert/strict";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
const modelId="qwen3:1.7b";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:modelId};
const input={connectionId:"ollama-local",modelId,dataClass:"LOCAL_ONLY",maxOutputTokens:256,messages:[{role:"user",content:"Synthetic test"}]};
const fixture={model:modelId,done:true,done_reason:"stop",message:{role:"assistant",content:"4"},eval_count:1,prompt_eval_count:8};
async function setup({capabilities=["completion","thinking"],reply=fixture}={}){
 const bodies=[];
 const {gateway}=await createConfiguredGateway({runtime:"local",env,subject:"operator",reserve:async()=>true,fetchImpl:async(url,init)=>{
  if(url.endsWith("/tags"))return Response.json({models:[{name:modelId,digest:"a".repeat(64),capabilities,details:{context_length:40960}}]});
  bodies.push(JSON.parse(init.body));return Response.json(reply);
 }});
 return {gateway,bodies};
}
test("Qwen3 capability supports explicit think false without returning reasoning",async()=>{
 const {gateway,bodies}=await setup({reply:{...fixture,message:{...fixture.message,thinking:"not final answer"}}});
 const r=await gateway.generate(input,{subject:"operator",thinking:false});
 assert.equal(bodies[0].think,false);assert.equal(r.text,"4");assert.ok(!JSON.stringify(r).includes("not final answer"));
});
test("unsupported thinking opt-out is omitted; default policy unchanged",async()=>{
 const a=await setup({capabilities:["completion"]});await a.gateway.generate(input,{subject:"operator",thinking:false});assert.equal(a.bodies[0].think,undefined);
 const b=await setup();await b.gateway.generate(input,{subject:"operator"});assert.equal(b.bodies[0].think,undefined);
});
test("Ollama failure distinguishes truncation, thinking-only, empty and incomplete response",async()=>{
 for(const [reply,code] of [
  [{...fixture,done_reason:"length",message:{role:"assistant",content:"",thinking:"reasoning"}},"OUTPUT_TRUNCATED"],
  [{...fixture,message:{role:"assistant",content:"",thinking:"reasoning"}},"THINKING_ONLY"],
  [{...fixture,message:{role:"assistant",content:""}},"EMPTY_PROVIDER_RESPONSE"],
  [{...fixture,done:false},"INCOMPLETE_STREAM"]
 ]){
  const {gateway}=await setup({reply});await assert.rejects(gateway.generate(input,{subject:"operator",thinking:false}),{code});
 }
});
