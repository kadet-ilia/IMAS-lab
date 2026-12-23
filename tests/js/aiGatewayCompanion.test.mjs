import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {executeStudy} from "../../gui/src/research2027.js";
import {prepareIsap} from "../../ai-gateway/analysis/isap.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";

test("paired operator can run, pause and resume an idempotent job; other origins and altered sources fail closed",async t=>{
 const directory=await mkdtemp(join(tmpdir(),"imas-companion-"));
 const host="https://lab.example",contract={AI_GATEWAY_COMPANION_ORIGIN:host,AI_GATEWAY_TRUSTED_LOCAL_SESSION:"true",
  AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true"};
 let started=0;
 const server=createLocalServer({env:contract,jobsRoot:directory,executeJob:async({signal,onProgress})=>{
  started++;
  onProgress({event:"checkpoint",completed:1});
  if(started===1){
   if(!signal.aborted)await once(signal,"abort");
   throw new GatewayError("CANCELLED");
  }
  return {text:"fixture"};
 }});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(directory,{force:true,recursive:true});});
 const local="http://127.0.0.1:"+server.address().port;
 const localHeaders={Origin:local,"Sec-Fetch-Site":"same-origin","X-IMAS-Local-Session":"1"};
 const api=(path,headers,body)=>fetch(local+"/api/ai/companion"+path,body===undefined?{headers}:
  {headers:{...headers,"Content-Type":"application/json"},method:"POST",body:JSON.stringify(body)});
 const code=(await (await api("/pairing-code",localHeaders,{})).json()).code;
 assert.equal((await api("/pair",{Origin:"https://other.example"},{code})).status,403);
 assert.equal((await api("/jobs",{Origin:host})).status,401);
 const pair=await api("/pair",{Origin:host},{code});
 assert.equal(pair.headers.get("access-control-allow-origin"),host);
 const auth={Origin:host,Authorization:"Bearer "+(await pair.json()).session};
 assert.equal((await api("/pair",{Origin:host},{code})).status,403);
 assert.equal((await api("/cloud-token",auth,{token:"fixture"})).status,404);
 const result=executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7});
 const source={experiment:"E4",runId:"formal-1",result};
 const plan=await prepareIsap(source);
 assert.ok(plan.requests.every(request=>request.messages[0].content.includes("формальная достижимость")));
 const body={source,sourceSha256:await hashJSON(result),connectionId:"ollama-local",modelId:"fixture:local",
  budget:{maxBytes:24000,maxOutputTokens:512,maxCalls:40}};
 assert.equal((await api("/jobs",auth,{...body,sourceSha256:"0".repeat(64)})).status,400);
 assert.equal(started,0);
 const created=await api("/jobs",auth,body);
 assert.equal(created.status,202);
 const {id}=await created.json();
 const path="/jobs/"+id;
 assert.equal((await (await api("/jobs",auth,body)).json()).id,id);
 assert.equal((await api(path+"/pause",auth,{})).status,200);
 async function until(state){
  for(let i=0;i<80;i++){
   const current=await (await api(path,auth)).json();
   if(current.state===state)return current;
   await delay(20);
  }
  assert.fail("Job did not reach "+state);
 }
 await until("paused");
 assert.equal((await (await api("/jobs",auth,body)).json()).state,"paused");
 assert.equal((await api(path+"/resume",auth,{})).status,200);
 await until("completed");
 assert.equal(started,2);
 assert.equal((await (await api(path+"/report",auth)).json()).text,"fixture");
});
