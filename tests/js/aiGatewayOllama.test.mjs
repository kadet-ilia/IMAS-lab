import test from "node:test";
import assert from "node:assert/strict";
import {createOllamaAdapter} from "../../ai-gateway/providers/ollama/adapter.mjs";
import {ollamaConfigs} from "../../ai-gateway/config/providerConfig.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
const local={name:"gemma:4b",model:"gemma:4b",digest:"a".repeat(64)};
const cloud={name:"qwen:cloud",model:"qwen:cloud",remote_model:"qwen"};
const req={modelId:local.name,maxOutputTokens:64,messages:[{role:"user",content:"synthetic"}]};
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:local.name};
const response=(model=local.name)=>({model,message:{role:"assistant",content:"four"},done:true,done_reason:"stop",prompt_eval_count:5,eval_count:1});
test("Ollama configuration denies local and proxy access from Worker",()=>{
 assert.throws(()=>ollamaConfigs(env,"worker"),{code:"LOCAL_RUNTIME_REQUIRED"});
 assert.throws(()=>ollamaConfigs({...env,AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"true"},"local"),{code:"BAD_PROVIDER_SECRET"});
 assert.equal(ollamaConfigs(env,"local")[0].verifiedLocal,true);
 assert.deepEqual(ollamaConfigs({},"worker"),[]);
});
test("local catalog excludes remote, duplicate and unapproved entries; local requests have no bearer",async()=>{
 const calls=[];const a=createOllamaAdapter({mode:"local",verifiedLocal:true,allowedModels:[local.name,cloud.name],fetchImpl:async(url,init)=>{
  calls.push({url,init});
  return url.endsWith("/tags")?Response.json({models:[local,cloud,{name:"other",digest:"b".repeat(64)},{name:"duplicate"},{name:"duplicate"}]}):Response.json(response());
 }});
 const cat=await a.listModels();assert.equal(cat.filter(m=>m.eligible).length,1);assert.equal(cat.some(m=>m.modelId===cloud.name),false);
 const result=await a.generate(req);assert.equal(result.text,"four");assert.equal(result.usage.outputTokens,1);
 assert.equal(calls[1].url,"http://127.0.0.1:11434/api/chat");assert.equal(calls[1].init.headers.Authorization,undefined);
 assert.equal(JSON.parse(calls[1].init.body).options.num_predict,64);
 await assert.rejects(a.generate({...req,modelId:cloud.name}),{code:"MODEL_NOT_REGISTERED"});
});
test("local without operator attestation remains unknown",async()=>{
 const a=createOllamaAdapter({mode:"local",allowedModels:[local.name],fetchImpl:async()=>Response.json({models:[local]})});
 assert.equal((await a.listModels())[0].eligible,false);
});
test("cloud direct and proxy always classify remote execution; only cloud direct sends API key",async()=>{
 for(const mode of ["cloud","proxy"]){
  const calls=[];const a=createOllamaAdapter({mode,apiKey:"fixture-key",allowedModels:[cloud.name],fetchImpl:async(url,init)=>{calls.push({url,init});return url.endsWith("/tags")?Response.json({models:[cloud]}):Response.json(response(cloud.name));}});
  const model=(await a.listModels())[0];assert.equal(model.executionLocation,"cloud");assert.equal(model.freeVerified,false);
  await a.generate({...req,modelId:cloud.name});
  assert.equal(calls[1].url,(mode==="cloud"?"https://ollama.com":"http://127.0.0.1:11434")+"/api/chat");
  assert.equal(calls[1].init.headers.Authorization,mode==="cloud"?"Bearer fixture-key":undefined);
 }
});
test("NDJSON emits deltas and verifies terminal response",async()=>{
 let complete=true;
 const a=createOllamaAdapter({mode:"local",verifiedLocal:true,allowedModels:[local.name],fetchImpl:async(url)=>{
  if(url.endsWith("/tags"))return Response.json({models:[local]});
  const data=[{model:local.name,message:{role:"assistant",content:"четы"},done:false},...(complete?[{...response(),message:{role:"assistant",content:"ре"}}]:[])];
  return new Response(data.map(x=>JSON.stringify(x)).join("\n")+"\n",{headers:{"Content-Type":"application/x-ndjson"}});
 }});
 await a.listModels();let text="";
 assert.equal((await a.generate({...req,onDelta:d=>text+=d})).text,"четыре");assert.equal(text,"четыре");
 complete=false;await assert.rejects(a.generate({...req,onDelta:()=>{}}),{code:"INCOMPLETE_STREAM"});
});
test("configured local Gateway reserves discovery and generation, isolates restricted/cloud data",async()=>{
 let n=0,calls=0;
 const {gateway,catalog}=await createConfiguredGateway({runtime:"local",env,subject:"operator",reserve:async()=>{n++;return true;},fetchImpl:async url=>{calls++;return url.endsWith("/tags")?Response.json({models:[local]}):Response.json(response());}});
 assert.equal(catalog[0].connectionId,"ollama-local");
 const result=await gateway.generate({...req,connectionId:"ollama-local",dataClass:"LOCAL_ONLY"},{subject:"operator"});
 assert.equal(result.text,"four");assert.equal(n,2);assert.equal(calls,2);
 await assert.rejects(gateway.generate({...req,connectionId:"ollama-local",dataClass:"RESTRICTED"},{subject:"operator"}),{code:"DATA_POLICY_DENIED"});
});


test("Node loopback Ollama transport handles delayed headers, uses operation signal and rejects redirects",async()=>{
 const {createServer}=await import("node:http");
 const {localOllamaHttpFetch}=await import("../../gui/server/aiOllamaHttp.mjs");
 const {ollamaTransport}=await import("../../ai-gateway/security/networkPolicy.mjs");
 let chat=0,redirect=false,hold=false,aborted=false;
 const server=createServer((req,res)=>{
  req.resume();
  if(req.url==="/api/tags"){res.setHeader("content-type","application/json");res.end(JSON.stringify({models:[local]}));return;}
  if(req.url!=="/api/chat"){res.writeHead(404);res.end();return;}
  chat++;
  if(redirect){res.writeHead(302,{Location:"http://127.0.0.1:1/forbidden"});res.end();return;}
  if(hold){res.on("close",()=>{aborted=true;});return;}
  setTimeout(()=>{if(!res.destroyed){res.setHeader("content-type","application/json");res.end(JSON.stringify(response()));}},80);
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const origin="http://127.0.0.1:"+server.address().port;
 try{
  const c=await createConfiguredGateway({runtime:"local",env:{...env,AI_GATEWAY_OLLAMA_LOCAL_ORIGIN:origin},subject:"operator",
   reserve:async()=>true,localOllamaFetch:localOllamaHttpFetch,fetchImpl:async()=>{throw Error("unexpected default fetch");},localTimeoutMs:600000});
  const payload={...req,connectionId:"ollama-local",dataClass:"LOCAL_ONLY"};
  assert.equal((await c.gateway.generate(payload,{subject:"operator"})).text,"four");
  redirect=true;await assert.rejects(c.gateway.generate(payload,{subject:"operator"}),{code:"NETWORK_POLICY_DENIED"});
  redirect=false;hold=true;
  const abort=new AbortController();
  const t=ollamaTransport({mode:"local",localOrigin:origin,fetchImpl:localOllamaHttpFetch,localTimeoutMs:600000});
  // Cancel only after server has received the third request, not a race with connect.
  const before=chat;
  const pending=t("chat",{body:{model:local.name},signal:abort.signal});
  const check=setInterval(()=>{if(chat>before)abort.abort();},10);
  const guard=setTimeout(()=>abort.abort(),2000);
  try{await assert.rejects(pending,{code:"CANCELLED"});}finally{clearInterval(check);clearTimeout(guard);}
  assert.equal(chat,3);
  for(let i=0;i<50&&!aborted;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(aborted,true);
  await assert.rejects(localOllamaHttpFetch("http://localhost:11434/api/tags",{method:"GET",redirect:"error",signal:new AbortController().signal}),{code:"NETWORK_POLICY_DENIED"});
  await assert.rejects(localOllamaHttpFetch(origin+"/api/tags?x=1",{method:"GET",redirect:"error",signal:new AbortController().signal}),{code:"NETWORK_POLICY_DENIED"});
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test("application cloud tags and metadata aliases appear only in Proxy",async()=>{
 const names=["qwen:cloud","gpt:120b-cloud","custom-alias","other:latest"];
 const models=[local,cloud,{name:names[1]},{name:names[2],remote_host:"https://ollama.com"},{name:names[3],details:{remote_model:"other"}}];
 for(const mode of ["local","proxy"]){
  const adapter=createOllamaAdapter({mode,verifiedLocal:true,allowedModels:[local.name,...names],fetchImpl:async()=>Response.json({models})});
  const rows=await adapter.listModels();
  assert.deepEqual(rows.map(m=>m.modelId),mode==="local"?[local.name]:names);
  assert.ok(rows.every(m=>m.executionLocation===(mode==="local"?"local":"cloud")));
 }
});
test("local scientific calls renew expired catalog only for the same model revision",async()=>{
 let now=0,digest=local.digest,generated=0;
 const adapter=createOllamaAdapter({mode:"local",verifiedLocal:true,allowedModels:[local.name],clock:()=>now,fetchImpl:async(url,init)=>{
  if(url.endsWith("/tags"))return Response.json({models:[{...local,digest}]});
  assert.equal(JSON.parse(init.body).options.num_ctx,16384);
  generated++;return Response.json(response());
 }});
 await adapter.listModels();
 now+=61000;
 await adapter.generate({...req,contextTokens:16384});
 digest="b".repeat(64);now+=61000;
 await assert.rejects(adapter.generate({...req,contextTokens:16384}),{code:"ROLE_MODEL_REVISION_CHANGED"});
 assert.equal(generated,1);
});
