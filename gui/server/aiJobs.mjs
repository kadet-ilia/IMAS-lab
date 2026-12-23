import {DatabaseSync} from "node:sqlite";
import {mkdirSync,lstatSync,readFileSync,unlinkSync} from "node:fs";
import {join} from "node:path";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
import {reviewVersion} from "../../ai-gateway/analysis/isapReview.mjs";
import {openIsapJournal} from "./aiIsapJournal.mjs";
import {prepareIsap,analyzeIsap} from "../../ai-gateway/analysis/isap.mjs";
import {cloudIds} from "./aiCloud.mjs";
import {approvedProxySource} from "./aiProxyPolicy.mjs";
import {buildRolePlan} from "../../ai-gateway/analysis/rolePlan.mjs";
import {verifyPair,reviewer,peerStages} from "../../ai-gateway/analysis/isapPeer.mjs";
import {executeIsap} from "./aiIsapExecutor.mjs";
import {discoverLocalCatalog} from "./aiLocalCatalog.mjs";

const fail=code=>{throw new GatewayError(code);};
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const modelId=x=>typeof x==="string"&&/^[A-Za-z0-9._:/-]{1,200}$/.test(x);
const localIds=["ollama-local","openwebui-local"];
function ownerAlive(pid){
 try{process.kill(pid,0);return true;}catch(error){return error.code!=="ESRCH";}
}

export function createAiJobs({env,root,execute=executeIsap,discover=discoverLocalCatalog,cloudToken=()=>null}){
 mkdirSync(root,{recursive:true,mode:0o700});
 if(!lstatSync(root).isDirectory())fail("ISAP_CHECKPOINT_INVALID");
 const database=join(root,"jobs.sqlite");
 try{if(!lstatSync(database).isFile())fail("ISAP_CHECKPOINT_INVALID");}catch(e){if(e.code!=="ENOENT")throw e;}
 const db=new DatabaseSync(database);
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, experiment TEXT NOT NULL, run_id TEXT NOT NULL, source TEXT NOT NULL, options TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'paused', owner INTEGER, stale_owner INTEGER,
  completed INTEGER NOT NULL DEFAULT 0, planned INTEGER NOT NULL,
  stage TEXT, error TEXT, report TEXT, reserved INTEGER NOT NULL DEFAULT 0
 );`);
 const active=new Map();
 let closing=false;
 const row=id=>{if(!sha(id))fail("BAD_JOB_ID");const r=db.prepare("SELECT * FROM jobs WHERE id=?").get(id);if(!r)fail("JOB_NOT_FOUND");return r;};
 const update=db.prepare("UPDATE jobs SET completed=?,stage=? WHERE id=? AND owner=?");
 const view=r=>({id:r.id,experiment:r.experiment,runId:r.run_id,state:r.state,completed:r.completed,planned:r.planned,stage:r.stage,error:r.error,reserved:r.reserved});
 function status(id){
  let r=row(id);
  if(r.owner&&!ownerAlive(r.owner)){
   db.prepare("UPDATE jobs SET state=CASE WHEN state='cancelling' THEN 'cancelled' ELSE 'paused' END,stale_owner=owner,owner=NULL WHERE id=? AND owner=?").run(id,r.owner);
   r=row(id);
  }
  return view(r);
 }
 function approvedPublic(hash){
  return (env.AI_GATEWAY_COMPANION_PUBLIC_SHA256??"").split(",").map(s=>s.trim()).includes(hash);
 }
 async function planRequest(body){
  if(!body||typeof body!=="object"||Object.keys(body).some(k=>!["source","sourceSha256","connectionId","modelId","budget","externalConsent","roleReview","peerReview"].includes(k))||!sha(body.sourceSha256))fail("BAD_REQUEST");
  const {peerReview=false}=body;
  if(typeof peerReview!=="boolean")fail("BAD_REQUEST");
  const {source,connectionId,modelId:id,budget,externalConsent=false,roleReview}=body;
  const cloud=["openrouter-default","ollama-cloud","ollama-proxy",...cloudIds].includes(connectionId);
  if(!localIds.includes(connectionId)&&!cloud||!modelId(id)||typeof externalConsent!=="boolean"||
    !budget||Object.keys(budget).some(k=>!["maxBytes","maxOutputTokens","maxCalls"].includes(k))||
    !Number.isSafeInteger(budget.maxOutputTokens)||budget.maxOutputTokens<1||budget.maxOutputTokens>4096||
    !Number.isSafeInteger(budget.maxCalls)||budget.maxCalls<1||budget.maxCalls>512)fail("BAD_REQUEST");
  if(!source||!modelId(source.runId)||Object.keys(source).some(k=>!["experiment","runId","sourceCommit","result"].includes(k)))fail("INVALID_SOURCE_IDENTITY");
  const rolePlan=roleReview?await buildRolePlan(roleReview):null;
  if(rolePlan&&(cloud||rolePlan.roles.some(role=>role.connectionId!==connectionId||!role.localOnlyTransportVerified)))fail("ROLE_MODEL_NOT_QUALIFIED");
  const plan=await prepareIsap(source,{maxBytes:budget.maxBytes});
  if(body.sourceSha256!==plan.identity.sourceSha256)fail("PACKET_HASH_MISMATCH");
  if(peerReview)verifyPair(plan,connectionId,id,rolePlan);
  const calls=plan.requests.length+(peerReview?peerStages.length:rolePlan?5:0);
  if(calls*2>budget.maxCalls)fail("JOB_BUDGET_TOO_LOW");
  if(cloud&&(!externalConsent||!(connectionId==="ollama-proxy"?approvedProxySource(env,plan.identity.sourceSha256):approvedPublic(plan.identity.sourceSha256))))fail("PROXY_SOURCE_NOT_APPROVED");
  let modelRevisions;
  if(rolePlan||peerReview){
   const {models}=await discover({env});
   modelRevisions=Object.fromEntries([...new Set([id,...(peerReview?[reviewer]:rolePlan.roles.map(role=>role.modelId))])].map(modelId=>{
    const model=models.find(m=>m.connectionId===connectionId&&m.modelId===modelId&&m.verifiedLocal&&m.eligible);
    if(!sha(model?.modelRevision))fail("ROLE_MODEL_REVISION_UNAVAILABLE");
    return [modelId,model.modelRevision];
   }));
  }
  const options={connectionId,modelId:id,budget,expectedPlanSha256:plan.planSha256,...(peerReview?{peerReview,modelRevisions}:{}),
   ...(rolePlan?{rolePlan,modelRevisions}:{}),...(cloud?{externalConsent:true,freeOnly:connectionId==="openrouter-default",approvedPublicSource:plan.identity.sourceSha256}:{})};
  return {source,options,planned:calls,sourceSha256:plan.identity.sourceSha256};
 }
 async function create(body){
  const {source,options,planned,sourceSha256}=await planRequest(body);
  const id=await hashJSON({sourceSha256,options});
  const inserted=db.prepare("INSERT OR IGNORE INTO jobs(id,experiment,run_id,source,options,planned) VALUES(?,?,?,?,?,?)")
   .run(id,source.experiment,source.runId,JSON.stringify(source),JSON.stringify(options),planned);
  return {job:status(id),created:inserted.changes===1};
 }
 function resume(id){
  const state=status(id).state;
  if(state==="running"||state==="completed")return status(id);
  if(state!=="paused"&&state!=="failed")fail("JOB_CANNOT_RESUME");
  if(env.AI_GATEWAY_ENABLED!=="true"||env.AI_GATEWAY_LOCAL_ANALYSIS_ENABLED!=="true")fail("LOCAL_ANALYSIS_DISABLED");
  if(active.size)fail("OPERATOR_BUSY");
  const r=row(id),options=JSON.parse(r.options);
  const proxy=options.connectionId==="ollama-proxy";
  const token=options.externalConsent?(cloudIds.includes(options.connectionId)?env[options.connectionId.toUpperCase()+"_API_KEY"]:proxy?null:cloudToken(options.connectionId)):null;
  if(options.externalConsent&&(proxy?!approvedProxySource(env,options.approvedPublicSource):!token||!approvedPublic(options.approvedPublicSource)))fail("PROXY_SOURCE_NOT_APPROVED");
  const claimed=db.prepare("UPDATE jobs SET state='running',owner=?,error=NULL WHERE id=? AND owner IS NULL AND state IN ('paused','failed')").run(process.pid,id);
  if(!claimed.changes)return status(id);
  const controller=new AbortController();
  active.set(id,controller);
  const checkpointPath=join(root,id);
  const finish=db.prepare("UPDATE jobs SET state=?,owner=NULL,stale_owner=NULL,error=?,report=? WHERE id=? AND owner=?");
  void (async()=>{
   try{
    const source=JSON.parse(r.source);
    const plan=await prepareIsap(source,{maxBytes:options.budget.maxBytes});
    if(await hashJSON({sourceSha256:plan.identity.sourceSha256,options})!==id)fail("ISAP_CHECKPOINT_MISMATCH");
    if(r.stale_owner&&!ownerAlive(r.stale_owner)){
     const lock=join(checkpointPath,"owner.lock");
     try{
      if(lstatSync(lock).isFile()&&JSON.parse(readFileSync(lock,"utf8")).pid===r.stale_owner)unlinkSync(lock);
     }catch(e){if(e.code!=="ENOENT")throw e;}
    }
    const report=await execute({env:{...env},checkpointPath,source,subject:"isap-operator",
     ...options,maxBytes:options.budget.maxBytes,maxOutputTokens:options.budget.maxOutputTokens,
     cloudToken:token,signal:controller.signal,reserveAttempt:()=>{
      const reserved=db.prepare("UPDATE jobs SET reserved=reserved+2 WHERE id=? AND owner=? AND reserved+2<=?").run(id,process.pid,options.budget.maxCalls);
      if(!reserved.changes)fail("JOB_BUDGET_EXHAUSTED");
     },onProgress:progress=>{
      if(progress.event==="checkpoint"||progress.event==="resume"||progress.event==="stage_started"){
       update.run(progress.completed??progress.index,progress.blockId??null,id,process.pid);
      }
     }});
    const action=row(id).state;
    if(action==="cancelling")finish.run("cancelled",null,null,id,process.pid);
    else finish.run("completed",null,JSON.stringify(report),id,process.pid);
   }catch(error){
    const action=row(id).state;
    const code=typeof error.code==="string"&&/^[A-Z_]{1,80}$/.test(error.code)?error.code:"ISAP_FAILED";
    finish.run(action==="cancelling"?"cancelled":action==="pausing"?"paused":"failed",
     action==="cancelling"||action==="pausing"?null:code,null,id,process.pid);
   }finally{active.delete(id);if(closing&&!active.size)db.close();}
  })();
  return status(id);
 }
 function stop(id,cancel){
  const r=row(id);
  if(r.state==="completed"||r.state==="cancelled")return status(id);
  if(!r.owner){
   if(cancel)db.prepare("UPDATE jobs SET state='cancelled' WHERE id=? AND owner IS NULL").run(id);
   return status(id);
  }
  const controller=active.get(id);
  if(!controller)fail("OPERATOR_BUSY");
  if(r.state!=="cancelling")db.prepare("UPDATE jobs SET state=? WHERE id=? AND owner=?").run(cancel?"cancelling":"pausing",id,process.pid);
  controller.abort();
  return status(id);
 }
 // A finished job remains immutable. For a compatible E1 plan, refresh only
 // the deterministic review when its rules change, never dispatch a model.
 async function reviewedReport(id){
  const r=row(id);
  if(!r.report)fail("JOB_REPORT_PENDING");
  const original=JSON.parse(r.report);
  if(!original.hypotheses||original.semanticReview?.version===reviewVersion)return original;
  const {reportSha256,...body}=original;
  if(await hashJSON(body)!==reportSha256)fail("ISAP_CHECKPOINT_INVALID");
  const source=JSON.parse(r.source),options=JSON.parse(r.options);
  const {maxBytes,maxOutputTokens}=options.budget;
  const plan=await prepareIsap(source,{maxBytes});
  if(plan.planSha256!==original.planSha256)return original;
  const journal=await openIsapJournal(join(root,id));
  try{
   const checked=await analyzeIsap(null,{...options,source,maxBytes,maxOutputTokens,journal,
    openGateway(){fail("ISAP_CHECKPOINT_INVALID");}});
   if(checked.providerCallsThisRun!==0||await hashJSON(checked.results)!==await hashJSON(original.results))fail("ISAP_CHECKPOINT_INVALID");
   const {reportSha256:reviewSha256,...data}=checked;
   data.reverification={generatedReportSha256:reportSha256,reviewSha256,providerCalls:0,resumedBlocks:checked.resumedBlocks};
   return {...data,reportSha256:await hashJSON(data)};
  }finally{await journal.close();}
 }
 return {
  create,status,resume,stop,reviewedReport,
  list:()=>db.prepare("SELECT id FROM jobs ORDER BY rowid DESC LIMIT 100").all().map(({id})=>status(id)),
  report:id=>{const report=row(id).report;if(!report)fail("JOB_REPORT_PENDING");return JSON.parse(report);},
  close(){
   if(closing)return;
   closing=true;
   if(!active.size)db.close();
   else for(const id of active.keys())stop(id,false);
  },
 };
}
