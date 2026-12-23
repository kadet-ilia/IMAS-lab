import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import worker from "../../gui/server/worker.mjs";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {handleAiRequest} from "../../ai-gateway/core/http.mjs";
const secret="test-only-credential-at-least-32-chars";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:secret};
const req=(path,options)=>new Request("https://example.test"+path,options);
const auth={headers:{Authorization:"Bearer "+secret}};
test("disabled by default; health never advertises generation",async()=>{
 const health=await handleAiRequest(req("/api/ai/health"),{runtime:"worker"});
 assert.equal((await health.json()).generationEnabled,false);
 const r=await handleAiRequest(req("/api/ai/providers",auth),{runtime:"worker"});
 assert.equal(r.status,503);assert.equal(r.headers.get("Cache-Control"),"no-store");
});
test("enabled metadata is protected; missing or short secret fails closed",async()=>{
 for(const [e,options] of [[env,undefined],[env,{headers:{Authorization:"Bearer incorrect"}}],[{...env,AI_GATEWAY_OPERATOR_TOKEN:"short"},{headers:{Authorization:"Bearer short"}}]]){
  assert.equal((await handleAiRequest(req("/api/ai/providers",options),{runtime:"worker",env:e})).status,401);
 }
 const r=await handleAiRequest(req("/api/ai/providers",auth),{runtime:"worker",env});
 assert.equal(r.status,200);assert.equal((await r.json()).providers.length,3);
 const models=await handleAiRequest(req("/api/ai/models",auth),{runtime:"worker",env});
 assert.deepEqual(await models.json(),{models:[]});
});
test("generation, mutations and unknown API routes cannot reach assets or providers",async()=>{
 const assets={fetch:()=>{assert.fail("API forwarded to assets");}};
 assert.equal((await worker.fetch(req("/api/ai/jobs",{method:"POST"}),{...env,ASSETS:assets})).status,405);
 assert.equal((await worker.fetch(req("/api/ai/unknown",auth),{...env,ASSETS:assets})).status,404);
 assert.equal((await worker.fetch(req("/api/ai",auth),{...env,ASSETS:assets})).status,404);
 const staticResult=await worker.fetch(req("/research"),{ASSETS:{fetch:()=>new Response("SPA")}});
 assert.equal(await staticResult.text(),"SPA");
});
test("local runtime serves built assets and the same API",async(t)=>{
 const dist=await mkdtemp(join(tmpdir(),"imas-ai-"));
 await writeFile(join(dist,"index.html"),"<html>fixture</html>");
 const server=createLocalServer({env,dist});
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(dist,{recursive:true,force:true});});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port;
 assert.match(await (await fetch(base+"/research")).text(),/fixture/);
 assert.equal((await fetch(base+"/missing.js")).status,404);
 assert.equal((await fetch(base+"/api/ai/providers")).status,401);
 assert.equal((await fetch(base+"/api/ai/providers",auth)).status,200);
 assert.equal((await fetch(base+"/api/ai/jobs",{method:"POST"})).status,405);
});

test("discovery is authenticated and explicitly enabled; error responses do not leak secrets",async()=>{
 const e={...env,AI_GATEWAY_OPENROUTER_ENABLED:"true"};let calls=0;
 const discover=async()=>{calls++;return [{modelId:"fixture:free",eligible:true}];};
 const unauthorized=await handleAiRequest(req("/api/ai/models"),{runtime:"worker",env:e,discover});
 assert.equal(unauthorized.status,401);assert.equal(calls,0);
 const disabled=await handleAiRequest(req("/api/ai/models",auth),{runtime:"worker",env,discover});
 assert.deepEqual(await disabled.json(),{models:[]});assert.equal(calls,0);
 const ok=await handleAiRequest(req("/api/ai/models",auth),{runtime:"worker",env:e,discover});
 assert.equal((await ok.json()).models[0].modelId,"fixture:free");assert.equal(calls,1);
 const denied=await handleAiRequest(req("/api/ai/models",auth),{runtime:"worker",env:e,discover:async()=>{throw Object.assign(new Error("secret upstream"),{code:"QUOTA_DENIED"});}});
 assert.equal(denied.status,429);assert.deepEqual(await denied.json(),{error:"QUOTA_DENIED"});
 const failed=await handleAiRequest(req("/api/ai/models",auth),{runtime:"worker",env:e,discover:async()=>{throw new Error("secret upstream");}});
 assert.equal(failed.status,503);assert.deepEqual(await failed.json(),{error:"DISCOVERY_UNAVAILABLE"});
});
