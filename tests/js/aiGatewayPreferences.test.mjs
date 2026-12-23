import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {cloudGateway} from "../../gui/server/aiCloud.mjs";
import {preferenceSession,savePreferences} from "../../gui/server/aiPreferences.mjs";
import {networkErrorCode,openRouterTransport} from "../../ai-gateway/security/networkPolicy.mjs";
import {connectionPatch} from "../../gui/server/aiConnection.mjs";
import {composeZaiKey} from "../../gui/src/ai/client.mjs";

for(const id of ["gemini","zai","gigachat"])test(id+" catalog, authentication and PUBLIC chat",async()=>{
 const key="fixture-"+id,headers=[],requests=[],reservations=[];
 const env={AI_GATEWAY_ENABLED:"true",["AI_GATEWAY_"+id.toUpperCase()+"_ENABLED"]:"true",[id.toUpperCase()+"_API_KEY"]:key};
 const fetchImpl=async(url,input)=>{
  assert.equal(input.redirect,"error");
  assert.ok(!url.includes(key));
  requests.push(url);headers.push(input.headers);
  if(url.endsWith("/oauth")){
   assert.equal(input.headers.Authorization,"Basic "+key);
   assert.match(input.headers.RqUID,/^[0-9a-f-]{36}$/);
   assert.equal(input.body,"scope=GIGACHAT_API_PERS");
   return Response.json({access_token:"temporary",expires_at:Date.now()+1800000});
  }
  if(url.endsWith("chat/completions")){
   const body=JSON.parse(input.body);
   assert.equal(body.model,"fixture");assert.equal(body.max_tokens,128);
   return Response.json({choices:[{message:{content:"answer"}}]});
  }
  if(id==="gemini"){
   assert.equal(input.headers["x-goog-api-key"],key);
   return Response.json({models:[{name:"models/fixture",supportedGenerationMethods:["generateContent"]},{name:"models/embedding"}]});
  }
  return Response.json({data:[{id:"fixture"}]});
 };
 const {catalog,gateway}=await cloudGateway({id,env,subject:"operator",fetchImpl,reserve:async r=>!!reservations.push(r)});
 assert.equal(catalog.length,1);
 assert.ok(!JSON.stringify(catalog).includes(key));
 const request={connectionId:id,modelId:"fixture",messages:[{role:"user",content:"test"}],maxOutputTokens:128,dataClass:"PUBLIC"};
 const options={subject:"operator",temperature:0};
 await assert.rejects(gateway.generate(request,options),{code:"EXTERNAL_CONSENT_REQUIRED"});
 await assert.rejects(gateway.generate({...request,dataClass:"LOCAL_ONLY"},options),{code:"DATA_POLICY_DENIED"});
 const result=await gateway.generate({...request,externalConsent:true},options);
 assert.equal(result.text,"answer");
 assert.equal(headers.at(-1).Authorization,"Bearer "+(id==="gigachat"?"temporary":key));
 assert.equal(requests.length,id==="gigachat"?3:2);
 assert.equal(requests.length,reservations.length);
 assert.equal(new URL(requests.at(-1)).hostname,({gigachat:"api.giga.chat",gemini:"generativelanguage.googleapis.com",zai:"api.z.ai"})[id]);
});
test("manual Z.AI fallback never overrides authentication and redirect failures",async()=>{
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_ZAI_ENABLED:"true",ZAI_API_KEY:"fixture-key",ZAI_MODEL:"manual"};
 const invoke=status=>cloudGateway({id:"zai",env,reserve:async()=>true,fetchImpl:async()=>new Response(null,{status})});
 await assert.rejects(invoke(401),{code:"PROVIDER_AUTH_FAILED"});
 await assert.rejects(invoke(302),{code:"NETWORK_POLICY_DENIED"});
 assert.equal((await invoke(404)).catalog[0].availability,"manual");
});
test("private endpoints, credential binding and settings transaction",t=>{
 const root=mkdtempSync(join(tmpdir(),"imas-config-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const env={AI_GATEWAY_QUOTA_DB:"relative.sqlite",AI_GATEWAY_OPERATOR_TOKEN:"fixture-operator",GEMINI_API_KEY:"fixture-key",OPENWEBUI_API_KEY:"fixture-web",AI_GATEWAY_OPENWEBUI_ORIGIN:"https://127.0.0.1:3000"};
 savePreferences(env,root);
 const disk=()=>JSON.parse(readFileSync(join(root,"ai-secrets.local.json"),"utf8"));
 const configure=preferenceSession(env,{...env},root);
 const initial=configure({action:"begin"});
 assert.ok(!JSON.stringify(initial).includes("fixture"));
 const {session}=initial;
 const file={AI_GATEWAY_OPERATOR_TOKEN:"fixture-other",GEMINI_API_KEY:"fixture-import",AI_GATEWAY_OPENWEBUI_ORIGIN:"https://192.168.3.8:3000"};
 assert.throws(()=>configure({session,action:"import",file:{AI_UI_SELECTIONS:'{"unknown":"model"}'}}));
 const response=configure({session,action:"import",file});
 assert.equal(response.hasKey["openwebui-local"],false);
 assert.ok(!JSON.stringify(response).includes("fixture"));
 configure({session,action:"cancel"});
 assert.deepEqual(disk(),env);
 assert.throws(()=>configure({session,action:"save"}));
 const next=configure({action:"begin"}).session;
 configure({session:next,action:"import",file});
 configure({session:next,action:"save",ui:{AI_UI_PROVIDER:"ollama-proxy"},connections:[{connectionId:"ollama-proxy",ip:"10.0.0.5",port:11555}]});
 assert.equal(disk().AI_GATEWAY_OLLAMA_PROXY_ORIGIN,"http://10.0.0.5:11555");
 assert.equal(disk().AI_GATEWAY_OPERATOR_TOKEN,"fixture-operator");
 assert.equal(disk().AI_GATEWAY_QUOTA_DB,"relative.sqlite");
 assert.equal(disk().GEMINI_API_KEY,"fixture-import");
 assert.equal(disk().OPENWEBUI_API_KEY,"");
 for(const ip of ["8.8.8.8","169.254.169.254","127.1","10.0.0.1/path"])assert.throws(()=>connectionPatch(env,{connectionId:"ollama-local",ip,port:11434}));
});

test("transport diagnostics classify nested Node fetch errors without exposing raw data",async()=>{
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_GEMINI_ENABLED:"true",GEMINI_API_KEY:"fixture-key"};
 for(const [code,expected] of [["ENOTFOUND","PROVIDER_DNS_FAILED"],["ECONNREFUSED","PROVIDER_CONNECTION_REFUSED"],["ECONNRESET","PROVIDER_CONNECTION_RESET"],["UND_ERR_CONNECT_TIMEOUT","PROVIDER_SOCKET_TIMEOUT"],["UNABLE_TO_VERIFY_LEAF_SIGNATURE","PROVIDER_CERTIFICATE"],["ERR_SSL_PACKET_LENGTH_TOO_LONG","PROVIDER_TLS_PROTOCOL"],["ERR_SSL_WRONG_VERSION_NUMBER","PROVIDER_TLS_PROTOCOL"],["ENETUNREACH","PROVIDER_NETWORK_UNREACHABLE"],["unknown","PROVIDER_NETWORK_FAILED"]]){
  const error=new TypeError("private endpoint and credential",{cause:Object.assign(new Error("private diagnostic"),{code})});
  assert.equal(networkErrorCode(error),expected);
  const fetchImpl=async()=>{throw error;};
  const safe=e=>e.code===expected&&!String(e).includes("private");
  await assert.rejects(cloudGateway({id:"gemini",env,reserve:async()=>true,fetchImpl}),safe);
  await assert.rejects(openRouterTransport({apiKey:"fixture-key",fetchImpl})("models"),safe);
 }
});

test("HTTP WebUI profile respects the server-only opt-in across import, save and reload",t=>{
 const root=mkdtempSync(join(tmpdir(),"imas-webui-http-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const origin="http://192.168.10.20:8080",key="fixture-http-key";
 const env={AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:origin,OPENWEBUI_API_KEY:key,AI_GATEWAY_OPENWEBUI_ATTESTED:"false"};
 savePreferences(env,root);
 const configure=preferenceSession(env,{...env},root);
 const initial=configure({action:"begin"});
 assert.equal(initial.values.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED,"true");
 assert.equal(initial.values.AI_GATEWAY_OPENWEBUI_ORIGIN,origin);
 assert.ok(!JSON.stringify(initial).includes(key));
 configure({action:"save",session:initial.session,ui:{AI_UI_PROVIDER:"openwebui-local"},connections:[{connectionId:"openwebui-local",ip:"192.168.10.20",port:8080,protocol:"http",attest:false}]});
 assert.equal(JSON.parse(readFileSync(join(root,"ai-secrets.local.json"),"utf8")).AI_GATEWAY_OPENWEBUI_ORIGIN,origin);
 const disabled={AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"false"};
 const denied=preferenceSession(disabled,{...disabled},root);
 const session=denied({action:"begin"}).session;
 assert.throws(()=>denied({session,action:"import",file:{AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:origin,OPENWEBUI_API_KEY:key}}),{code:"NETWORK_POLICY_DENIED"});
 assert.equal(disabled.AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED,"false");
});

test("live file changes refresh fixed cloud keys without disclosing them or resetting the provider",t=>{
 const root=mkdtempSync(join(tmpdir(),"imas-reload-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,"ai-secrets.local.json");
 const env={AI_UI_PROVIDER:"zai",ZAI_API_KEY:"fixture-before"};
 writeFileSync(file,JSON.stringify(env));
 const configure=preferenceSession(env,{...env},root);
 const {session}=configure({action:"begin"});
 writeFileSync(file,JSON.stringify({AI_UI_PROVIDER:"ollama-local",GEMINI_API_KEY:"fixture-gemini",ZAI_API_KEY:"fixture-after"}));
 const preview=configure({action:"preview",session});
 assert.equal(preview.ZAI_API_KEY,"fixture-after");
 assert.equal(preview.GEMINI_API_KEY,"fixture-gemini");
 const snapshot=configure({action:"begin"});
 assert.equal(snapshot.values.AI_UI_PROVIDER,"zai");
 assert.equal(snapshot.hasKey.gemini,true);
 assert.ok(!JSON.stringify(snapshot).includes("fixture"));
 configure({action:"import",session,file:{GEMINI_API_KEY:"fixture-edited"}});
 writeFileSync(file,JSON.stringify({GEMINI_API_KEY:"fixture-new"}));
 assert.equal(configure({action:"preview",session}).GEMINI_API_KEY,"fixture-edited");
 assert.equal(configure({action:"preview",session}).ZAI_API_KEY,"");
 configure({action:"cancel",session});
 assert.equal(env.GEMINI_API_KEY,"fixture-new");
});

test("Gemini distinguishes key, restriction and request errors without exposing response bodies",async()=>{
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_GEMINI_ENABLED:"true",GEMINI_API_KEY:"fixture-google"};
 for(const [reason,code] of [["API_KEY_INVALID","GEMINI_KEY_INVALID"],["API_KEY_IP_ADDRESS_BLOCKED","GEMINI_KEY_RESTRICTED"],["SERVICE_DISABLED","GEMINI_API_DISABLED"],["OTHER","PROVIDER_INVALID_REQUEST"]]){
  let calls=0;
  await assert.rejects(cloudGateway({id:"gemini",env,reserve:async()=>true,fetchImpl:async()=>{
   calls++;
   return Response.json({error:{message:"secret upstream content",details:[{reason}]}},{status:400});
  }}),e=>e.code===code&&!e.message.includes("secret"));
  assert.equal(calls,1);
 }
});
test("Gemini retries a transient catalog failure once, never a generation",async()=>{
 let requests=0,reservations=0;
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_GEMINI_ENABLED:"true",GEMINI_API_KEY:"fixture-google"};
 const {gateway}=await cloudGateway({id:"gemini",env,subject:"operator",reserve:async()=>!!++reservations,fetchImpl:async()=>{
  if(++requests===2)return Response.json({models:[{name:"models/example",supportedGenerationMethods:["generateContent"]}]});
  return new Response(null,{status:503});
 }});
 await assert.rejects(gateway.generate({connectionId:"gemini",modelId:"example",messages:[{role:"user",content:"test"}],maxOutputTokens:128,dataClass:"PUBLIC",externalConsent:true},{subject:"operator"}),{code:"PROVIDER_TEMPORARY_FAILURE"});
 assert.equal(requests,3);
 assert.equal(reservations,3);
});

test("Z.AI split credentials compose into the same opaque Bearer field",async()=>{
 const key=composeZaiKey(" fixture-id "," fixture_secret ");
 assert.equal(key,"fixture-id.fixture_secret");
 assert.equal(composeZaiKey(),undefined);
 for(const args of [["fixture-id",""],["","fixture-secret"],["fixture-id","fixture-id.fixture-secret"],["fixture id","fixture-secret"],["fixture-id","Bearer secret"]])
  assert.throws(()=>composeZaiKey(...args),{message:"ZAI_KEY_PARTS_INVALID"});
 const patch=connectionPatch({}, {connectionId:"zai",apiKey:key,modelName:"glm-4.7-flash"});
 assert.equal(patch.ZAI_API_KEY,key);
 const env={AI_GATEWAY_ENABLED:"true",...patch};
 const result=await cloudGateway({id:"zai",env,reserve:async()=>true,fetchImpl:async(url,input)=>{
  assert.equal(input.headers.Authorization,"Bearer "+key);
  assert.equal(url,"https://api.z.ai/api/paas/v4/models");
  return Response.json({data:[{id:"glm-4.7-flash"}]});
 }});
 assert.ok(!JSON.stringify(result.catalog).includes(key));
});
test("Z.AI explicit missing-route codes permit only unverified manual model fallback",async()=>{
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_ZAI_ENABLED:"true",ZAI_API_KEY:"fixture-key",ZAI_MODEL:"glm-4.7-flash"};
 const invoke=(status,code)=>cloudGateway({id:"zai",env,reserve:async()=>true,fetchImpl:async()=>Response.json({error:{code}},{status})});
 for(const code of ["1221","1222"])assert.equal((await invoke(400,code)).catalog[0].availability,"manual");
 await assert.rejects(invoke(400,"1211"),{code:"PROVIDER_INVALID_REQUEST"});
 await assert.rejects(invoke(401,"1222"),{code:"PROVIDER_AUTH_FAILED"});
});

test("Open WebUI file key refresh preserves origin binding and never exposes the secret",t=>{
 const root=mkdtempSync(join(tmpdir(),"imas-webui-reload-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,"ai-secrets.local.json");
 const origin="http://192.168.10.20:8080";
 const env={AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:origin,OPENWEBUI_API_KEY:"fixture-before"};
 writeFileSync(file,JSON.stringify(env));
 const configure=preferenceSession(env,{...env},root);
 const {session}=configure({action:"begin"});
 writeFileSync(file,JSON.stringify({...env,OPENWEBUI_API_KEY:"fixture-after"}));
 assert.equal(configure({action:"preview",session}).OPENWEBUI_API_KEY,"fixture-after");
 const snapshot=configure({action:"begin"});
 assert.equal(snapshot.hasKey["openwebui-local"],true);
 assert.ok(!JSON.stringify(snapshot).includes("fixture-after"));
 const changed="http://192.168.10.21:8080";
 writeFileSync(file,JSON.stringify({...env,AI_GATEWAY_OPENWEBUI_ORIGIN:changed,OPENWEBUI_API_KEY:"fixture-new"}));
 const preview=configure({action:"preview",session});
 assert.equal(preview.AI_GATEWAY_OPENWEBUI_ORIGIN,changed);
 assert.equal(preview.OPENWEBUI_API_KEY,"fixture-new");
 assert.equal(preview.AI_GATEWAY_OPENWEBUI_ATTESTED,"false");
});
