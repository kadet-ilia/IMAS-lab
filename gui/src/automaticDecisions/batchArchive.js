// Portable, versioned prefix archive. Hashes detect corruption, not provenance.
import {digest} from "./storage.js";
import {STUDY_VERSION,validateStudy,studyPlan} from "./extendedStudies.js";
import {studyKey,readCheckpoint,appendCheckpoint} from "./extendedStorage.js";
export const BATCH_ARCHIVE="imas-e2-batch-archive-v1";
const json=JSON.stringify,eq=(a,b)=>json(a)===json(b);
function checkRecords(plan,records){
 if(!Array.isArray(records)||records.length>plan.length||records.some((r,i)=>!r||!eq(r.unit,plan[i])||!Array.isArray(r.summary)||r.summary.some(v=>!v||typeof v!=="object")))throw Error("Архив не является префиксом плана");
}
export async function makeBatchArchive(config,records,draft){
 const plan=studyPlan("batch",config);checkRecords(plan,records);
 const manifest={schema:BATCH_ARCHIVE,version:STUDY_VERSION,config,draft,plan,complete:records.length===plan.length,created:new Date().toISOString(),environment:{runtime:"browser",userAgent:typeof navigator==="undefined"?null:navigator.userAgent}};
 const manifestHash=await digest(json(manifest)),items=[];
 for(let i=0;i<records.length;i++){
  const payload=json(records[i]);items.push({index:i,payload,hash:await digest(json([manifestHash,i,payload]))});
 }
 return {manifest,manifestHash,items};
}
export async function openBatchArchive(raw){
 const a=typeof raw==="string"?JSON.parse(raw):raw,m=a?.manifest;
 if(!m||m.schema!==BATCH_ARCHIVE||m.version!==STUDY_VERSION||typeof m.complete!=="boolean"||!Array.isArray(a.items)||a.items.length>2000||await digest(json(m))!==a.manifestHash)throw Error("Неверная версия или контрольная сумма архива");
 const config=validateStudy("batch",m.config),plan=studyPlan("batch",config);
 if(!eq(plan,m.plan)||m.complete!==(a.items.length===plan.length))throw Error("План или полнота архива не совпадают");
 const records=[];
 for(let i=0;i<a.items.length;i++){
  const v=a.items[i];if(v.index!==i||typeof v.payload!=="string"||await digest(json([a.manifestHash,i,v.payload]))!==v.hash)throw Error("Повреждена запись "+i);
  records.push(JSON.parse(v.payload));
 }
 checkRecords(plan,records);
 return {config:m.config,draft:m.draft,plan,records,complete:m.complete,environment:m.environment};
}
export async function mergeBatchArchive(archive,config){
 const plan=studyPlan("batch",config);if(!eq(archive.config,config)||!eq(plan,archive.plan))throw Error("Настройки не соответствуют архиву");
 checkRecords(plan,archive.records);
 const key=await studyKey("batch",config),saved=await readCheckpoint(key,plan),incoming=archive.records;
 for(let i=0;i<Math.min(saved.length,incoming.length);i++)if(!eq(saved[i],incoming[i]))throw Error("Конфликт сохранённых расчётов в позиции "+(i+1)+"; ничего не заменено");
 if(incoming.length>saved.length){await appendCheckpoint(key,saved.length,incoming.slice(saved.length));return incoming;}
 return saved;
}
