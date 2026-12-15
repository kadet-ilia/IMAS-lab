import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {request as rawRequest} from "node:http";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {operatorProviderEnv} from "../../gui/server/aiOperatorAnalysis.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON,hashSourceJSON,canonicalJSON,canonicalSourceJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {SOURCE_MAX_BYTES,SOURCE_MAX_NODES,SOURCE_REQUEST_MAX_BYTES} from "../../ai-gateway/analysis/sourceLimits.mjs";
import {LIMITS} from "../../ai-gateway/core/gateway.mjs";
import {executeStudy} from "../../gui/src/research2027.js";
import worker from "../../gui/server/worker.mjs";
import {aiRequest,eligibleLocal,snapshotSource} from "../../gui/src/ai/client.mjs";
import {verifyArchiveRecord,compareArchives} from "../../gui/src/ai/reportArchive.mjs";
import {exportReport,makeDocx} from "../../gui/src/ai/reportExport.mjs";
const token="fixture-local-operator-token-0123456789";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token,AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OPENROUTER_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"true"};
const source=snapshotSource("E4",executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7}),"operator-fixture");
const model={modelId:"fixture",executionLocation:"local",verifiedLocal:true,freeVerified:true,eligible:true,capabilities:[]};
async function setup(t,overrides={},behavior={}){
 const dist=await mkdtemp(join(tmpdir(),"imas-ai-op-"));await writeFile(join(dist,"index.html"),"<html>fixture</html>");
 const counters={opened:0,generated:0,reserved:0,closed:0};
 const openAnalysisGateway=async({env:e,signal})=>{
  counters.opened++;
  const cloud=behavior.cloud;
  if(cloud)assert.equal(e.__selectedCloud,cloud);
  assert.equal(e.AI_GATEWAY_OPENROUTER_ENABLED,"false");assert.equal(e.AI_GATEWAY_OLLAMA_CLOUD_ENABLED,"false");assert.equal(e.AI_GATEWAY_OLLAMA_PROXY_ENABLED,"false");
  const gateway=createGateway({runtime:"local",reserve:async()=>{counters.reserved++;return behavior.deny!==true;},connections:[{providerId:cloud||"ollama",connectionId:cloud||"ollama-local",models:[cloud?{...model,executionLocation:"cloud",verifiedLocal:false,freeVerified:false}:model],adapter:{generate:async({messages,temperature,signal})=>{
   counters.generated++;assert.equal(temperature,0);
   if(behavior.generate)return behavior.generate({messages,signal});
   const c=JSON.parse(messages[1].content);return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:c.facts[0].id,interpretation:c.facts[0].allowedInterpretation}]})};
  }}}]});
  return {gateway,close(){counters.closed++;}};
 };
 const server=createLocalServer({env:{...env,...overrides},dist,openAnalysisGateway});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dist,{recursive:true,force:true});});
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,body,headers={},method=body===undefined?"GET":"POST")=>fetch(base+"/api/ai/local/"+path,{method,headers:{Authorization:"Bearer "+token,Origin:base,...(body===undefined?{}:{"Content-Type":"application/json"}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
 const prepare=async()=>{const r=await call("prepare",{source});assert.equal(r.status,200);return r.json();};
 const analyzeBody=p=>({source,packetSha256:p.packetSha256,groupIds:p.groups.map(g=>g.id),connectionId:"ollama-local",modelId:"fixture",maxBytes:48000,maxOutputTokens:2048});
 return {base,call,counters,prepare,analyzeBody};
}
test("operator server disabled by default; Worker never exposes local analysis",async t=>{
 const s=await setup(t,{AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"false"});
 assert.equal((await (await s.call("status")).json()).enabled,false);
 assert.equal((await s.call("prepare",{source})).status,503);
 assert.equal(s.counters.opened,0);
 const r=await worker.fetch(new Request("https://example.test/api/ai/local/analyze",{method:"POST"}),{...env,ASSETS:{fetch(){assert.fail("ASSETS");}}});
 assert.equal(r.status,405);
});
test("local operator rejects unauthorized, foreign origin, cross-site, DNS rebinding and arbitrary prompts",async t=>{
 const s=await setup(t);
 // Fetch implementations may normalize Host/Origin/Sec-Fetch headers.
 // Send the exact adversarial HTTP bytes with Node's lower-level client.
 for(const headers of [{Authorization:"Bearer wrong"},{Origin:"https://evil.example"},{"Sec-Fetch-Site":"cross-site"},{Host:"evil.example"},{"Content-Type":"text/plain"}]){
  const body=JSON.stringify({source});
  const status=await new Promise((resolve,reject)=>{
   const q=rawRequest(s.base+"/api/ai/local/prepare",{method:"POST",headers:{Authorization:"Bearer "+token,Origin:s.base,"Content-Type":"application/json","Content-Length":Buffer.byteLength(body),...headers}},r=>{r.resume();r.on("end",()=>resolve(r.statusCode));});
   q.on("error",reject);q.end(body);
  });
  assert.equal(status,headers.Authorization?401:403,JSON.stringify(headers));
 }
 assert.equal((await s.call("prepare",{source,messages:[{role:"user",content:"arbitrary"}]})).status,400);
 assert.equal(s.counters.opened,0);
});
test("prepare is deterministic and offline; analyze rechecks hash/scope and only sends typed local evidence",async t=>{
 const s=await setup(t),p=await s.prepare(),p2=await s.prepare();assert.equal(p.packetSha256,p2.packetSha256);assert.ok(p.groups.length);assert.equal(s.counters.opened,0);
 for(const patch of [{packetSha256:"b".repeat(64)},{groupIds:["G99999"]},{connectionId:"openrouter-default"},{maxOutputTokens:4097},{maxBytes:1024},{externalConsent:true}]){
  const r=await s.call("analyze",{...s.analyzeBody(p),...patch});assert.ok(!r.ok,JSON.stringify(patch));
 }
 assert.equal(s.counters.opened,0);
 const r=await s.call("analyze",s.analyzeBody(p));assert.equal(r.status,200);
 const record=await r.json();await verifyArchiveRecord(record);
 assert.equal(record.report.packetSha256,p.packetSha256);assert.equal(record.report.coverage.renderedFacts,p.factCount);assert.equal(record.dataClass,"LOCAL_ONLY");assert.equal(record.report.scientificAcceptance,false);
 assert.deepEqual(s.counters,{opened:1,generated:1,reserved:1,closed:1});
 const r2=await s.call("analyze",s.analyzeBody(p));assert.equal(r2.status,200);
 const b=await r2.json();assert.notEqual(b.id,record.id);assert.equal(compareArchives(record,b).jaccard,1);
 const bad={...record,report:{...record.report,text:"tampered"}};await assert.rejects(verifyArchiveRecord(bad),/ARCHIVE_HASH_MISMATCH/);
 assert.throws(()=>compareArchives(record,{...b,report:{...b.report,contextSha256:"c".repeat(64)}}),/INCOMPARABLE_REPORTS/);
 for(const format of ["json","md","docx"]){const out=await exportReport(record,format);assert.ok(out.data.length>100);if(format==="json")assert.equal(JSON.parse(out.data).recordSha256,record.recordSha256);if(format==="docx")assert.equal(new DataView(out.data.buffer).getUint32(0,true),0x04034b50);}
});
test("operator denies plaintext WebUI and proxy attestation conflict",()=>{
 assert.throws(()=>operatorProviderEnv({...env,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true"},"ollama-local"),{code:"DATA_POLICY_DENIED"});
 assert.throws(()=>operatorProviderEnv({...env,AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:"http://192.168.1.1:8080"},"openwebui-local"),{code:"DATA_POLICY_DENIED"});
 assert.throws(()=>operatorProviderEnv(env,"ollama-cloud"),{code:"DATA_POLICY_DENIED"});
});
test("quota failure and invalid semantic output never produce archived report",async t=>{
 const s=await setup(t,{}, {deny:true}),p=await s.prepare();assert.equal((await s.call("analyze",s.analyzeBody(p))).status,429);assert.equal(s.counters.generated,0);assert.equal(s.counters.closed,1);
 const bad=await setup(t,{}, {generate:async()=>({text:"unverified prose"})}),q=await bad.prepare();const r=await bad.call("analyze",bad.analyzeBody(q));assert.equal(r.status,400);assert.equal((await r.json()).error,"REPORT_FORMAT_FAILED");assert.equal(bad.counters.generated,2);assert.equal(bad.counters.closed,1);
});
test("operator retries invalid JSON and exports a report grounded in the original experiment",async t=>{
 let calls=0;
 const s=await setup(t,{}, {generate:async({messages})=>{
  if(++calls===1)return {text:"Неоформленный ответ модели"};
  const c=JSON.parse(messages[1].content),fact=c.facts[0];
  return {text:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:fact.id,interpretation:fact.allowedInterpretation}]})};
 }});
 const p=await s.prepare(),response=await s.call("analyze",s.analyzeBody(p));
 assert.equal(response.status,200);
 const record=await verifyArchiveRecord(await response.json());
 assert.equal(record.generationAttempts,2);
 assert.equal(s.counters.reserved,2);
 assert.match(record.report.text,/Отчёт по результатам экспериментального исследования[\s\S]*Условия проведения экспериментального исследования[\s\S]*Результаты эксперимента[\s\S]*Выводы/);
 assert.equal(record.report.sourceSha256,p.sourceSha256);
 assert.doesNotMatch(record.report.text,/SHA-256|\[F\d+\]/);
});
test("single slot rejects concurrent analysis and disconnect cancels provider",async t=>{
 let started,finished;const begin=new Promise(r=>started=r),end=new Promise(r=>finished=r);
 const s=await setup(t,{}, {generate:async({signal})=>{started();await new Promise(resolve=>{if(signal.aborted)resolve();else signal.addEventListener("abort",resolve,{once:true});});finished();return {text:"cancelled"};}});
 const p=await s.prepare(),c=new AbortController();
 const first=fetch(s.base+"/api/ai/local/analyze",{method:"POST",headers:{Authorization:"Bearer "+token,Origin:s.base,"Content-Type":"application/json"},body:JSON.stringify(s.analyzeBody(p)),signal:c.signal});
 const observed=first.catch(e=>e);await begin;
 assert.equal((await s.call("analyze",s.analyzeBody(p))).status,409);
 c.abort();await observed;await end;
});
test("client never transmits credentials to public origin and rejects redirect",async()=>{
 let calls=0;const f=async(url,options)=>{calls++;assert.equal(url,"http://127.0.0.1:4174/api/ai/providers");assert.equal(options.redirect,"error");assert.equal(options.headers.Authorization,"Bearer "+token);return new Response('{"providers":[]}',{headers:{"Content-Type":"application/json"}});};
 await assert.rejects(aiRequest("/api/ai/providers",{token,fetchImpl:f,location:new URL("https://example.test")}),/LOCAL_ORIGIN_REQUIRED/);
 assert.equal(calls,0);
 await aiRequest("/api/ai/providers",{token,fetchImpl:f,location:new URL("http://127.0.0.1:4174")});assert.equal(calls,1);
 assert.equal(eligibleLocal({...model,connectionId:"ollama-local"}),true);
 assert.equal(eligibleLocal({...model,connectionId:"openwebui-local",transportSecurity:"plaintext"}),false);
});
test("DOCX ZIP contains only required local parts and escaped XML",()=>{
 const bytes=makeDocx("Научный текст <script>&\nВторая строка"),view=new DataView(bytes.buffer),entries=new Map();let offset=0;
 while(view.getUint32(offset,true)===0x04034b50){const size=view.getUint32(offset+18,true),len=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true),start=offset+30+len+extra;
  const name=new TextDecoder().decode(bytes.slice(offset+30,offset+30+len));entries.set(name,new TextDecoder().decode(bytes.slice(start,start+size)));offset=start+size;}
 assert.deepEqual([...entries.keys()],["[Content_Types].xml","_rels/.rels","word/document.xml"]);
 assert.match(entries.get("word/document.xml"),/Научный текст &lt;script&gt;&amp;/);assert.match(entries.get("word/document.xml"),/Вторая строка/);assert.doesNotMatch(entries.get("_rels/.rels"),/TargetMode="External"/);assert.equal(view.getUint32(offset,true),0x02014b50);
});

test("new cloud operators require source approval and consent before discovery, preserve PUBLIC archives",async t=>{
 for(const cloud of ["gemini","zai","gigachat"]){
  const disabled=await setup(t,{}, {cloud}),initial=await disabled.prepare();
  const body={...disabled.analyzeBody(initial),connectionId:cloud,externalConsent:true};
  assert.equal((await disabled.call("analyze",body)).status,403);
  assert.equal(disabled.counters.opened,0);
  const s=await setup(t,{AI_GATEWAY_COMPANION_PUBLIC_SHA256:initial.sourceSha256},{cloud});
  assert.equal((await s.call("analyze",{...body,externalConsent:false})).status,403);
  assert.equal(s.counters.opened,0);
  const response=await s.call("analyze",body);
  const record=await response.json();
  assert.equal(response.status,200,record.error);
  assert.equal(record.dataClass,"PUBLIC");assert.equal(record.providerId,cloud);
  await verifyArchiveRecord(record);
 }
});

test("large research source passes snapshot, canonical digest and authenticated HTTP prepare without increasing LLM budgets",async t=>{
 const s=await setup(t);
 const status=await (await s.call("status")).json();
 assert.equal(status.sourceMaxBytes,SOURCE_MAX_BYTES);
 assert.equal(status.sourceMaxNodes,SOURCE_MAX_NODES);
 assert.equal(status.bodyLimit,SOURCE_REQUEST_MAX_BYTES);
 assert.equal(status.maxContextBytes,LIMITS.requestBytes-4096);
 assert.equal(status.maxOutputTokens,LIMITS.outputTokens);
 // Synthetic large attachment to a valid E4 result; deliberately not a scientific metric.
 const result={...source.result,diagnosticPadding:"a".repeat(33*1024*1024)};
 const snapshot=snapshotSource(source.experiment,result,source.runId);
 assert.equal(snapshot.result.diagnosticPadding.length,result.diagnosticPadding.length);
 assert.throws(()=>canonicalJSON(result),{code:"SOURCE_TOO_LARGE"});
 const digest=await hashSourceJSON(result);
 const response=await s.call("prepare",{source:snapshot});
 assert.equal(response.status,200);
 const prepared=await response.json();
 assert.equal(prepared.sourceSha256,digest);
 assert.equal(prepared.scientificAcceptance,false);
 assert.equal(s.counters.opened,0);
 // A changed source still has a different hash, even if its extracted facts are unchanged.
 assert.notEqual(await hashSourceJSON({...result,diagnosticPadding:result.diagnosticPadding.slice(1)}),digest);
 assert.equal(canonicalSourceJSON({z:1,a:2}),canonicalJSON({z:1,a:2}));
});
test("source request above hard safety cap returns 413 before parsing or provider use",async t=>{
 const s=await setup(t);
 const status=await new Promise((resolve,reject)=>{
  const req=rawRequest(s.base+"/api/ai/local/prepare",{method:"POST",headers:{Authorization:"Bearer "+token,Origin:s.base,"Content-Type":"application/json","Content-Length":SOURCE_REQUEST_MAX_BYTES+1}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode));});
  req.on("error",reject);req.end();
 });
 assert.equal(status,413);
 assert.equal(s.counters.opened,0);
});
