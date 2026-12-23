import test from "node:test";
import assert from "node:assert/strict";
import {diagnoseLocal} from "../../gui/server/aiLocalDiagnose.mjs";
const base={AI_GATEWAY_ENABLED:"true",AI_GATEWAY_LOCAL_ANALYSIS_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ENABLED:"true",AI_GATEWAY_OLLAMA_LOCAL_ATTESTED:"true",AI_GATEWAY_OLLAMA_LOCAL_MODELS:"fixture:local,missing:model",AI_GATEWAY_OPENWEBUI_ENABLED:"true",AI_GATEWAY_OPENWEBUI_ORIGIN:"http://192.168.1.1:8080",AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED:"true",AI_GATEWAY_OPENWEBUI_ATTESTED:"true",AI_GATEWAY_OPENWEBUI_MODELS:"web:local",OPENWEBUI_API_KEY:"fixture-private-key",OPENROUTER_API_KEY:"fixture-cloud-key",OLLAMA_API_KEY:"fixture-ollama-key"};
const fetchImpl=async(url,o)=>{
 assert.equal(o.method,"GET");
 if(url==="http://127.0.0.1:11434/api/tags"){assert.equal(o.headers.Authorization,undefined);return Response.json({models:[{name:"fixture:local",digest:"a".repeat(64)},{name:"fixture:unlisted",digest:"b".repeat(64)}]});}
 assert.equal(url,"http://192.168.1.1:8080/api/models");return Response.json({data:[{id:"web:local"}]});
};
test("local diagnosis differentiates transport, allowlist, attestation, missing models, no secrets or generation",async()=>{
 const r=await diagnoseLocal({env:base,fetchImpl});
 assert.equal(r.generated,false);assert.equal(r.connections[0].localOnlyEligibleCount,1);
 assert.deepEqual(r.connections[0].missingAllowlisted,["missing:model"]);
 assert.ok(r.connections[0].models[1].reasons.includes("MODEL_NOT_ALLOWLISTED"));
 assert.equal(r.connections[1].models[0].providerEligible,true);
 assert.equal(r.connections[1].models[0].localOnlyEligible,false);
 assert.deepEqual(r.connections[1].models[0].reasons,["PLAINTEXT_PUBLIC_ONLY"]);
 assert.equal(r.connections[1].models[0].generationStatus,"not_tested");
 assert.ok(!JSON.stringify(r).includes("fixture-private-key"));assert.ok(!JSON.stringify(r).includes("192.168.1.1"));
});
test("diagnostics never probe reserve clouds or promote Ollama during conflict",async()=>{
 const r=await diagnoseLocal({env:{...base,AI_GATEWAY_OLLAMA_PROXY_ENABLED:"true",AI_GATEWAY_OPENROUTER_ENABLED:"true",AI_GATEWAY_OLLAMA_CLOUD_ENABLED:"true"},fetchImpl});
 assert.ok(r.issues.includes("CLOUD_RESERVE_ENABLED"));
 assert.ok(r.issues.includes("LOCAL_ATTESTATION_CONFLICT"));
 assert.equal(r.connections[0].localOnlyEligibleCount,0);
 assert.ok(r.connections[0].models[0].reasons.includes("LOCAL_ATTESTATION_CONFLICT"));
 assert.equal(r.cloudReserve.every(c=>c.configured&&!c.probed),true);
});
test("WebUI auth failure is isolated, unknown model status is not fabricated",async()=>{
 const r=await diagnoseLocal({env:base,fetchImpl:async(url,o)=>url.includes("11434")?fetchImpl(url,o):new Response("",{status:401})});
 assert.equal(r.connections[0].status,"reachable");
 assert.equal(r.connections[1].code,"PROVIDER_AUTH_FAILED");
 assert.equal(r.connections[1].missingAllowlisted,null);
});
