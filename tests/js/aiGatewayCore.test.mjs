import test from "node:test";
import assert from "node:assert/strict";
import {createGateway,LIMITS} from "../../ai-gateway/core/gateway.mjs";

const request={connectionId:"test",modelId:"fixture",dataClass:"PUBLIC",externalConsent:true,freeOnly:true,messages:[{role:"user",content:"synthetic fixture"}]};
function setup({runtime="worker",executionLocation="cloud",verifiedLocal=false,freeVerified=true,reserve=async()=>true,generate}={}){
 let calls=0;
 const gateway=createGateway({runtime,reserve,connections:[{providerId:"ollama",connectionId:"test",models:[{modelId:"fixture",executionLocation,verifiedLocal,freeVerified}],adapter:{generate:async input=>{calls++;return generate?generate(input):{text:"fixture response"};}}}]});
 return {gateway,calls:()=>calls};
}
const subject={subject:"operator"};
test("empty registry exposes exactly three providers and cannot generate",async()=>{
 const g=createGateway({runtime:"worker"});
 assert.deepEqual(g.listProviders().map(x=>x.providerId),["openrouter","ollama","openwebui"]);
 assert.ok(g.listProviders().every(x=>!x.configured));
 assert.deepEqual(g.listModels(),[]);
 await assert.rejects(g.generate(request,subject),{code:"MODEL_NOT_REGISTERED"});
});
test("registered provider response is explicitly unverified",async()=>{
 const {gateway,calls}=setup();
 assert.equal(gateway.listModels()[0].modelId,"fixture");
 assert.deepEqual(await gateway.generate(request,subject),{providerId:"ollama",connectionId:"test",modelId:"fixture",text:"fixture response",validationStatus:"unverified"});
 assert.equal(calls(),1);
});
test("data class, location, consent and pricing are fail closed",async()=>{
 for(const [opts,patch,code] of [
  [{},{dataClass:"LOCAL_ONLY"},"DATA_POLICY_DENIED"],
  [{runtime:"worker",executionLocation:"local",verifiedLocal:true},{dataClass:"LOCAL_ONLY"},"DATA_POLICY_DENIED"],
  [{runtime:"local",executionLocation:"local"},{dataClass:"LOCAL_ONLY"},"DATA_POLICY_DENIED"],
  [{executionLocation:"unknown"},{},"DATA_POLICY_DENIED"],
  [{},{dataClass:"RESTRICTED"},"DATA_POLICY_DENIED"],
  [{},{externalConsent:false},"EXTERNAL_CONSENT_REQUIRED"],
  [{freeVerified:false},{},"PRICE_NOT_VERIFIED"],
  [{},{dataClass:"invalid"},"BAD_REQUEST"]]){
   const {gateway,calls}=setup(opts);
   await assert.rejects(gateway.generate({...request,...patch},subject),{code});assert.equal(calls(),0);
 }
 const {gateway}=setup({runtime:"local",executionLocation:"local",verifiedLocal:true});
 assert.equal((await gateway.generate({...request,dataClass:"LOCAL_ONLY",externalConsent:false},subject)).text,"fixture response");
});
test("invalid inputs and unknown fields do not reach adapter",async()=>{
 const {gateway,calls}=setup();
 for(const [patch,code] of [
  [{url:"https://example.test"},"BAD_REQUEST"],
  [{messages:[{role:"tool",content:"x"}]},"BAD_MESSAGES"],
  [{messages:[{role:"user",content:"x".repeat(LIMITS.requestBytes)}]},"REQUEST_TOO_LARGE"],
  [{maxOutputTokens:LIMITS.outputTokens+1},"BAD_OUTPUT_LIMIT"]]){
   await assert.rejects(gateway.generate({...request,...patch},subject),{code});
 }
 assert.equal(calls(),0);
});
test("budget reservation is mandatory and precedes adapter invocation",async()=>{
 for(const [reserve,code] of [[null,"QUOTA_UNAVAILABLE"],[async()=>false,"QUOTA_DENIED"]]){
  const {gateway,calls}=setup({reserve});
  await assert.rejects(gateway.generate(request,subject),{code});assert.equal(calls(),0);
 }
});
test("provider failures are sanitized and malformed output rejected",async()=>{
 const failed=setup({generate:()=>{throw new Error("secret upstream error");}});
 await assert.rejects(failed.gateway.generate(request,subject),{code:"PROVIDER_FAILED",message:"PROVIDER_FAILED"});
 const malformed=setup({generate:()=>({text:""})});
 await assert.rejects(malformed.gateway.generate(request,subject),{code:"BAD_PROVIDER_RESPONSE"});
});
test("pre-aborted requests do not reserve quota or call provider",async()=>{
 const controller=new AbortController();controller.abort();
 const {gateway,calls}=setup({reserve:()=>{assert.fail("reserved after abort");}});
 await assert.rejects(gateway.generate(request,{...subject,signal:controller.signal}),{code:"CANCELLED"});
 assert.equal(calls(),0);
});
test("in-flight cancellation propagates to adapter",async()=>{
 const controller=new AbortController();
 let received;
 const {gateway}=setup({generate:({signal})=>new Promise(resolve=>{received=signal;signal.addEventListener("abort",()=>resolve({text:"late"}),{once:true});})});
 const promise=gateway.generate(request,{...subject,signal:controller.signal});
 await new Promise(resolve=>setImmediate(resolve));
 controller.abort();
 await assert.rejects(promise,{code:"CANCELLED"});assert.equal(received.aborted,true);
});
