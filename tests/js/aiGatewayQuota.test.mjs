import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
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
test("concurrent processes share the same durable global SQLite budget",async t=>{
 const path=await fixture(t);
 const moduleUrl=new URL("../../ai-gateway/security/quotaLocal.mjs",import.meta.url).href;
 const q={dailyCalls:10,minuteCalls:20,subjectDailyCalls:10,dailyOutputTokens:100};
 const init=openLocalQuota({path,limits:q});init.close();
 const script="import {openLocalQuota} from "+JSON.stringify(moduleUrl)+";const q=openLocalQuota({path:process.argv[1],limits:"+JSON.stringify(q)+",clock:()=>"+start+"});let n=0;for(let i=0;i<10;i++){if(await q.reserve({subject:process.argv[2],maxOutputTokens:1}))n++;}q.close();console.log(n);";
 const exec=promisify(execFile);
 const results=await Promise.all(["a","b","c"].map(s=>exec(process.execPath,["--input-type=module","-e",script,path,s])));
 assert.equal(results.reduce((n,r)=>n+Number(r.stdout.trim()),0),10);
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
