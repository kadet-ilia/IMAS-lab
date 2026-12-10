// Explicit operator CLI. No user prompts, source files, provider URLs or secret values in reports.
import {mkdir,open,writeFile} from "node:fs/promises";
import {resolve,dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {loadLocalSecrets} from "./aiSecrets.mjs";
import {localTimeoutConfig} from "./aiLocalRuntime.mjs";
import {benchmarkModelIds,runLocalBenchmark} from "./aiBenchmarkRuntime.mjs";
import {benchmarkPlan,benchmarkSuiteSha256} from "../../ai-gateway/analysis/localBenchmark.mjs";
import {GatewayError,GATEWAY_VERSION} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const fail=code=>{throw new GatewayError(code);};
function parse(args){
 const [action,connectionId,selector,...rest]=args;
 if(!["--plan","--run"].includes(action)||!selector)fail("BAD_BENCHMARK_ARGUMENTS");
 let repeat=2,maxOutputTokens=2048,allowHttpSynthetic=false;const seen=new Set();
 for(let i=0;i<rest.length;i++){
  const arg=rest[i];if(seen.has(arg))fail("BAD_BENCHMARK_ARGUMENTS");seen.add(arg);
  if(arg==="--allow-http-synthetic")allowHttpSynthetic=true;
  else if(arg==="--repeat"||arg==="--tokens"){
   const raw=rest[++i];if(!/^[1-9][0-9]*$/.test(raw??""))fail("BAD_BENCHMARK_ARGUMENTS");
   if(arg==="--repeat")repeat=Number(raw);else maxOutputTokens=Number(raw);
  }else fail("BAD_BENCHMARK_ARGUMENTS");
 }
 return {action,connectionId,selector,repeat,maxOutputTokens,allowHttpSynthetic};
}
let journal;const controller=new AbortController();
const cancel=()=>controller.abort();
process.once("SIGINT",cancel);process.once("SIGTERM",cancel);
try{
 const args=parse(process.argv.slice(2)),env=loadLocalSecrets(),allowed=benchmarkModelIds(env,args.connectionId);
 const models=args.selector==="--all"?allowed:[args.selector];
 if(models.some(m=>!allowed.includes(m)))fail("MODEL_NOT_REGISTERED");
 const plan=benchmarkPlan({...args,models});
 const timeoutMs=localTimeoutConfig(env);
 const suiteSha256=await benchmarkSuiteSha256();
 const transport=args.connectionId==="openwebui-local"&&String(env.AI_GATEWAY_OPENWEBUI_ORIGIN).startsWith("http:")?"plaintext":"local_or_tls";
 const overview={schemaVersion:plan.schemaVersion,connectionId:plan.connectionId,models,repeat:plan.repeat,caseCount:plan.trials.length/(models.length*plan.repeat),trialCount:plan.trials.length,maxGatewayCalls:plan.maxGatewayCalls,maxReservedOutputTokens:plan.maxReservedOutputTokens,timeoutMs,suiteSha256,transport,allowHttpSynthetic:args.allowHttpSynthetic,scientificAcceptance:false};
 console.log(JSON.stringify(overview,null,2));
 if(args.action==="--run"){
  if(env.AI_GATEWAY_LIVE_CHECK!=="true")fail("LIVE_CHECK_DISABLED");
  if(transport==="plaintext"&&!args.allowHttpSynthetic)fail("BENCHMARK_HTTP_CONSENT_REQUIRED");
  const dir=resolve(root,"results");await mkdir(dir,{recursive:true});
  const id=randomUUID(),stem=join(dir,"ai-benchmark-"+id);
  let commit=null;try{commit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();if(!/^[a-f0-9]{40}$/.test(commit))commit=null;}catch{}
  const metadata={...overview,id,sourceCommit:commit,nodeVersion:process.version,gatewayVersion:GATEWAY_VERSION,startedAt:new Date().toISOString()};
  journal=await open(stem+".jsonl","wx",0o600);
  const append=async x=>{await journal.write(JSON.stringify(x)+"\n");await journal.sync();};
  await append({type:"plan",metadata,plan});
  const result=await runLocalBenchmark({env,plan,allowHttpSynthetic:args.allowHttpSynthetic,signal:controller.signal,onRow:async row=>{await append({type:"trial",row});console.log(JSON.stringify(row));}});
  const report={metadata,plan,...result,finishedAt:new Date().toISOString(),limitations:["Fixed synthetic tasks, not scientific qualification","No separation of cold/warm model loading or server caching","Operator attestation is not independent proof of local execution","Role candidates require manual review; no automatic role assignment"]};
  report.reportSha256=await hashJSON(report);
  await append({type:"summary",completed:result.completed,stopCode:result.stopCode,summary:result.summary,reportSha256:report.reportSha256});
  await writeFile(stem+".json",JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify({report:stem+".json",journal:stem+".jsonl",completed:result.completed,stopCode:result.stopCode,summary:result.summary},null,2));
  if(!result.completed||result.summary.models.some(m=>m.passed!==m.expected))process.exitCode=1;
 }
}catch(e){console.error("Benchmark:",e instanceof GatewayError?e.code:"BENCHMARK_FAILED");process.exitCode=1;}
finally{await journal?.close();process.removeListener("SIGINT",cancel);process.removeListener("SIGTERM",cancel);}
