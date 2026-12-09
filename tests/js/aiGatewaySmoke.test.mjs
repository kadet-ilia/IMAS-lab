import test from "node:test";
import assert from "node:assert/strict";
import {smokeVerdict,validateSmokeModel,SMOKE_PROMPT} from "../../ai-gateway/core/smoke.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
test("smoke distinguishes format failure from arithmetic failure and invalid CLI arguments",()=>{
 assert.deepEqual(smokeVerdict("4\n"),{transportCompleted:true,formatCorrect:true,arithmeticCorrect:true});
 assert.equal(smokeVerdict("5").arithmeticCorrect,false);
 assert.equal(smokeVerdict("The answer is 4").arithmeticCorrect,null);
 assert.throws(()=>validateSmokeModel('MODEL_ID'),{code:"MODEL_ID_PLACEHOLDER"});
 assert.throws(()=>validateSmokeModel('$env:X = "true"'),{code:"INVALID_MODEL_ID"});
 validateSmokeModel("qwen3-8b:latest");
});
test("Ollama smoke uses direct-request prompt, think false and temperature zero",async()=>{
 const modelId="qwen3:1.7b";let body,calls=0;
 const {gateway}=await createConfiguredGateway({runtime:"local",subject:"operator",env:{AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:modelId},reserve:async()=>true,fetchImpl:async(url,init)=>{
  if(url.endsWith("/tags"))return Response.json({models:[{name:modelId,digest:"a".repeat(64),capabilities:["completion","thinking"]}]});
  calls++;body=JSON.parse(init.body);return Response.json({model:modelId,done:true,done_reason:"stop",message:{role:"assistant",content:"4"}});
 }});
 const input={connectionId:"ollama-local",modelId,dataClass:"LOCAL_ONLY",maxOutputTokens:1024,messages:[{role:"user",content:SMOKE_PROMPT}]};
 await gateway.generate(input,{subject:"operator",thinking:false,temperature:0});
 assert.equal(body.think,false);assert.equal(body.options.temperature,0);assert.equal(body.messages[0].content,"What is 2 + 2? Return only one digit.");
 await assert.rejects(gateway.generate(input,{subject:"operator",temperature:NaN}),{code:"BAD_TEMPERATURE"});assert.equal(calls,1);
});
