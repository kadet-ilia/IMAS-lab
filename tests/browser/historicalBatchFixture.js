// Test-only seed of historical results. No service runner is exposed in the application.
import {createHash} from "node:crypto";
import {EXTRA_DEFAULTS,STUDY_VERSION,validateStudy,studyPlan,evaluateUnit} from "../../gui/src/automaticDecisions/extendedStudies.js";
const hash=s=>createHash("sha256").update(s).digest("hex");
export const historicalBatchConfig=(overrides={})=>validateStudy("batch",{...EXTRA_DEFAULTS,groups:[2,2,2],m:100,batchDesign:"lhs",batchTarget:"exact",batchN:4,reps:1,batchWorkers:2,mcN:2000,mcBatch:1000,steps:1000,...overrides});
export async function seedHistoricalBatch(page,overrides={}){
 const config=historicalBatchConfig(overrides),plan=studyPlan("batch",config);
 const key=hash(JSON.stringify([STUDY_VERSION,"batch",config]));
 const records=plan.map((unit,index)=>{
  const payload=JSON.stringify(evaluateUnit("batch",config,unit,plan.length));
  return {index,payload,hash:hash(JSON.stringify([key,index,payload])),bytes:Buffer.byteLength(payload)};
 });
 const meta={format:"append-v2",count:records.length,payloadBytes:records.reduce((n,r)=>n+r.bytes,0)};
 const descriptor={key,version:STUDY_VERSION,config,total:plan.length,completedAt:new Date().toISOString()};
 await page.evaluate(({key,records,meta,descriptor})=>new Promise((resolve,reject)=>{
  const request=indexedDB.open("imas-e2-research-v1",3);
  request.onupgradeneeded=()=>{for(const name of ["series","records-v2","completed-batches-v1"])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name);};
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,t=db.transaction(["series","records-v2","completed-batches-v1"],"readwrite");
   t.objectStore("series").put(meta,key);
   for(const record of records)t.objectStore("records-v2").put(record,[key,record.index]);
   t.objectStore("completed-batches-v1").put(descriptor,key);
   t.oncomplete=()=>{db.close();resolve();};t.onerror=()=>{db.close();reject(t.error);};t.onabort=()=>{db.close();reject(t.error);};
  };
 }),{key,records,meta,descriptor});
 return descriptor;
}
