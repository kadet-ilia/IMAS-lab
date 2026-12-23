import test from "node:test";
import assert from "node:assert/strict";
import {CASES,benchmarkPlan,benchmarkMessages,scoreBenchmark,summarizeBenchmark,benchmarkSuiteSha256} from "../../ai-gateway/analysis/localBenchmark.mjs";
import {runLocalBenchmark,benchmarkEnv} from "../../gui/server/aiBenchmarkRuntime.mjs";
import {createConfiguredGateway} from "../../ai-gateway/core/configuredGateway.mjs";
import {createGateway,GatewayError,checkedLocalTimeout} from "../../ai-gateway/core/gateway.mjs";
import {localTimeoutConfig} from "../../gui/server/aiLocalRuntime.mjs";
const env={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LIVE_CHECK:"true",AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:"http://192.168.1.1:8080",AI_GATEWAY_OPENWEBUI_MODELS:"fixture:local",OPENWEBUI_API_KEY:"fixture-key",AI_GATEWAY_OPENROUTER_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"true",AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true"};
const plan=benchmarkPlan({connectionId:"openwebui-local",models:["fixture:local"],repeat:2});
test("local timeout is bounded and cannot be extended on Worker",()=>{
 assert.equal(localTimeoutConfig({}),300000);
 for(const v of ["0","119999","600001","300000.0","NaN"])assert.throws(()=>localTimeoutConfig({AI_GATEWAY_LOCAL_TIMEOUT_MS:v}),{code:"BAD_LOCAL_TIMEOUT"});
 assert.equal(checkedLocalTimeout(600000),600000);
 assert.throws(()=>createGateway({runtime:"worker",localTimeoutMs:300000}),{code:"BAD_LOCAL_TIMEOUT"});
});
test("benchmark exact JSON and evidence checks distinguish format from semantics",async()=>{
 assert.equal(CASES.length,6);assert.match(await benchmarkSuiteSha256(),/^[a-f0-9]{64}$/);
 for(const c of CASES){assert.equal(scoreBenchmark(c.id,JSON.stringify(c.expected)).exactCorrect,true);assert.equal(scoreBenchmark(c.id,"not json").formatCorrect,false);}
 assert.equal(scoreBenchmark("B02",'{"ciIncludesZero":true,"rejectNull":true,"equivalenceEstablished":false}').formatCorrect,true);
 assert.equal(scoreBenchmark("B02",'{"ciIncludesZero":true,"rejectNull":true,"equivalenceEstablished":false}').exactCorrect,false);
 assert.equal(scoreBenchmark("B05",'{"latencyValue":12,"latencyUnit":"ms","riskValue":0,"riskDefined":false}').formatCorrect,false);
 assert.throws(()=>benchmarkPlan({connectionId:"ollama-cloud",models:["x"]}),{code:"BAD_BENCHMARK_PLAN"});
 assert.equal(plan.maxGatewayCalls,24);assert.equal(plan.maxReservedOutputTokens,24576);
});
test("local benchmark disables all cloud connections and requires explicit HTTP synthetic consent",async()=>{
 const isolated=benchmarkEnv(env,"openwebui-local");
 for(const key of ["AI_GATEWAY_OPENROUTER_ENABLED","AI_GATEWAY_OLLAMA_CLOUD_ENABLED","AI_GATEWAY_OLLAMA_PROXY_ENABLED","AI_GATEWAY_OLLAMA_LOCAL_ENABLED"])assert.equal(isolated[key],"false");
 await assert.rejects(runLocalBenchmark({env,plan,openGateway:async()=>assert.fail("no dispatch")}),{code:"BENCHMARK_HTTP_CONSENT_REQUIRED"});
 await assert.rejects(runLocalBenchmark({env:{...env,AI_GATEWAY_LIVE_CHECK:"false"},plan,openGateway:async()=>assert.fail("no dispatch")}),{code:"LIVE_CHECK_DISABLED"});
});
test("actual adapter path, fresh catalog, per-trial quota and no protected inputs over HTTP",async()=>{
 let calls=0,reserved=0,closed=0;
 const r=await runLocalBenchmark({env,plan,allowHttpSynthetic:true,openGateway:async({env:e,signal})=>{
  const session=await createConfiguredGateway({runtime:"local",env:e,subject:"local-benchmark",signal,reserve:async()=>{reserved++;return true;},fetchImpl:async(url,init)=>{
   calls++;assert.ok(url.startsWith("http://192.168.1.1:8080/api/"));
   if(url.endsWith("/models"))return Response.json({data:[{id:"fixture:local"}]});
   const b=JSON.parse(init.body);assert.deepEqual(b.tools,[]);assert.equal(b.features.web_search,false);
   const c=CASES.find(x=>x.prompt===b.messages[1].content);assert.ok(c);
   return Response.json({model:"fixture:local",choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(c.expected)}}],usage:{prompt_tokens:20,completion_tokens:10}});
  }});
  return {...session,close(){closed++;}};
 }});
 assert.equal(r.completed,true);assert.equal(calls,24);assert.equal(reserved,24);assert.equal(closed,12);
 assert.equal(r.summary.models[0].passRate,1);assert.equal(r.summary.models[0].roleCandidates.length,5);
 assert.equal(r.summary.models[0].localOnlyTransportVerified,false);assert.equal(r.summary.scientificAcceptance,false);
 assert.throws(()=>summarizeBenchmark(plan,[r.rows[0],r.rows[0]]),{code:"BAD_BENCHMARK_ROWS"});
});
test("quota failure stops batch, incomplete and one repetition cannot qualify role",async()=>{
 let n=0;
 const r=await runLocalBenchmark({env,plan,allowHttpSynthetic:true,openGateway:async()=>{n++;throw new GatewayError("QUOTA_DENIED");}});
 assert.equal(n,1);assert.equal(r.completed,false);assert.equal(r.stopCode,"QUOTA_DENIED");assert.deepEqual(r.summary.models[0].roleCandidates,[]);
 const one=benchmarkPlan({connectionId:"openwebui-local",models:["fixture:local"],repeat:1});
 const rows=one.trials.map(t=>({...t,transport:"completed",formatCorrect:true,exactCorrect:true,elapsedMs:10,localOnlyTransportVerified:true}));
 assert.deepEqual(summarizeBenchmark(one,rows).models[0].roleCandidates,[]);
 const incorrect=plan.trials.map(t=>({...t,transport:"completed",formatCorrect:true,exactCorrect:t.caseId!=="B04",elapsedMs:10,localOnlyTransportVerified:true}));
 assert.deepEqual(summarizeBenchmark(plan,incorrect).models[0].roleCandidates,[]);
});
