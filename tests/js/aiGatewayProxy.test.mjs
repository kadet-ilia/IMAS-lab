import test from "node:test";
import assert from "node:assert/strict";
import {createLocalServer} from "../../gui/server/localServer.mjs";
import {discoverLocalCatalog} from "../../gui/server/aiLocalCatalog.mjs";
import {approvedProxySource,proxyProviderEnv} from "../../gui/server/aiProxyPolicy.mjs";
import {operatorProviderEnv} from "../../gui/server/aiOperatorAnalysis.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {buildExperimentPacket} from "../../ai-gateway/analysis/packet.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {executeStudy} from "../../gui/src/research2027.js";
import {verifyArchiveRecord} from "../../gui/src/ai/reportArchive.mjs";
import {eligibleLocal,eligibleProxy} from "../../gui/src/ai/client.mjs";
const token="fixture-proxy-operator-token-0123456789";
const local={name:"qwen3:1.7b",digest:"a".repeat(64)},remote={name:"gpt-oss:120b-cloud",model:"gpt-oss:120b-cloud",remote_model:"gpt-oss:120b",capabilities:["thinking"]};
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OPERATOR_TOKEN:token,AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:local.name,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true",AI_GATEWAY_OLLAMA_PROXY_MODELS:remote.name,AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED:"true"};
const source={experiment:"E4",runId:"proxy-fixture",sourceCommit:"a".repeat(40),result:JSON.parse(JSON.stringify(executeStudy("petri",{runs:1,agents:7,steps:1,criticalCount:7})))};
test("proxy catalog distinguishes remote alias, rejects local model and keeps local attestation conflict visible",async()=>{
 const calls=[];const r=await discoverLocalCatalog({env,fetchImpl:async(url,init)=>{calls.push(url);assert.equal(init.headers.Authorization,undefined);return Response.json({models:[local,remote]});}});
 assert.deepEqual(calls,["http://127.0.0.1:11434/api/tags","http://127.0.0.1:11434/api/tags"]);
 const proxy=r.models.filter(m=>m.connectionId==="ollama-proxy");
 assert.equal(proxy.length,1);assert.equal(proxy[0].modelId,remote.name);assert.equal(eligibleProxy(proxy[0]),true);assert.equal(eligibleLocal(proxy[0]),false);assert.equal(proxy[0].freeVerified,false);
 assert.equal(r.models.some(eligibleLocal),false);
 assert.equal(r.providers.find(p=>p.connectionId==="ollama-local").code,"LOCAL_ATTESTATION_CONFLICT");
});
test("proxy policy requires server opt-in, exact approval, explicit consent; local policy is unchanged",()=>{
 const hash="a".repeat(64),e={...env,AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256:hash};
 assert.equal(approvedProxySource(e,hash),true);
 assert.equal(approvedProxySource(e,"b".repeat(64)),false);
 assert.throws(()=>proxyProviderEnv({...e,AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED:"false"},{sourceSha256:hash,externalConsent:true}),{code:"PROXY_PUBLIC_ANALYSIS_DISABLED"});
 assert.throws(()=>proxyProviderEnv(e,{sourceSha256:"b".repeat(64),externalConsent:true}),{code:"PROXY_SOURCE_NOT_APPROVED"});
 assert.throws(()=>proxyProviderEnv(e,{sourceSha256:hash,externalConsent:false}),{code:"EXTERNAL_CONSENT_REQUIRED"});
 assert.throws(()=>operatorProviderEnv(e,"ollama-local"),{code:"DATA_POLICY_DENIED"});
 assert.throws(()=>operatorProviderEnv(e,"ollama-proxy"),{code:"DATA_POLICY_DENIED"});
 assert.equal(proxyProviderEnv(e,{sourceSha256:hash,externalConsent:true}).AI_GATEWAY_OLLAMA_LOCAL_ENABLED,"false");
});
test("real loopback HTTP proxy analysis authorizes exact source and uses cloud transport only via Ollama app",async t=>{
 const packet=await buildExperimentPacket(source);let opened=0,generated=0,reserved=0;
 const server=createLocalServer({env:{...env,AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256:packet.sourceSha256},openAnalysisGateway:async({env:e,signal})=>{
  opened++;assert.equal(e.AI_GATEWAY_OLLAMA_CLOUD_ENABLED,"false");assert.equal(e.AI_GATEWAY_OPENROUTER_ENABLED,"false");assert.equal(e.AI_GATEWAY_OLLAMA_LOCAL_ENABLED,"false");
  const session=await createConfiguredGateway({runtime:"local",env:e,subject:"operator",signal,reserve:async()=>{reserved++;return true;},fetchImpl:async(url,init)=>{
   assert.equal(init.headers.Authorization,undefined);
   if(url==="http://127.0.0.1:11434/api/tags")return Response.json({models:[local,remote]});
   assert.equal(url,"http://127.0.0.1:11434/api/chat");generated++;
   const b=JSON.parse(init.body);assert.equal(b.model,remote.name);const c=JSON.parse(b.messages[1].content);
   return Response.json({model:remote.name,done:true,done_reason:"stop",message:{role:"assistant",content:JSON.stringify({contextSha256:await hashJSON(c),highlights:[{evidenceId:c.facts[0].id,interpretation:c.facts[0].allowedInterpretation}]})},eval_count:10,prompt_eval_count:50});
  }});
  return {...session,close(){}};
 }});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,body)=>fetch(base+"/api/ai/local/"+path,{method:"POST",headers:{Origin:base,"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body)});
 const p=await (await call("prepare",{source})).json();assert.equal(p.proxyPublicApproved,true);assert.equal(opened,0);
 const b={source,packetSha256:p.packetSha256,groupIds:p.groups.map(g=>g.id),connectionId:"ollama-proxy",modelId:remote.name,maxBytes:48000,maxOutputTokens:1024,externalConsent:true};
 const badConsent=await call("analyze",{...b,externalConsent:false});assert.equal(badConsent.status,403);assert.equal((await badConsent.json()).error,"EXTERNAL_CONSENT_REQUIRED");
 const wrongHash=await call("analyze",{...b,packetSha256:"b".repeat(64)});assert.equal(wrongHash.status,400);
 const other={...source,result:JSON.parse(JSON.stringify(executeStudy("petri",{runs:1,agents:7,steps:2,criticalCount:7})))};
 const q=await (await call("prepare",{source:other})).json();assert.equal(q.proxyPublicApproved,false);
 const unapproved=await call("analyze",{...b,source:other,packetSha256:q.packetSha256,groupIds:q.groups.map(g=>g.id)});assert.equal(unapproved.status,403);assert.equal((await unapproved.json()).error,"PROXY_SOURCE_NOT_APPROVED");
 assert.equal(opened,0);assert.equal(generated,0);
 const response=await call("analyze",b);assert.equal(response.status,200);const record=await response.json();await verifyArchiveRecord(record);
 assert.equal(record.dataClass,"PUBLIC");assert.equal(record.executionLocation,"cloud");assert.equal(record.externalConsent,true);assert.equal(record.report.scientificAcceptance,false);
 assert.equal(opened,1);assert.equal(generated,1);assert.equal(reserved,2);
});
test("proxy model cannot handle LOCAL_ONLY or FREE_ONLY or requests without consent",async()=>{
 let calls=0;const {gateway}=await createConfiguredGateway({runtime:"local",env:proxyProviderEnv({...env,AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256:"a".repeat(64)},{sourceSha256:"a".repeat(64),externalConsent:true}),subject:"operator",reserve:async()=>true,fetchImpl:async(url)=>{calls++;assert.ok(url.endsWith("/api/tags"));return Response.json({models:[remote]});}});
 const req={connectionId:"ollama-proxy",modelId:remote.name,messages:[{role:"user",content:"synthetic"}],maxOutputTokens:128,dataClass:"PUBLIC"};
 for(const [patch,code] of [[{dataClass:"LOCAL_ONLY",externalConsent:true},"DATA_POLICY_DENIED"],[{dataClass:"RESTRICTED",externalConsent:true},"DATA_POLICY_DENIED"],[{},"EXTERNAL_CONSENT_REQUIRED"],[{freeOnly:true,externalConsent:true},"PRICE_NOT_VERIFIED"]])await assert.rejects(gateway.generate({...req,...patch},{subject:"operator"}),{code});
 assert.equal(calls,1);
});
