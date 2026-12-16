import {createServer} from "node:http";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {executeStudy} from "../../gui/src/research2027.js";
import {verifyArchiveRecord} from "../../gui/src/ai/reportArchive.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {connectionPatch,connectProvider} from "../../gui/server/aiConnection.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {discoverLocalCatalog} from "../../gui/server/aiLocalCatalog.mjs";
import {OPENROUTER_MODELS} from "../../ai-gateway/providers/openrouter/models.mjs";

const key="fixture-session-key";
const origin="http://127.0.0.1:3040";
const baseline={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true"};
test("operator connection rejects arbitrary origins and never reuses a saved WebUI token on another port",()=>{
 const env={...baseline,AI_GATEWAY_OPENWEBUI_ORIGIN:origin,OPENWEBUI_API_KEY:key};
 const input={connectionId:"openwebui-local",port:3041};
 assert.throws(()=>connectionPatch(env,input),{code:"BAD_PROVIDER_SECRET"});
 for(const patch of [{port:0},{port:65536},{port:"3000"},{origin:"https://example.org"},{apiKey:"bad key"}]){
  assert.throws(()=>connectionPatch(env,{...input,apiKey:key,...patch}));
 }
});
for(const id of ["ollama-local","openwebui-local","ollama-cloud","openrouter-default"]){
 test("isolated catalog and session authorization for "+id,async()=>{
  const env={...baseline};
  const router=id==="openrouter-default",web=id==="openwebui-local",local=id==="ollama-local";
  const model=router?OPENROUTER_MODELS[0].modelId:"fixture:local";
  const body={connectionId:id,...(local?{}:{apiKey:key}),...(web||local?{port:3040,attest:true}:{})};
  const requests=[];
  const fetchImpl=async(url,init)=>{
   requests.push(String(url));
   if(!local)assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+key);
   return Response.json(web?{data:[{id:model}]}:router?{data:[{id:model,pricing:{prompt:"0",completion:"0",request:"0",image:"0",web_search:"0",internal_reasoning:"0",input_cache_read:"0",input_cache_write:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]}}]}:{models:[{name:model,digest:"a".repeat(64)}]});
  };
  const connect=params=>connectProvider({env,baseline,body:params,signal:new AbortController().signal,fetchImpl,
   discover:options=>discoverLocalCatalog({...options,fetchImpl}),
   openGateway:async options=>({...await createConfiguredGateway({...options,runtime:"local",fetchImpl,reserve:async()=>true}),close(){}})});
  const first=await connect(body);
  assert.equal(requests.length,1);
  assert.equal(requests[0],local?"http://127.0.0.1:3040/api/tags":web?origin+"/api/models":router?"https://openrouter.ai/api/v1/models":"https://ollama.com/api/tags");
  assert.ok(!JSON.stringify(first).includes(key));
  const result=router?first:await connect({...body,permitModel:model});
  assert.equal(result.models.find(m=>m.modelId===model)?.eligible,true);
  if(!router)await assert.rejects(connect({...body,permitModel:"absent"}),{code:"DATA_POLICY_DENIED"});
 });
}
test("a configured model list cannot be expanded from the settings dialog",async()=>{
 const env={...baseline,AI_GATEWAY_OLLAMA_LOCAL_MODELS:"approved"};
 await assert.rejects(connectProvider({env,body:{connectionId:"ollama-local",port:11434,permitModel:"another"}}),{code:"BAD_REQUEST"});
});

test("cloud analysis needs no source allowlist; explicit launch and session reset",async t=>{
 const token="test-operator-authorization-123456789";
 const source={experiment:"E4",runId:"operator-fixture",result:JSON.parse(JSON.stringify(executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7})))};
 const env={...baseline,AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token};
 let opened=0;
 const server=createLocalServer({env,openAnalysisGateway:async({env:e})=>{
  opened++;
  const router=e.AI_GATEWAY_OPENROUTER_ENABLED==="true";
  const providerId=router?"openrouter":"ollama",connectionId=router?"openrouter-default":"ollama-cloud";
  assert.equal(router?e.OPENROUTER_API_KEY:e.OLLAMA_API_KEY,key);
  const model={providerId,connectionId,executionLocation:"cloud",modelId:"fixture",eligible:true,freeVerified:router};
  const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{providerId,connectionId,models:[model],adapter:{
   generate:async({messages})=>{
    const c=JSON.parse(messages[1].content);
    return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:c.facts[0].id,interpretation:c.facts[0].allowedInterpretation}]})};
   }
  }}]});
  return {gateway,catalog:[model],close(){}};
 }});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(()=>server.close());
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,body,credentials=token)=>fetch(base+"/api/ai/local/"+path,{method:"POST",
  headers:{Authorization:"Bearer "+credentials,Origin:base,"Content-Type":"application/json"},body:JSON.stringify(body)});
 assert.equal((await call("connection",{reset:true},"wrong")).status,401);
 const packet=await (await call("prepare",{source})).json();
 assert.equal(packet.publicApproved,undefined);
 for(const connectionId of ["openrouter-default","ollama-cloud"]){
  const catalog=await call("connection",{connectionId,apiKey:key});
  assert.equal(catalog.status,200);
  assert.ok(!(await catalog.text()).includes(key));
  const body={source,packetSha256:packet.packetSha256,groupIds:packet.groups.map(g=>g.id),connectionId,modelId:"fixture",maxBytes:48000,maxOutputTokens:4096};
  const count=opened;
  assert.equal((await call("analyze",{...body,externalConsent:false})).status,403);
  assert.equal(opened,count);
  const res=await call("analyze",{...body,externalConsent:true});
  const record=await res.json();
  assert.equal(res.status,200,record.error);
  assert.equal(record.dataClass,"PUBLIC");
  assert.equal(record.sourceApproval,"operator_launch");
  await verifyArchiveRecord(record);
 }
 assert.equal((await call("connection",{reset:true})).status,200);
 assert.equal(env.OLLAMA_API_KEY,undefined);
 assert.equal(env.OPENROUTER_API_KEY,undefined);
});

test("Open WebUI HTTP requires server opt-in, attestation and exact model permission",async()=>{
 const httpOrigin="http://192.168.10.20:8080";
 const env={...baseline,AI_GATEWAY_OPENWEBUI_ORIGIN:httpOrigin,AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",OPENWEBUI_API_KEY:key,AI_GATEWAY_OPENWEBUI_MODELS:"fixture"};
 const input={connectionId:"openwebui-local",ip:"192.168.10.20",port:8080};
 assert.equal(connectionPatch(env,input).AI_GATEWAY_OPENWEBUI_ORIGIN,httpOrigin);
 assert.throws(()=>connectionPatch({...env,AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"false"},input),{code:"OPENWEBUI_HTTP_DISABLED"});
 assert.equal(connectionPatch(env,{...input,attest:true}).AI_GATEWAY_OPENWEBUI_ATTESTED,"true");
 assert.throws(()=>connectionPatch(env,{...input,protocol:"https"}),{code:"BAD_PROVIDER_SECRET"});
 assert.throws(()=>connectionPatch({...env,AI_GATEWAY_OPENWEBUI_ORIGIN:httpOrigin.replace("http:","https:")},{...input,protocol:"http"}),{code:"BAD_PROVIDER_SECRET"});
 const calls=[];
 const result=await connectProvider({env,body:{...input,attest:true},signal:new AbortController().signal,fetchImpl:async(url,init)=>{
  calls.push(url);assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+key);return Response.json({data:[{id:"fixture"}]});
 }});
 assert.deepEqual(calls,[httpOrigin+"/api/models"]);
 assert.equal(result.providers[0].sessionChoice,false);
 assert.equal(result.models[0].transportSecurity,"plaintext");
 assert.equal(result.models[0].verifiedLocal,false);
 assert.equal(result.models[0].eligible,true);
 assert.equal(env.AI_GATEWAY_OPENWEBUI_ATTESTED,"true");
});

test("real loopback HTTP Open WebUI: public scientific report, consent and archive provenance",async t=>{
 const token="test-operator-authorization-123456789";
 const modelId="fixture:local";
 const calls=[];
 const upstream=createServer(async(req,res)=>{
  calls.push({url:req.url,method:req.method,authorized:req.headers.authorization==="Bearer "+key});
  if(req.headers.authorization!=="Bearer "+key){res.writeHead(401).end();return;}
  res.setHeader("Content-Type","application/json");
  if(req.url==="/api/models"&&req.method==="GET"){res.end(JSON.stringify({data:[{id:modelId},{id:"unapproved"}]}));return;}
  if(req.url!=="/api/chat/completions"||req.method!=="POST"){res.writeHead(404).end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const input=JSON.parse(Buffer.concat(chunks).toString());
  const context=JSON.parse(input.messages[1].content);
  const content=JSON.stringify({contextSha256:await hashJSON(context),highlights:[{evidenceId:context.facts[0].id,interpretation:context.facts[0].allowedInterpretation}]});
  res.end(JSON.stringify({model:modelId,choices:[{finish_reason:"stop",message:{role:"assistant",content}}],usage:{prompt_tokens:5,completion_tokens:10}}));
 });
 await new Promise(resolve=>upstream.listen(0,"127.0.0.1",resolve));
 t.after(()=>upstream.close());
 const endpoint="http://127.0.0.1:"+upstream.address().port;
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token,
  AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",
  AI_GATEWAY_OPENWEBUI_ORIGIN:endpoint,AI_GATEWAY_OPENWEBUI_MODELS:modelId,OPENWEBUI_API_KEY:key};
 const server=createLocalServer({env,openAnalysisGateway:async({env:e,signal})=>({
  ...await createConfiguredGateway({env:e,runtime:"local",subject:"operator",signal,reserve:async()=>true}),close(){}
 })});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(()=>server.close());
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,body)=>fetch(base+"/api/ai/local/"+path,{method:"POST",headers:{Authorization:"Bearer "+token,Origin:base,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const source={experiment:"E4",runId:"webui-http-fixture",result:JSON.parse(JSON.stringify(executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7})))};
 const packet=await (await call("prepare",{source})).json();
 const body={source,packetSha256:packet.packetSha256,groupIds:packet.groups.map(g=>g.id),connectionId:"openwebui-local",modelId,maxBytes:48000,maxOutputTokens:4096};
 assert.equal((await call("analyze",{...body,externalConsent:false})).status,403);
 assert.equal(calls.length,0);
 assert.equal((await call("analyze",{...body,externalConsent:true,dataClass:"LOCAL_ONLY"})).status,400);
 assert.equal(calls.length,0);
 const response=await call("analyze",{...body,externalConsent:true});
 const record=await response.json();
 assert.equal(response.status,200,record.error);
 assert.equal(record.dataClass,"PUBLIC");assert.equal(record.executionLocation,"local");
 assert.equal(record.transportSecurity,"plaintext");assert.equal(record.sourceApproval,"operator_launch");
 assert.equal(record.externalConsent,true);await verifyArchiveRecord(record);
 assert.ok(calls.some(c=>c.method==="POST"&&c.url==="/api/chat/completions"));
 assert.ok(calls.every(c=>c.authorized));
 const before=calls.filter(c=>c.method==="POST").length;
 assert.equal((await call("analyze",{...body,modelId:"unapproved",externalConsent:true})).status,403);
 assert.equal(calls.filter(c=>c.method==="POST").length,before);
});
