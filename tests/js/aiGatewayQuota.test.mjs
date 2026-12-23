import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {openLocalQuota} from "../../ai-gateway/security/quotaLocal.mjs";
import {quotaConfig} from "../../ai-gateway/security/quota.mjs";
import {AiQuotaObject,workerQuota} from "../../ai-gateway/security/quotaWorker.mjs";
const limits={dailyCalls:3,minuteCalls:2,subjectDailyCalls:2,dailyOutputTokens:5};
const start=Date.UTC(2026,0,1);
const reserve=(q,subject="operator",maxOutputTokens=1)=>q.reserve({subject,maxOutputTokens});
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),"imas-quota-"));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return join(dir,"quota.sqlite");
}
test("quota configuration rejects invalid limits",()=>{
 assert.equal(quotaConfig().dailyCalls,50);
 for(const env of [{AI_GATEWAY_DAILY_CALLS:"0"},{AI_GATEWAY_DAILY_CALLS:"1001"},{AI_GATEWAY_MINUTE_CALLS:"21"},{AI_GATEWAY_DAILY_CALLS:"1.5"},{AI_GATEWAY_SUBJECT_DAILY_CALLS:"51"}])
   assert.throws(()=>quotaConfig(env),{code:"BAD_QUOTA_CONFIG"});
});
test("SQLite reservations survive restart; limits are atomic and reset at UTC windows",async t=>{
 const path=await fixture(t);let now=start;
 let q=openLocalQuota({path,limits,clock:()=>now});
 assert.equal(await reserve(q,"a",3),true);
 assert.equal(await reserve(q,"b",3),false); // rejected token cap must not consume call quota
 assert.equal(await reserve(q,"a",1),true);
 assert.equal(await reserve(q,"b",1),false); // global minute cap
 q.close();
 q=openLocalQuota({path,limits,clock:()=>now});
 try{
  assert.equal(await reserve(q,"b",1),false);
  now+=60000;
  assert.equal(await reserve(q,"a",1),false); // per subject
  assert.equal(await reserve(q,"b",1),true);
  assert.equal(await reserve(q,"c",0),false); // global day cap, even metadata
  now+=86400000;
  assert.equal(await reserve(q,"c",5),true);
  now-=1;
  await assert.rejects(reserve(q,"c",1),{code:"QUOTA_CLOCK_ROLLBACK"});
 }finally{q.close();}
});
test("local Ollama uses only the minute budget, even after other providers exhaust daily limits",async t=>{
 const path=await fixture(t);let now=start;
 const q=openLocalQuota({path,limits:{...limits,dailyCalls:1,subjectDailyCalls:1},clock:()=>now});
 const call=(connectionId,maxOutputTokens)=>q.reserve({subject:"operator",connectionId,maxOutputTokens});
 try{
  assert.equal(await call("ollama-local",0),true);
  assert.equal(await call("ollama-local",4096),true);
  assert.equal(await call("ollama-local",0),false);
  now+=60000;
  assert.equal(await call("ollama-cloud",5),true);
  assert.equal(await call("ollama-local",4096),true);
  now+=60000;
  for(const id of ["ollama-cloud","ollama-proxy","openrouter-default","openwebui-local",undefined])
   assert.equal(await call(id,0),false);
  assert.equal(await call("ollama-local",0),true);
  assert.equal(await call("ollama-local",4096),true);
  await assert.rejects(call("ollama-local",4097),{code:"BAD_RESERVATION"});
 }finally{q.close();}
});
test("concurrent processes share the same durable global SQLite budget",async t=>{
 const path=await fixture(t);
 const script=fileURLToPath(new URL("./fixtures/aiQuotaChild.mjs",import.meta.url));
 const q={dailyCalls:10,minuteCalls:20,subjectDailyCalls:10,dailyOutputTokens:100};
 const init=openLocalQuota({path,limits:q});init.close();
 const exec=promisify(execFile);
 const subjects=["a","b","c"];
 // Use an actual .mjs entry point, not -e: Node 24 test-runner environment
 // and platform-specific command-line parsing must not affect the child protocol.
 const env={...process.env};
 delete env.NODE_TEST_CONTEXT;
 const results=await Promise.allSettled(subjects.map(subject=>exec(process.execPath,[script,path,subject],{env,timeout:15000,windowsHide:true})));
 const counts=results.map((result,i)=>{
  assert.equal(result.status,"fulfilled",result.reason?.message);
  const stdout=result.value.stdout.trim();
  assert.match(stdout,/^(?:[0-9]|10)$/, "Unexpected child stdout for "+subjects[i]+": "+JSON.stringify(stdout)+"; stderr: "+result.value.stderr);
  return Number(stdout);
 });
 assert.equal(counts.reduce((sum,n)=>sum+n,0),10);
 // Check persistent state independently of the child output.
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const total=db.prepare("SELECT used FROM ai_quota WHERE kind='day-calls' AND scope='global' AND bucket=?").get(Math.floor(start/86400000));
  assert.equal(total?.used,10);
  const individual=db.prepare("SELECT scope,used FROM ai_quota WHERE kind='subject-calls' AND bucket=? ORDER BY scope").all(Math.floor(start/86400000));
  for(let i=0;i<subjects.length;i++)assert.equal(individual.find(row=>row.scope===subjects[i])?.used??0,counts[i]);
  assert.equal(db.prepare("SELECT used FROM ai_quota WHERE kind='day-output' AND scope='global' AND bucket=?").get(Math.floor(start/86400000))?.used,10);
 }finally{db.close();}
});
test("Durable Object adapter executes real SQL inside one transaction; singleton binding",async()=>{
 // Real SQLite, but the Cloudflare storage/binding interfaces are emulated.
 const db=new DatabaseSync(":memory:");let tx=0;
 const storage={sql:{exec:(statement,...args)=>({toArray:()=>db.prepare(statement).all(...args)})}};
 // Cloudflare executes sql.exec eagerly, including statements with no result rows.
 storage.sql.exec=(statement,...args)=>{const stmt=db.prepare(statement);const rows=/^SELECT/.test(statement)?stmt.all(...args):(stmt.run(...args),[]);return {toArray:()=>rows};};
 storage.transactionSync=fn=>{tx++;db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}};
 const obj=new AiQuotaObject({storage},{AI_GATEWAY_DAILY_CALLS:"1"});
 const env={AI_QUOTA:{idFromName:name=>{assert.equal(name,"imas-ai-global-v1");return name;},get:()=>({fetch:(url,init)=>obj.fetch(new Request(url,init))})}};
 try{
  const r=workerQuota(env);
  assert.equal(await r({subject:"a",maxOutputTokens:1}),true);
  assert.equal(await r({subject:"b",maxOutputTokens:1}),false);
  assert.equal(tx,2);
  assert.throws(()=>workerQuota({}),{code:"QUOTA_UNAVAILABLE"});
 }finally{db.close();}
});
