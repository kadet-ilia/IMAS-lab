import test from "node:test";
import assert from "node:assert/strict";
import {simulateRun} from "../../gui/src/trustEngine.js";
import {prepareIsap,validateIsapDraft,analyzeIsap,ISAP_PROFILES} from "../../ai-gateway/analysis/isap.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {createGateway} from "../../ai-gateway/core/gateway.mjs";
const source={experiment:"E1",runId:"isap-test",sourceCommit:"a".repeat(40),
 result:JSON.parse(JSON.stringify(simulateRun({n_agents:10,n_byzantine:2,n_steps:20,attack_start_step:4,trim_each_side:2},"collusion",0,0,true).result))};
const draft=c=>{
 const item={text:"Черновик наблюдения для проверки экспертом.",evidenceIds:[c.block.evidence[0].id]};
 return JSON.stringify({contextSha256:c.contextSha256,blockId:c.block.id,observations:[item],interpretation:item,limitations:item,conclusion:item});
};
test("ISAP native E1 plans all required blocks and fixes provenance",async()=>{
 const p=await prepareIsap(source);
 assert.equal(ISAP_PROFILES.length,10);
 assert.equal(p.requests.length,21);
 assert.equal(new Set(p.requests.map(x=>x.blockId)).size,21);
 assert.ok(p.requests.every(x=>x.contextBytes<=24000&&x.context.block.evidence.length));
 assert.equal((await prepareIsap(source)).planSha256,p.planSha256);
 assert.equal(p.planSha256,await hashJSON(Object.fromEntries(Object.entries(p).filter(([k])=>k!=="planSha256"))));
 const h=p.requests.find(x=>x.blockId==="criteria").context.block.evidence[0].value;
 assert.equal(h.length,9);assert.ok(h.some(x=>x.id==="H5"));
 const bad=p.requests.find(x=>x.blockId==="residual").context.block.evidence[0].value;
 assert.equal(bad.attackTicks,17);
 await assert.rejects(prepareIsap({...source,experiment:"E2"}),{code:"ISAP_PROFILE_NOT_IMPLEMENTED"});
 await assert.rejects(prepareIsap({...source,result:{...source.result,reputation:[]}}),{code:"ISAP_E1_SOURCE_INCOMPLETE"});
});
test("ISAP rejects foreign evidence and changed context identity",async()=>{
 const p=await prepareIsap(source),r=p.requests[0],d=JSON.parse(draft({...r.context,contextSha256:r.contextSha256}));
 assert.equal(validateIsapDraft(r,JSON.stringify(d)).blockId,r.blockId);
 await assert.rejects(async()=>validateIsapDraft(r,JSON.stringify({...d,contextSha256:"wrong"})),{code:"ISAP_DRAFT_INVALID"});
 d.conclusion.evidenceIds=["foreign"];
 assert.throws(()=>validateIsapDraft(r,JSON.stringify(d)),{code:"ISAP_DRAFT_INVALID"});
});
test("ISAP uses local Gateway sequentially; no scientific acceptance from reference checks",async()=>{
 const p=await prepareIsap(source);let calls=0;
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{
  providerId:"ollama",connectionId:"ollama-local",models:[{modelId:"fixture",executionLocation:"local",verifiedLocal:true}],
  adapter:{generate:async({messages})=>{calls++;return {text:draft(JSON.parse(messages[1].content))};}}
 }]});
 const opts={source,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:p.planSha256};
 await assert.rejects(analyzeIsap(gateway,{...opts,connectionId:"ollama-proxy"}),{code:"DATA_POLICY_DENIED"});
 await assert.rejects(analyzeIsap(gateway,{...opts,expectedPlanSha256:"wrong"}),{code:"ISAP_PLAN_MISMATCH"});
 assert.equal(calls,0);
 const report=await analyzeIsap(gateway,opts);
 assert.equal(calls,21);assert.equal(report.blockCount,20);assert.equal(report.synthesisComplete,true);assert.equal(report.scientificAcceptance,false);
 assert.equal(report.semanticValidation,false);assert.equal(report.status,"reference_checked_unreviewed_draft");
});

test("ISAP standard E1 regression preserves adverse results and bypasses browser-size limitation",async()=>{
 const r=JSON.parse(JSON.stringify(simulateRun({},"collusion",0,0,true).result));
 const p=await prepareIsap({...source,result:r,runId:"default-regression"});
 assert.equal(p.requests.length,21);
 const evidence=(id)=>p.requests.find(x=>x.blockId===id).context.block.evidence[0].value;
 assert.equal(evidence("residual").badBefore,443);
 assert.equal(evidence("residual").badAfter,0);
 assert.equal(evidence("events").total,50);
 assert.equal(evidence("events").repeated,40);
 assert.equal(evidence("criteria").find(x=>x.id==="H5").status,"counterexample");
 assert.equal(evidence("criteria").find(x=>x.id==="H1").value,null);
 assert.equal(evidence("criteria").find(x=>x.id==="H4").checked,200);
 assert.equal(p.requests.at(-1).blockId,"synthesis");
 assert.ok(p.requests.at(-1).context.block.evidence.some(x=>x.id==="errors_relative-2"&&x.value.delta<0));
});
