import {digest} from "./storage.js";
import {STUDY_VERSION,validateStudy,studyPlan} from "./extendedStudies.js";
const DB="imas-e2-research-v1",STORE="series",RECORDS="records-v2",FORMAT="append-v2",CATALOG="completed-batches-v1";
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,3);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE);if(!db.objectStoreNames.contains(RECORDS))db.createObjectStore(RECORDS);if(!db.objectStoreNames.contains(CATALOG))db.createObjectStore(CATALOG);};r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>db.close();resolve(db);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Хранилище заблокировано другой вкладкой"));});}
const range=key=>IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]);
async function transaction(mode,action){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=db.transaction([STORE,RECORDS,CATALOG],mode),s=t.objectStore(STORE),r=t.objectStore(RECORDS);
  let result,reason;const fail=e=>{reason=e;try{t.abort();}catch{}};
  t.oncomplete=()=>resolve(result);t.onerror=()=>reject(reason||t.error||Error("Ошибка хранилища"));t.onabort=()=>reject(reason||t.error||Error("Транзакция прервана"));
  try{action(s,r,v=>{result=v;},fail,t.objectStore(CATALOG));}catch(e){fail(e);}
 });}finally{db.close();}
}
// Result/telemetry contracts change checkpoint identity; do not silently resume incompatible series.
export async function studyKey(mode,c){return digest(JSON.stringify(mode==="mcExtended"?[STUDY_VERSION,mode,c,"mc-p1-1"]:mode==="robustness"?[STUDY_VERSION,mode,c,c.stress==="compoundP2"?"robustness-p2-1":"robustness-p1-1"]:mode==="optimization"?[STUDY_VERSION,mode,c,c.experiment==="jointP2"?"optimization-p2-1":"optimization-p1-1"]:mode==="dynamics"?[STUDY_VERSION,mode,c,c.experiment==="scenarioP2"?"e2-dynamics-p2-1":"e2-dynamics-p0-2","e2-a4-integrity-1","gate-actions-1","legacy-window-stage-1"]:mode==="queue"?[STUDY_VERSION,mode,c,"queue-p0-2","queue-p1-1","queue-telemetry-2",c.queueExperiment==="scientificStressP2"?"queue-p2-stress-1":c.queueExperiment==="scientificIngressP2"?"queue-p2-ingress-1":c.queueExperiment==="scientificCapacityP2"?"queue-p2-capacity-1":c.queueExperiment==="scientificFullP2"?"queue-p2bc-1":c.queueExperiment==="scientificP2"?"queue-p2a-2":null]:mode==="sensitivity"?[STUDY_VERSION,mode,c,["globalP2","dependentP2","factorialP2","scenarioP2"].includes(c.experiment)?"sensitivity-p2-1":"sensitivity-p1-1"]:[STUDY_VERSION,mode,c]));}
const hashRecord=(key,index,payload)=>digest(JSON.stringify([key,index,payload]));
const bytes=s=>new TextEncoder().encode(s).length;
async function encode(key,start,records){
 return Promise.all(records.map(async(record,i)=>{const index=start+i,payload=JSON.stringify(record);return {index,payload,hash:await hashRecord(key,index,payload),bytes:bytes(payload)};}));
}
function manifest(d){return d?.format===FORMAT&&Number.isSafeInteger(d.count)&&d.count>=0&&Number.isSafeInteger(d.payloadBytes)&&d.payloadBytes>=0;}
function invalid(){return Error("Нарушена целостность контрольной точки");}
async function snapshot(key){
 return transaction("readonly",(s,r,done)=>{const a=s.get(key),b=r.getAll(range(key)),k=r.getAllKeys(range(key));let pending=3;const finish=()=>{if(--pending===0)done({meta:a.result,items:b.result,keys:k.result});};a.onsuccess=b.onsuccess=k.onsuccess=finish;});
}
async function decode(key,data){
 const {meta,items,keys}=data;
 if(!meta){if(items.length)throw invalid();return null;}
 if(meta.format!==FORMAT){
  if(items.length||typeof meta.payload!=="string"||await digest(meta.payload)!==meta.hash)throw invalid();
  const a=JSON.parse(meta.payload);if(!Array.isArray(a))throw invalid();return a;
 }
 if(!manifest(meta)||items.length!==meta.count||keys.length!==meta.count)throw invalid();
 let total=0;const out=[];
 // Verify in bounded blocks rather than allocating one promise per large record.
 for(let start=0;start<items.length;start+=16){
  const block=items.slice(start,start+16);
  const a=await Promise.all(block.map(async(v,j)=>{const i=start+j;if(keys[i][0]!==key||keys[i][1]!==i||v.index!==i||typeof v.payload!=="string"||bytes(v.payload)!==v.bytes||await hashRecord(key,i,v.payload)!==v.hash)throw invalid();return JSON.parse(v.payload);}));
  for(const v of block)total+=v.bytes;out.push(...a);
 }
 if(total!==meta.payloadBytes)throw invalid();return out;
}
// Prepare hashes before opening the read/write transaction. Count comparison,
// record inserts and manifest update are one atomic transaction across stores.
async function commit(key,start,items,legacyHash=null){
 return transaction("readwrite",(s,r,done,fail)=>{
  const req=s.get(key);req.onsuccess=()=>{try{
   const d=req.result,migrating=legacyHash!==null;
   if(migrating){if(!d||d.format===FORMAT||d.hash!==legacyHash)throw Error("Контрольная точка изменена другой вкладкой; запустите серию заново");}
   else if(d?(!manifest(d)||d.count!==start):start!==0)throw Error("Контрольная точка изменена другой вкладкой; запустите серию заново");
   if(migrating||!d){const check=r.count(range(key));check.onsuccess=()=>{try{if(check.result!==0)throw invalid();store();}catch(e){fail(e);}};}else store();
   function store(){for(const v of items)r.add(v,[key,v.index]);const payloadBytes=(migrating||!d?0:d.payloadBytes)+items.reduce((a,v)=>a+v.bytes,0);s.put({format:FORMAT,count:start+items.length,payloadBytes},key);done({count:start+items.length,payloadBytes});}
  }catch(e){fail(e);}};
 });
}
export async function appendCheckpoint(key,start,records){
 if(!Number.isSafeInteger(start)||start<0||!Array.isArray(records)||!records.length||records.length>2000)throw Error("Некорректная дозапись");
 return commit(key,start,await encode(key,start,records));
}
export async function readCheckpoint(key,plan){
 const d=await snapshot(key),a=await decode(key,d);if(!a)return [];
 if(a.length>plan.length||a.some((v,i)=>JSON.stringify(v.unit)!==JSON.stringify(plan[i])))throw Error("Контрольная точка не соответствует плану");
 if(d.meta.format!==FORMAT){
  // Migrate only after verification of the full legacy hash and plan.
  const items=await encode(key,0,a);await commit(key,0,items,d.meta.hash);
 }
 return a;
}
export async function readPayload(key){return decode(key,await snapshot(key));}
export async function deleteCheckpoint(key){await transaction("readwrite",(s,r,done,fail,catalog)=>{s.delete(key);r.delete(range(key));catalog.delete(key);});}
// Compatibility for other consumers. Normal execution uses appendCheckpoint.
export async function writeCheckpoint(key,records){
 const old=await readPayload(key)||[];
 if(old.length>records.length||old.some((r,i)=>JSON.stringify(r)!==JSON.stringify(records[i])))throw Error("Контрольная точка не является префиксом");
 const d=await snapshot(key);
 if(d.meta&&d.meta.format!==FORMAT){await readCheckpoint(key,records.map(v=>v.unit));}
 if(records.length>old.length)await appendCheckpoint(key,old.length,records.slice(old.length));
}

/* Internal catalog contains only descriptors; records remain in the original hashed checkpoint. */
export async function registerCompletedBatch(config){
 const checked=validateStudy("batch",config),plan=studyPlan("batch",checked),key=await studyKey("batch",checked);
 const records=await readCheckpoint(key,plan);
 if(!plan.length||records.length!==plan.length)throw Error("Для анализа необходима полностью завершённая серия");
 const descriptor={key,version:STUDY_VERSION,config:checked,total:plan.length,completedAt:new Date().toISOString()};
 await transaction("readwrite",(s,r,done,fail,catalog)=>{const req=s.get(key);req.onsuccess=()=>{try{if(!manifest(req.result)||req.result.count!==plan.length)throw Error("Серия удалена или неполна");catalog.put(descriptor,key);done(descriptor);}catch(e){fail(e);}};});
 return descriptor;
}
export async function listCompletedBatches(){
 const items=await transaction("readonly",(s,r,done,fail,catalog)=>{const req=catalog.getAll();req.onsuccess=()=>done(req.result);});
 return items.filter(v=>v?.version===STUDY_VERSION&&typeof v.key==="string"&&Number.isInteger(v.total)&&v.total>0).sort((a,b)=>String(b.completedAt).localeCompare(String(a.completedAt))||a.key.localeCompare(b.key));
}
export async function readCompletedBatch(key){
 const item=await transaction("readonly",(s,r,done,fail,catalog)=>{const req=catalog.get(key);req.onsuccess=()=>done(req.result);});
 if(!item||item.version!==STUDY_VERSION)throw Error("Внутренняя серия отсутствует или несовместима");
 const config=validateStudy("batch",item.config),plan=studyPlan("batch",config);
 if(await studyKey("batch",config)!==key||item.total!==plan.length)throw Error("Нарушена идентичность внутренней серии");
 const records=await readCheckpoint(key,plan);
 if(records.length!==plan.length||records.some(r=>!Array.isArray(r.summary)))throw Error("Для анализа необходима полностью завершённая серия");
 return {config,plan,records,complete:true,key,completedAt:item.completedAt};
}
