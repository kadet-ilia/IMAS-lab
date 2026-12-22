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
 assert.deepEqual([...new Set(ISAP_PROFILES.map(p=>p.experiment))],["E1","E2","E3","E4","E5","E6","E7"]);
 assert.equal(p.requests.length,21);
 assert.equal(new Set(p.requests.map(x=>x.blockId)).size,21);
 assert.ok(p.requests.every(x=>x.contextBytes<=24000&&x.context.block.evidence.length));
 assert.equal((await prepareIsap(source)).planSha256,p.planSha256);
 assert.equal(p.planSha256,await hashJSON(Object.fromEntries(Object.entries(p).filter(([k])=>k!=="planSha256"))));
 const h=p.requests.find(x=>x.blockId==="criteria").context.block.evidence[0].value;
 assert.equal(h.length,9);assert.ok(h.some(x=>x.id==="H5"));
 const bad=p.requests.find(x=>x.blockId==="residual").context.block.evidence[0].value;
 assert.equal(bad.attackTicks,17);
 await assert.rejects(prepareIsap({...source,experiment:"E2"}),{code:"SOURCE_COMMIT_MISMATCH"});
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

test("ISAP refreshes real adapter catalog per stage, saves prefix, resumes without repeated generation",async()=>{
 const {createOllamaAdapter}=await import("../../ai-gateway/providers/ollama/adapter.mjs");
 const {openIsapJournal}=await import("../../gui/server/aiIsapJournal.mjs");
 const {mkdtemp,rm}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const root=await mkdtemp(join(tmpdir(),"imas-isap-")),dir=join(root,"job");
 const p=await prepareIsap(source);
 let now=0,tags=0,chat=0,closed=0,reservations=0,failAt=2,remote=false;
 const openGateway=async()=>{
  const adapter=createOllamaAdapter({mode:"local",verifiedLocal:true,allowedModels:["fixture"],clock:()=>now,fetchImpl:async(url,init)=>{
   if(url.endsWith("/tags")){tags++;return Response.json({models:[{name:"fixture",digest:"a".repeat(64),...(remote?{remote_host:"remote"}:{})}]});}
   chat++;if(chat===failAt)throw Error("injected transport failure");
   const c=JSON.parse(JSON.parse(init.body).messages[1].content);now+=234930;
   return Response.json({model:"fixture",message:{role:"assistant",content:draft(c)},done:true,done_reason:"stop",prompt_eval_count:5,eval_count:1});
  }});
  reservations++;const models=(await adapter.listModels()).filter(m=>m.eligible);
  return {gateway:createGateway({runtime:"local",reserve:async()=>{reservations++;return true;},connections:[{providerId:"ollama",connectionId:"ollama-local",models,adapter}]}),close(){closed++;}};
 };
 const opts={source,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:p.planSha256,openGateway};
 let j;
 try{
  j=await openIsapJournal(dir);
  await assert.rejects(openIsapJournal(dir),{code:"ISAP_JOB_LOCKED"});
  await assert.rejects(analyzeIsap(null,{...opts,journal:j}));
  assert.equal(chat,2);assert.equal(tags,2);assert.equal(closed,2);
  await j.close();j=null;failAt=-1;
  j=await openIsapJournal(dir);
  await assert.rejects(analyzeIsap(null,{...opts,maxOutputTokens:1024,journal:j}),{code:"ISAP_CHECKPOINT_MISMATCH"});
  await j.close();j=null;
  j=await openIsapJournal(dir);
  remote=true;
  await assert.rejects(analyzeIsap(null,{...opts,journal:j}),{code:"MODEL_NOT_REGISTERED"});
  assert.equal(chat,2);await j.close();j=null;remote=false;
  j=await openIsapJournal(dir);
  const r=await analyzeIsap(null,{...opts,journal:j});
  assert.equal(r.resumedBlocks,1);assert.equal(r.providerCallsThisRun,20);assert.equal(r.providerCalls,21);
  assert.equal(chat,22);assert.equal(tags,23);assert.equal(closed,23);assert.equal(reservations,45);
  await j.close();j=null;
  j=await openIsapJournal(dir);
  const final=await analyzeIsap(null,{...opts,journal:j});
  assert.equal(final.resumedBlocks,21);assert.equal(final.providerCallsThisRun,0);assert.equal(chat,22);
 }finally{await j?.close();await rm(root,{recursive:true,force:true});}
});
test("ISAP rejects modified checkpoint before opening provider",async()=>{
 const p=await prepareIsap(source),req=p.requests[0];let opened=0;
 const journal={load:async jobSha256=>[{jobSha256,index:0,blockId:req.blockId,contextSha256:req.contextSha256,usage:null,
   draft:JSON.parse(draft({...req.context,contextSha256:req.contextSha256})),entrySha256:"0".repeat(64)}]};
 await assert.rejects(analyzeIsap(null,{source,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:p.planSha256,journal,openGateway:async()=>{opened++;throw Error("unexpected");}}),{code:"ISAP_CHECKPOINT_INVALID"});
 assert.equal(opened,0);
});


test("ISAP schema-constrained Ollama generation retries missing evidence once, retaining diagnostics",async()=>{
 const p=await prepareIsap(source),events=[],formats=[],prompts=[];
 const {createOllamaAdapter}=await import("../../ai-gateway/providers/ollama/adapter.mjs");
 let calls=0,reservations=0,opened=0,closed=0;
 const openGateway=async()=>{
  opened++;
  const adapter=createOllamaAdapter({mode:"local",verifiedLocal:true,allowedModels:["fixture"],fetchImpl:async(url,init)=>{
   if(url.endsWith("/tags"))return Response.json({models:[{name:"fixture",digest:"a".repeat(64)}]});
   const body=JSON.parse(init.body);formats.push(body.format);prompts.push(body.messages);
   calls++;const c=JSON.parse(body.messages[1].content),d=JSON.parse(draft(c));
   if(calls===1)d.limitations.evidenceIds=[];
   return Response.json({model:"fixture",message:{role:"assistant",content:JSON.stringify(d)},done:true,done_reason:"stop",prompt_eval_count:5,eval_count:1});
  }});
  reservations++;const models=(await adapter.listModels()).filter(m=>m.eligible);
  return {gateway:createGateway({runtime:"local",reserve:async()=>{reservations++;return true;},connections:[{providerId:"ollama",connectionId:"ollama-local",models,adapter}]}),close(){closed++;}};
 };
 const saved=[];
 const report=await analyzeIsap(null,{source,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:p.planSha256,openGateway,
  journal:{load:async()=>[],append:async e=>saved.push(e),recordAttempt:async e=>events.push(e)}});
 assert.equal(calls,22);assert.equal(opened,22);assert.equal(closed,22);assert.equal(reservations,44);
 assert.equal(report.providerCallsThisRun,21);assert.equal(report.generationAttemptsThisRun,22);
 assert.equal(saved.length,21);assert.equal(events.length,22);
 assert.equal(events[0].outcome,"STRUCTURED_RESPONSE_INVALID");
 assert.equal(events[0].rejectedText,null);
 assert.equal(events[1].outcome,"validated");assert.equal(events[1].attempt,2);
 assert.ok(formats.every(s=>s.type==="object"&&s.additionalProperties===false));
 assert.ok(formats[0].properties.conclusion.properties.evidenceIds.items.enum.length>0);
 assert.equal(formats[0].properties.limitations.properties.evidenceIds.minItems,1);
 assert.ok(prompts[1].some(m=>m.content.includes("STRUCTURED_RESPONSE_INVALID")));
 assert.ok(!prompts[1].some(m=>m.content.includes('"foreign"')));
 assert.equal((await prepareIsap(source)).planSha256,p.planSha256);
});
test("ISAP stops after two structural failures without accepting or fabricating a draft",async()=>{
 const p=await prepareIsap(source),events=[];let calls=0,accepted=0;
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{
  providerId:"ollama",connectionId:"ollama-local",models:[{modelId:"fixture",executionLocation:"local",verifiedLocal:true}],
  adapter:{generate:async()=>{calls++;return {text:"not JSON"};}}
 }]});
 await assert.rejects(analyzeIsap(gateway,{source,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:p.planSha256,
  journal:{load:async()=>[],append:async()=>accepted++,recordAttempt:async e=>events.push(e)}}),{code:"STRUCTURED_RESPONSE_INVALID"});
 assert.equal(calls,2);assert.equal(accepted,0);assert.equal(events.length,2);
 assert.ok(events.every(e=>e.outcome==="STRUCTURED_RESPONSE_INVALID"&&e.rejectedText===null));
});
test("ISAP durable attempt files do not advance stage prefix",async()=>{
 const {openIsapJournal}=await import("../../gui/server/aiIsapJournal.mjs");
 const {mkdtemp,rm,readdir,readFile}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");const {join}=await import("node:path");
 const root=await mkdtemp(join(tmpdir(),"imas-attempt-"));const dir=join(root,"job");let j;
 try{
  const job={schemaVersion:"test"},hash=await hashJSON(job);
  j=await openIsapJournal(dir);assert.deepEqual(await j.load(hash,job),[]);
  await j.recordAttempt({jobSha256:hash,index:0,attempt:1,outcome:"ISAP_DRAFT_INVALID",rejectedText:"unverified"});
  await j.close();j=null;
  const files=(await readdir(dir)).filter(n=>n.startsWith("attempt-"));assert.equal(files.length,1);
  const {attemptSha256,...body}=JSON.parse(await readFile(join(dir,files[0]),"utf8"));
  assert.equal(attemptSha256,await hashJSON(body));
  j=await openIsapJournal(dir);assert.deepEqual(await j.load(hash,job),[]);
 }finally{await j?.close();await rm(root,{recursive:true,force:true});}
});

test("E1 semantic review quarantines wrong claims despite valid evidence IDs and retains the original draft",async()=>{
 const result=JSON.parse(JSON.stringify(simulateRun({},"collusion",0,0,true).result));
 const input={...source,result},plan=await prepareIsap(input);
 const claims={
  criteria:"Знаменателем являются исходные пороги.",
  weights:"Снижение ошибки M4 вызвано сглаживанием выбросов через проекцию.",
  detection:"Все нарушители выявлены мгновенно на такте 20.",
  events:"Последние изоляции зафиксированы в диапазоне 182–187.",
  residual:"В период атаки (шаги 20–181) получено 443 предложения.",
  ablation:"Удаление проекции или усечения увеличило RMSE до 0.0846.",
  errors_relative:"M4 показывает преимущество в большинстве тактов.",
  decisions:"M4 RMSE=0.1352.",
  synthesis:"M4 обеспечивает оптимальную точность."
 };
 const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{
  providerId:"ollama",connectionId:"ollama-local",models:[{modelId:"fixture",executionLocation:"local",verifiedLocal:true}],
  adapter:{generate:async({messages})=>{
   const d=JSON.parse(draft(JSON.parse(messages[1].content)));
   if(claims[d.blockId])d.conclusion.text=claims[d.blockId];
   return {text:JSON.stringify(d)};
  }}
 }]});
 const report=await analyzeIsap(gateway,{source:input,connectionId:"ollama-local",modelId:"fixture",expectedPlanSha256:plan.planSha256});
 for(const [id,content] of Object.entries(claims)){
  assert.equal(report.results.find(x=>x.blockId===id).draft.conclusion.text,content);
  assert.ok(!report.text.includes(content),id);
 }
 const audit=report.semanticReview;
 assert.equal(audit.excluded,9);
 assert.ok(audit.checks.every(c=>c.passed));
 for(const code of ["accuracy","detection","paired","exposure","events","ablation","methodology","projection"])assert.ok(audit.issues.some(i=>i.code===code),code);
 assert.match(report.text,/Научное заключение ISAP/);
 assert.match(report.text,/37–39/);
 assert.match(report.text,/20–200/);
 assert.match(report.text,/контрпримером к H5/);
 assert.match(report.text,/без проекции — 0,049477/);
 assert.equal(report.scientificAcceptance,false);
});
test("E1 cross-checks withhold conflicting propositions even with valid references",async()=>{
 const {reconcileE1}=await import("../../ai-gateway/analysis/isapReview.mjs");
 const p=await prepareIsap(source);
 const blocks=p.requests.slice(0,-1).map(x=>x.context.block);
 blocks.find(b=>b.id==="criteria").evidence[0].value.find(x=>x.id==="H5").value=123;
 blocks.find(b=>b.id==="confusion").evidence[0].value.tp=99;
 blocks.find(b=>b.id==="residual").evidence[0].value.attackTicks=0;
 blocks.find(b=>b.id==="ablation").evidence[0].value.metrics.find(x=>x.method==="full").rmse=1;
 const review=reconcileE1(source.result,blocks);
 for(const id of ["paired","detection","exposure","ablation"]){
  assert.equal(review.checks.find(c=>c.id===id).passed,false);
  assert.ok(!review.claims.some(c=>c.id===id));
 }
});
test("E1 distinguishes intermittent attack windows and an absence of detections",async()=>{
 const {reconcileE1}=await import("../../ai-gateway/analysis/isapReview.mjs");
 const result=JSON.parse(JSON.stringify(simulateRun({n_steps:30,attack_start_step:4,on_off_period:6,on_off_attack_steps:2,isolation_enabled:false},"on_off",0,0,true).result));
 const plan=await prepareIsap({...source,result});
 const review=reconcileE1(result,plan.requests.slice(0,-1).map(x=>x.context.block));
 assert.match(review.claims.find(c=>c.id==="exposure").statement,/с перерывами/);
 assert.equal(review.earliest,null);
 assert.doesNotMatch(review.claims.find(c=>c.id==="detection").statement,/Средняя задержка/);
});

test("Gemma and Nemotron use independent then adversarial review, with fail-closed verdicts and resume",async()=>{
 const p=await prepareIsap(source);
 const analyst="gemma4:e4b",critic="nemotron-3.5-bolt:e4b";
 const modelRevisions={[analyst]:"a".repeat(64),[critic]:"b".repeat(64)};
 const saved=[],contexts=[],models=[];
 const gateway={listModels:()=>Object.entries(modelRevisions).map(([modelId,modelRevision])=>({
  modelId,modelRevision,connectionId:"ollama-local",providerId:"ollama",verifiedLocal:true,executionLocation:"local"
 })),async generate({messages,modelId},opts){
  const c=JSON.parse(messages[1].content),d=JSON.parse(draft(c));
  models.push(modelId);contexts.push(c);
  if(c.block.id==="synthesis")d.conclusion.text="Спорное объяснение аналитика.";
  if(c.author){
   assert.deepEqual(opts.responseSchema.properties.verdicts.required,Object.keys(c.author));
   d.verdicts={observation0:"supported",interpretation:"insufficient",limitations:"supported",conclusion:"disputed"};
  }
  return {text:JSON.stringify(d)};
 }};
 const options={source,modelId:analyst,connectionId:"ollama-local",expectedPlanSha256:p.planSha256,
  peerReview:true,modelRevisions,journal:{load:async()=>saved.slice(),append:async entry=>saved.push(entry)}};
 await assert.rejects(analyzeIsap(gateway,{...options,modelId:critic}),{code:"ROLE_MODEL_NOT_QUALIFIED"});
 await assert.rejects(analyzeIsap(gateway,{...options,modelRevisions:{...modelRevisions,[analyst]:"c".repeat(64)}}),{code:"ROLE_MODEL_REVISION_CHANGED"});
 const a=await analyzeIsap(gateway,options);
 assert.deepEqual(models,[...Array(21).fill(analyst),critic,critic]);
 assert.ok(!JSON.stringify(contexts[21]).includes("Спорное объяснение"));
 assert.equal(contexts[22].author.conclusion.text,"Спорное объяснение аналитика.");
 assert.deepEqual(contexts[22].independent.conclusion,a.results[21].draft.conclusion);
 assert.ok(!a.text.includes("Спорное объяснение"));
 assert.equal(a.peerReview.decisions.filter(d=>d.included).length,2);
 assert.equal(a.scientificAcceptance,false);
 const resumed=await analyzeIsap(gateway,options);
 assert.equal(resumed.resumedBlocks,23);
 assert.equal(resumed.providerCallsThisRun,0);
 assert.equal(resumed.text,a.text);
 const broken=structuredClone(a.results.at(-1).draft);
 delete broken.verdicts.interpretation;
 assert.throws(()=>validateIsapDraft({context:contexts[22],blockId:broken.blockId,contextSha256:broken.contextSha256},JSON.stringify(broken)),{code:"ISAP_DRAFT_INVALID"});
});

test("E1 checks numeric references, detection, residual weights and rankings against real data",async()=>{
 const {reviewE1,reconcileE1}=await import("../../ai-gateway/analysis/isapReview.mjs");
 const result=JSON.parse(JSON.stringify(simulateRun({},"collusion",0,0,true).result));
 const p=await prepareIsap({...source,result});
 const rows=p.requests.map(r=>({blockId:r.blockId,evidence:r.context.block.evidence,draft:JSON.parse(draft({...r.context,contextSha256:r.contextSha256}))}));
 const review=reconcileE1(result,rows.slice(0,20));
 const set=(id,k,text)=>{const item=rows.find(b=>b.blockId===id).draft[k];item.text=text;return item;};
 const valid=set("ablation","limitations","Описание метода [ablation-1].");
 const valid2=set("synthesis","limitations","M3 имеет наименьшую RMSE.");
 const valid3=set("errors_relative","conclusion","M4 имеет меньшую ошибку в 87 тактах.");
 valid3.evidenceIds=["errors_relative-2"];
 const invalid=[
  set("decisions","conclusion","M4 демонстрирует наименьшую RMSE среди всех методов."),
  set("detection","interpretation","Первичная изоляция произошла в шаг 20."),
  set("residual","interpretation","После периода атаки вес равен 0."),
  set("phases","conclusion","Предложенное робастное решение минимизирует ошибку при атаке."),
  set("phases","interpretation","В фазе с низкой интенсивностью M3 имеет наименьшую RMSE."),
  set("errors_relative","interpretation","M3 имеет меньшую ошибку в 87 тактах."),
  set("ablation","interpretation","Без изменений [ablation-1], но RMSE = 8.99999.")
 ];
 rows.find(b=>b.blockId==="errors_relative").draft.interpretation.evidenceIds=["errors_relative-2"];
 const v=reviewE1(rows,review,result.configuration);
 assert.ok(v.audit.issues.some(i=>i.blockId==="errors_relative"&&i.code==="paired"));
 assert.ok(v.safe(valid)&&v.safe(valid2)&&v.safe(valid3));
 assert.ok(invalid.every(item=>!v.safe(item)));
});

import {verifyHypotheses,hypothesisConflict} from "../../ai-gateway/analysis/isapHypotheses.mjs";
import {scientificChecks} from "../../gui/src/trustScientific.js";
test("H1-H9 independent criteria, boundary equality and disagreement",async()=>{
 const plan=await prepareIsap(source);
 assert.deepEqual(plan.hypotheses.map(h=>h.id),Array.from({length:9},(_,i)=>"H"+(i+1)));
 assert.equal(plan.hypotheses[1].status,"missing_limit");
 assert.equal(plan.hypotheses[3].status,"met");
 assert.equal(plan.hypotheses[4].status,"counterexample");
 assert.equal(plan.hypotheses[6].status,"not_applicable");
 assert.equal(plan.hypotheses[7].status,"not_applicable");
 assert.equal(plan.hypotheses[8].status,"met");
 for(const claim of ["Невыполнимость других критериев (H1, H2, H3, H6, H7, H8)","H5 подтверждена","Н7 опровергнута","H4 не выполнена","Отсутствие оценки ключевых метрик H2 и H6"])
  assert.equal(hypothesisConflict(claim,plan.hypotheses),true,claim);
 assert.equal(hypothesisConflict("Невыполнимость оценки ряда гипотез H1, H3 ограничивает выводы.",plan.hypotheses),false);
 assert.equal(hypothesisConflict("H4 и H9 выполнены, а H5 даёт контрпример. H2 нельзя оценить без порога.",plan.hypotheses),false);
 const r=structuredClone(source.result);
 r.scientific.hypotheses.find(h=>h.id==="H2").value=1;
 assert.equal(verifyHypotheses(r,scientificChecks(r))[1].status,"conflict");
 delete r.scientific.hypotheses;
 const limits=r.scientific.criteria={min_auc:1,min_tpr:0.9,max_fpr:0,min_availability:1};
 const ref=scientificChecks(r,limits);
 assert.deepEqual(verifyHypotheses(r,ref).map(x=>x.status),["met","not_met","met","met","counterexample","met","not_applicable","not_applicable","met"]);
 ref[1].value=1;ref[1].status="met";ref[3].checked--;
 const rows=verifyHypotheses(r,ref);
 assert.equal(rows[1].status,"conflict");assert.equal(rows[3].status,"conflict");
 assert.equal(rows[1].value,0);
 r.scenario="on_off";
 assert.equal(verifyHypotheses(r,scientificChecks(r,limits))[6].status,"not_met");
});

test("public ISAP isolates cloud providers and enforces the approved source hash",async()=>{
 const p=await prepareIsap(source);
 for(const id of ["gemini","zai","gigachat"]){
  const gateway=createGateway({runtime:"local",reserve:async()=>true,connections:[{
   providerId:id,connectionId:id,models:[{modelId:"fixture",executionLocation:"cloud"}],
   adapter:{generate:async({messages})=>({text:draft(JSON.parse(messages[1].content))})}
  }]});
  const options={source,connectionId:id,modelId:"fixture",expectedPlanSha256:p.planSha256,externalConsent:true};
  await assert.rejects(analyzeIsap(gateway,options),{code:"PROXY_SOURCE_NOT_APPROVED"});
  const report=await analyzeIsap(gateway,{...options,approvedPublicSource:p.identity.sourceSha256});
  assert.equal(report.providerCalls,21);
  assert.deepEqual(report.hypotheses,p.hypotheses);
  assert.ok(report.text.includes("Независимая проверка H1–H9"));
 }
});
