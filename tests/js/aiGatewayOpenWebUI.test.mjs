import test from "node:test";
import assert from "node:assert/strict";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {openWebUIOrigin} from "../../ai-gateway/security/openWebUIOrigin.mjs";
import {openWebUIConfig} from "../../ai-gateway/config/providerConfig.mjs";
const origin="http://192.168.10.20:8080",key="fixture-not-real",id="local-model";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:origin,AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_MODELS:id,OPENWEBUI_API_KEY:key};
const input={connectionId:"openwebui-local",modelId:id,dataClass:"PUBLIC",externalConsent:true,maxOutputTokens:64,messages:[{role:"user",content:"synthetic"}]};
const response={model:id,choices:[{finish_reason:"stop",message:{role:"assistant",content:"4"}}],usage:{prompt_tokens:5,completion_tokens:1}};
const event=x=>"data: "+JSON.stringify(x)+"\n\n";
async function fixture({config=env,reply=()=>Response.json(response)}={}){
 const calls=[];let reserves=0;
 const session=await createConfiguredGateway({runtime:"local",env:config,subject:"operator",reserve:async()=>{reserves++;return true;},fetchImpl:async(url,init)=>{
  calls.push({url,init});
  return url.endsWith("/models")?Response.json({data:[{id},{id:"remote"},{id:"duplicate"},{id:"duplicate"}]}):reply(url,init);
 }});
 return {...session,calls,reserves:()=>reserves};
}
test("Open WebUI accepts only explicit private literal origins; plaintext is opt-in",()=>{
 for(const bad of ["http://192.168.10.20:8080","https://example.com","https://8.8.8.8","http://169.254.169.254","http://127.1:8080","https://192.168.1.1/path","https://user:pass@192.168.1.1","https://192.168.1.1?x=1"])
  assert.throws(()=>openWebUIOrigin(bad),{code:"NETWORK_POLICY_DENIED"});
 assert.equal(openWebUIOrigin(origin,{allowHttp:true}),origin);
 assert.throws(()=>openWebUIConfig(env,"worker"),{code:"LOCAL_RUNTIME_REQUIRED"});
});
test("Open WebUI authenticates exact routes and disables requested tools and search",async()=>{
 const s=await fixture();assert.equal(s.catalog.length,2);assert.equal(s.catalog.filter(m=>m.eligible).length,1);assert.equal(s.catalog.find(m=>m.modelId==="remote").executionLocation,"unknown");assert.equal(s.catalog[0].verifiedLocal,false);
 const r=await s.gateway.generate(input,{subject:"operator"});assert.equal(r.text,"4");assert.equal(r.usage.outputTokens,1);
 assert.equal(s.reserves(),2);assert.equal(s.calls[0].url,origin+"/api/models");assert.equal(s.calls[1].url,origin+"/api/chat/completions");
 assert.equal(s.calls[1].init.headers.Authorization,"Bearer "+key);assert.equal(s.calls[1].init.redirect,"error");
 const b=JSON.parse(s.calls[1].init.body);assert.deepEqual(b.tools,[]);assert.deepEqual(b.tool_ids,[]);assert.equal(b.features.web_search,false);
 assert.equal(b.max_tokens,64);assert.equal(b.chat_id,undefined);
 await assert.rejects(s.gateway.generate({...input,dataClass:"LOCAL_ONLY"},{subject:"operator"}),{code:"DATA_POLICY_DENIED"});
 await assert.rejects(s.gateway.generate({...input,modelId:"remote"},{subject:"operator"}),{code:"MODEL_NOT_REGISTERED"});
});
test("Open WebUI without attestation is ineligible; TLS and explicit attestation permit local policy",async()=>{
 const a=await fixture({config:{...env,AI_GATEWAY_OPENWEBUI_ATTESTED:"false"}});
 assert.equal(a.gateway.listModels().length,0);
 const b=await fixture({config:{...env,AI_GATEWAY_OPENWEBUI_ORIGIN:"https://192.168.10.20:8443",AI_GATEWAY_OPENWEBUI_API_VERSION:"api/v1"}});
 assert.equal(b.catalog[0].verifiedLocal,true);
 assert.equal((await b.gateway.generate({...input,dataClass:"LOCAL_ONLY",externalConsent:false},{subject:"operator"})).text,"4");
 assert.match(b.calls[0].url,/\/api\/v1\/models$/);
});
test("Open WebUI validates SSE and rejects truncated, tool or wrong-model answers",async()=>{
 const raw=event({model:id,choices:[{delta:{role:"assistant",content:"4"},finish_reason:null}]})+event({model:id,choices:[{delta:{},finish_reason:"stop"}]})+"data: [DONE]\n\n";
 const s=await fixture({reply:()=>new Response(raw,{headers:{"Content-Type":"text/event-stream"}})});
 let draft="";assert.equal((await s.gateway.generate(input,{subject:"operator",onDelta:x=>draft+=x})).text,"4");assert.equal(draft,"4");
 for(const [reply,code] of [[{...response,model:"wrong"},"BAD_PROVIDER_RESPONSE"],[{...response,choices:[{finish_reason:"length",message:{role:"assistant",content:"4"}}]},"OUTPUT_TRUNCATED"],[{...response,choices:[{finish_reason:"stop",message:{role:"assistant",content:"4",tool_calls:[{}]}}]},"BAD_PROVIDER_RESPONSE"]]){
  const t=await fixture({reply:()=>Response.json(reply)});await assert.rejects(t.gateway.generate(input,{subject:"operator"}),{code});
 }
});

test("discovery works before allowlisting but no discovered model can generate",async()=>{
 const s=await fixture({config:{...env,AI_GATEWAY_OPENWEBUI_MODELS:""}});
 assert.deepEqual(s.catalog.map(m=>m.modelId),[id,"remote"]);
 assert.ok(s.catalog.every(m=>!m.eligible&&m.executionLocation==="unknown"));
 assert.deepEqual(s.gateway.listModels(),[]);
 await assert.rejects(s.gateway.generate(input,{subject:"operator"}),{code:"MODEL_NOT_REGISTERED"});
 assert.equal(s.calls.length,1);
});
