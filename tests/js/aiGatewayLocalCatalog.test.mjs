import test from "node:test";
import assert from "node:assert/strict";
import {discoverLocalCatalog} from "../../gui/server/aiLocalCatalog.mjs";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {aiRequest} from "../../gui/src/ai/client.mjs";
const response=x=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
test("unconfigured Ollama detected without any API key; cannot generate",async()=>{
 const r=await discoverLocalCatalog({fetchImpl:async(url,options)=>{
  assert.equal(url,"http://127.0.0.1:11434/api/tags");assert.equal(options.headers.Authorization,undefined);return response({models:[{name:"fixture:local",digest:"a".repeat(64)}]});
 }});
 assert.equal(r.models.length,1);assert.equal(r.models[0].eligible,false);assert.equal(r.providers.find(x=>x.providerId==="ollama").status,"reachable");
});
test("WebUI configuration failure does not hide Ollama; HTTP metadata allowed explicitly",async()=>{
 const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:"fixture:local",AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:"http://192.168.1.1:8080",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_MODELS:"web:local"};
 const fetchImpl=async(url,options)=>{if(url.includes("11434")){assert.equal(options.headers.Authorization,undefined);return response({models:[{name:"fixture:local",digest:"a".repeat(64)}]});}assert.equal(url,"http://192.168.1.1:8080/api/models");assert.equal(options.headers.Authorization,"Bearer fixture-key");return response({data:[{id:"web:local"}]});};
 const bad=await discoverLocalCatalog({env,fetchImpl});assert.equal(bad.models[0].eligible,true);assert.equal(bad.providers.find(x=>x.providerId==="openwebui").code,"BAD_PROVIDER_SECRET");
 const ok=await discoverLocalCatalog({env:{...env,OPENWEBUI_API_KEY:"fixture-key"},fetchImpl});assert.equal(ok.models.length,2);assert.equal(ok.models[1].transportSecurity,"plaintext");assert.equal(ok.models[1].verifiedLocal,false);
});
test("local catalog needs no operator bearer and cannot be invoked from foreign origin",async t=>{
 let calls=0;const server=createLocalServer({env:{},discoverLocal:async()=>{calls++;return {providers:[],models:[]};}});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base="http://127.0.0.1:"+server.address().port;
 const call=origin=>fetch(base+"/api/ai/local/catalog",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:"{}"});
 assert.equal((await call("https://evil.example")).status,403);assert.equal(calls,0);
 assert.equal((await call(base)).status,200);assert.equal(calls,1);assert.equal((await call(base)).status,429);
});
test("browser client catalog does not send operator credential",async()=>{
 await aiRequest("/api/ai/local/catalog",{body:{},token:"should-not-be-sent",location:new URL("http://127.0.0.1:4174"),fetchImpl:async(url,o)=>{assert.equal(o.headers.Authorization,undefined);return response({providers:[],models:[]});}});
});
