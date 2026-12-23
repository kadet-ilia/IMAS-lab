import {hashJSON} from "../../../ai-gateway/analysis/canonical.mjs";
const DB="imas-ai-archive-v1",STORE="reports",LIMIT=100,TOTAL_BYTES=64*1024*1024;
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export async function verifyArchiveRecord(record){
 if(!record||record.schemaVersion!=="imas-ai-archive-v1"||!sha(record.recordSha256)||typeof record.id!=="string"||!/^[a-f0-9-]{36}$/i.test(record.id)||!(record.dataClass==="LOCAL_ONLY"||record.dataClass==="PUBLIC"&&record.connectionId==="openwebui-local"&&record.externalConsent===true&&["local","unknown"].includes(record.executionLocation)&&record.transportSecurity==="plaintext"&&record.sourceApproval==="operator_launch"||record.dataClass==="PUBLIC"&&["ollama-proxy","ollama-cloud","openrouter-default","gemini","zai","gigachat"].includes(record.connectionId)&&record.externalConsent===true&&record.executionLocation==="cloud"&&["server_sha256_allowlist","operator_launch"].includes(record.sourceApproval))||!/^E[1-7]$/.test(record.experiment)||typeof record.createdAt!=="string"||!Number.isFinite(Date.parse(record.createdAt))||typeof record.modelId!=="string"||typeof record.connectionId!=="string"||!record.report?.coverage||record.report?.schemaVersion!=="imas-narrative-report-v1"||record.report.status!=="evidence_checked_scoped"||record.report.scientificAcceptance!==false||record.report.operationalApproval!==false||!sha(record.report.packetSha256)||!sha(record.report.contextSha256)||!sha(record.report.sourceSha256)||typeof record.report.text!=="string"||!Array.isArray(record.report.facts)||!Array.isArray(record.report.highlights))throw Error("ARCHIVE_INVALID");
 const {recordSha256,...body}=record;if(await hashJSON(body)!==recordSha256)throw Error("ARCHIVE_HASH_MISMATCH");
 return record;
}
const open=()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id"});
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error("ARCHIVE_UNAVAILABLE"));req.onblocked=()=>reject(Error("ARCHIVE_UNAVAILABLE"));
});
async function transact(mode,operation){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
  let result,reason;
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(reason??Error("ARCHIVE_UNAVAILABLE"));tx.onabort=()=>reject(reason??Error("ARCHIVE_UNAVAILABLE"));
  const abort=code=>{reason=Error(code);tx.abort();};
  try{operation(store,v=>{result=v;},abort);}catch{abort("ARCHIVE_UNAVAILABLE");}
 });}finally{db.close();}
}
export async function saveArchive(record){
 await verifyArchiveRecord(record);
 if(new TextEncoder().encode(JSON.stringify(record)).length>8*1024*1024)throw Error("ARCHIVE_TOO_LARGE");
 await transact("readwrite",(store,done,abort)=>{
  let count=0,total=new TextEncoder().encode(JSON.stringify(record)).length;
  const cursor=store.openCursor();
  cursor.onsuccess=()=>{
   const c=cursor.result;
   if(c){count++;total+=new TextEncoder().encode(JSON.stringify(c.value)).length;if(count>=LIMIT||total>TOTAL_BYTES){abort("ARCHIVE_FULL");return;}c.continue();return;}
   if(total>TOTAL_BYTES){abort("ARCHIVE_FULL");return;}
   const add=store.add(record);add.onsuccess=()=>done(record.id);
  };
 });
 return record.id;
}
export async function listArchive(){
 const rows=await transact("readonly",(store,done)=>{const req=store.getAll();req.onsuccess=()=>done(req.result);});
 const records=[],invalidIds=[];
 for(const row of rows){try{records.push(await verifyArchiveRecord(row));}catch{invalidIds.push(String(row?.id??""));}}
 return {records:records.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),invalidIds};
}
export function deleteArchive(id){return transact("readwrite",(store,done)=>{const req=store.delete(id);req.onsuccess=()=>done(true);});}
export function compareArchives(a,b){
 if(!a||!b||a.id===b.id||a.report.packetSha256!==b.report.packetSha256||a.report.contextSha256!==b.report.contextSha256)throw Error("INCOMPARABLE_REPORTS");
 const A=new Set(a.report.highlights.map(h=>h.evidenceId)),B=new Set(b.report.highlights.map(h=>h.evidenceId)),common=[...A].filter(x=>B.has(x)),union=new Set([...A,...B]);
 return {common,onlyA:[...A].filter(x=>!B.has(x)),onlyB:[...B].filter(x=>!A.has(x)),jaccard:union.size?common.length/union.size:null,elapsedA:a.elapsedMs,elapsedB:b.elapsedMs,usageA:a.usage,usageB:b.usage};
}
