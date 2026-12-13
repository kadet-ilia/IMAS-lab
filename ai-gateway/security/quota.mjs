import {GatewayError,LIMITS} from "../core/gateway.mjs";

export const DEFAULT_QUOTAS=Object.freeze({dailyCalls:50,minuteCalls:20,subjectDailyCalls:50,dailyOutputTokens:204800});
const validInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validateQuotas(q){
  if(!q||!validInt(q.dailyCalls,1,1000)||!validInt(q.minuteCalls,1,20)||
    !validInt(q.subjectDailyCalls,1,q.dailyCalls)||!validInt(q.dailyOutputTokens,1,1000*LIMITS.outputTokens))
    throw new GatewayError("BAD_QUOTA_CONFIG");
  return Object.freeze({...q});
}
export function quotaConfig(env={}){
  const read=(key,d)=>env[key]===undefined?d:(typeof env[key]==="string"&&/^[1-9][0-9]{0,8}$/.test(env[key])?Number(env[key]):NaN);
  const dailyCalls=read("AI_GATEWAY_DAILY_CALLS",DEFAULT_QUOTAS.dailyCalls);
  return validateQuotas({dailyCalls,minuteCalls:read("AI_GATEWAY_MINUTE_CALLS",20),
    subjectDailyCalls:read("AI_GATEWAY_SUBJECT_DAILY_CALLS",dailyCalls),
    dailyOutputTokens:read("AI_GATEWAY_DAILY_OUTPUT_TOKENS",dailyCalls*LIMITS.outputTokens)});
}
export const QUOTA_SCHEMA=[
  "CREATE TABLE IF NOT EXISTS ai_quota (kind TEXT NOT NULL, scope TEXT NOT NULL, bucket INTEGER NOT NULL, used INTEGER NOT NULL CHECK(used>=0), PRIMARY KEY(kind,scope,bucket))",
  "CREATE TABLE IF NOT EXISTS ai_quota_clock (id INTEGER PRIMARY KEY CHECK(id=1), last_ms INTEGER NOT NULL)"
];

// Must execute entirely in a single synchronous, durable write transaction.
// query(sql,...parameters) returns an array; exec(sql,...parameters) executes a statement.
export function reserveTransaction(store, request, limits, now, {minuteOnly=false}={}){
  const q=validateQuotas(limits);
  if(!request||typeof request.subject!=="string"||!request.subject||request.subject.length>200||
    !validInt(request.maxOutputTokens,0,LIMITS.outputTokens)||!validInt(now,0,Number.MAX_SAFE_INTEGER))
    throw new GatewayError("BAD_RESERVATION");
  const old=store.query("SELECT last_ms FROM ai_quota_clock WHERE id=1")[0];
  if(old&&now<old.last_ms)throw new GatewayError("QUOTA_CLOCK_ROLLBACK");
  const day=Math.floor(now/86400000),minute=Math.floor(now/60000);
  const rows=[
    ["minute-calls","global",minute,1,q.minuteCalls]
  ];
  if(!minuteOnly)rows.push(
    ["day-calls","global",day,1,q.dailyCalls],
    ["subject-calls",request.subject,day,1,q.subjectDailyCalls],
    ["day-output","global",day,request.maxOutputTokens,q.dailyOutputTokens]
  );
  for(const [kind,scope,bucket,delta,cap] of rows){
    const used=store.query("SELECT used FROM ai_quota WHERE kind=? AND scope=? AND bucket=?",kind,scope,bucket)[0]?.used??0;
    if(!validInt(used,0,Number.MAX_SAFE_INTEGER))throw new GatewayError("QUOTA_CORRUPT");
    if(used+delta>cap)return false;
  }
  for(const [kind,scope,bucket,delta] of rows){
    store.exec("INSERT INTO ai_quota(kind,scope,bucket,used) VALUES(?,?,?,?) ON CONFLICT(kind,scope,bucket) DO UPDATE SET used=used+excluded.used",kind,scope,bucket,delta);
  }
  store.exec("INSERT INTO ai_quota_clock(id,last_ms) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_ms=excluded.last_ms",now);
  store.exec("DELETE FROM ai_quota WHERE (kind='minute-calls' AND bucket<?) OR (kind!='minute-calls' AND bucket<?)",minute,day);
  return true;
}
