import test from "node:test";
import assert from "node:assert/strict";
import {createGateway,GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {routeModels,generateRouted} from "../../ai-gateway/core/router.mjs";
const input={connectionId:"a",modelId:"x",dataClass:"PUBLIC",externalConsent:true,messages:[{role:"user",content:"synthetic"}]};
const descriptor=(modelId,executionLocation,verifiedLocal,freeVerified,extra={})=>({modelId,executionLocation,verifiedLocal,freeVerified,capabilities:["completion"],contextWindow:8192,...extra});
function fixture(){
 const calls=[];let reserves=0;
 const connect=(providerId,connectionId,models)=>({providerId,connectionId,models,adapter:{generate:async({modelId})=>{
  calls.push(connectionId+":"+modelId);if(connectionId==="a")throw new GatewayError("PROVIDER_UNAVAILABLE");return {text:"fixture"};
 }}});
 const gateway=createGateway({runtime:"local",reserve:async()=>{reserves++;return true;},connections:[
  connect("ollama","a",[descriptor("x","local",true,true)]),
  connect("openwebui","b",[descriptor("y","local",true,true)]),
  connect("openrouter","c",[descriptor("z","cloud",false,true)]),
  connect("ollama","d",[descriptor("w","cloud",false,false)])
 ]});
 return {gateway,calls,reserves:()=>reserves};
}
test("router respects locality, consent, cost and context requirements",()=>{
 const {gateway}=fixture();
 assert.deepEqual(routeModels(gateway,input,{policy:"LOCAL_ONLY"}).map(m=>m.connectionId),["a","b"]);
 assert.deepEqual(routeModels(gateway,input,{policy:"CLOUD_ONLY"}).map(m=>m.connectionId),["c","d"]);
 assert.deepEqual(routeModels(gateway,input,{policy:"FREE_ONLY"}).map(m=>m.connectionId),["a","b","c"]);
 assert.deepEqual(routeModels(gateway,{...input,externalConsent:false},{policy:"LOCAL_FIRST"}).map(m=>m.connectionId),["a","b"]);
 assert.throws(()=>routeModels(gateway,input,{policy:"FREE_ONLY",minContext:16000}),{code:"NO_ELIGIBLE_MODEL"});
 assert.throws(()=>routeModels(gateway,{...input,dataClass:"RESTRICTED"}),{code:"DATA_POLICY_DENIED"});
});
test("explicit rank and capability selection; manual assignment remains exact",()=>{
 const {gateway}=fixture();const ranked=[{connectionId:"b",modelId:"y"},{connectionId:"a",modelId:"x"}];
 assert.equal(routeModels(gateway,input,{policy:"LOCAL_FIRST",ranked,requiredCapabilities:["completion"]})[0].connectionId,"b");
 assert.equal(routeModels(gateway,input,{policy:"MANUAL",ranked})[0].connectionId,"a");
 assert.throws(()=>routeModels(gateway,input,{policy:"LOCAL_FIRST",requiredCapabilities:["vision"]}),{code:"NO_ELIGIBLE_MODEL"});
});
test("cross-provider local fallback reserves each call; cloud is never fallback after local primary",async()=>{
 const s=fixture();
 const r=await generateRouted(s.gateway,input,{policy:"LOCAL_FIRST",subject:"operator",fallback:true});
 assert.equal(r.connectionId,"b");assert.equal(s.reserves(),2);assert.deepEqual(s.calls,["a:x","b:y"]);
 const t=fixture();
 await assert.rejects(generateRouted(t.gateway,input,{policy:"LOCAL_FIRST",subject:"operator",fallback:true,ranked:[{connectionId:"a",modelId:"x"},{connectionId:"c",modelId:"z"}]}),{code:"PROVIDER_UNAVAILABLE"});
 assert.deepEqual(t.calls,["a:x"]);
});
