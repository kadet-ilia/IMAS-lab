import {ARTICLE_FIXTURE_SHA256} from "./fixtureTrust.js";
import {VERSION,validate,units} from "./kernel.js";
const encode=new TextEncoder();
// A stop/restart must not read before an already-started durable save finishes.
// Serializes operations for the same key within this page, not across tabs.
const pending=new Map();
function ordered(key,task){
 const next=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(task);
 pending.set(key,next);
 const release=()=>{if(pending.get(key)===next)pending.delete(key);};
 next.then(release,release);
 return next;
}
export async function digest(text){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",encode.encode(text))),v=>v.toString(16).padStart(2,"0")).join("");}
export async function parseFixture(text){const f=JSON.parse(text);if(f.schema!=="imas-e2-fixtures-v1"||f.seed!==20261125||!Array.isArray(f.records)||f.records.length!==390||f.numpy!=="2.3.5"||f.scipy!=="1.17.0")throw Error("Неверная версия или неполный эталонный набор");const ids=new Set(),expected=new Set(units(validate({series:"all"})).map(u=>[u.series==="sensitivity",u.s,u.rep,u.m].join(":")));for(const r of f.records){const id=[Boolean(r.sensitivity),r.s,r.rep,r.m].join(":");if(ids.has(id)||!expected.has(id))throw Error("Неверная или дублированная калибровка");ids.add(id);if(!Array.isArray(r.counts)||r.counts.length!==2||r.counts.some(row=>!Array.isArray(row)||row.length!==3||row.some((a,g)=>!Array.isArray(a)||a.length!==[10,8,6][g]||a.some(v=>!Number.isSafeInteger(v)||v<0)||a.reduce((s,v)=>s+v,0)!==r.m)))throw Error("Повреждены частоты калибровки "+id);}if(ids.size!==expected.size)throw Error("Неполный набор калибровок");return {fixture:f,hash:await digest(text)};}
export async function parseTrustedFixture(text){const data=await parseFixture(text);if(data.hash!==ARTICLE_FIXTURE_SHA256)throw Error("Набор не совпадает с закреплённым SHA-256 публикации; режим статьи недоступен");return data;}
export function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open("imas-e2-article-v1",1);req.onupgradeneeded=()=>req.result.createObjectStore("runs");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("IndexedDB заблокирована"));});}
async function transaction(mode,action){const db=await openDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction("runs",mode),request=action(tx.objectStore("runs"));tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("Транзакция отменена"));});}finally{db.close();}}
export async function keyFor(config,hash){return digest(JSON.stringify([VERSION,"general-p0-record-v1",validate(config),hash||"custom-E2.36"]));}
export function load(key,config){return ordered(key,async()=>{const data=await transaction("readonly",s=>s.get(key));if(!data)return null;const records=JSON.parse(data.payload),plan=units(config);if(await digest(data.payload)!==data.hash||!Array.isArray(records)||records.length>plan.length||records.some((r,i)=>JSON.stringify(r.unit)!==JSON.stringify(plan[i])))throw Error("Повреждённая контрольная точка E2; удалите сохранённую серию");return records;});}
export function save(key,records){const payload=JSON.stringify(records);return ordered(key,async()=>{const hash=await digest(payload);await transaction("readwrite",s=>s.put({payload,hash},key));});}
export function remove(key){return ordered(key,()=>transaction("readwrite",s=>s.delete(key)));}
