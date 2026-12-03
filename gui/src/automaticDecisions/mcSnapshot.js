import {digest} from "./storage.js";
const pending=new Map();
function ordered(key,fn){const p=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(fn);pending.set(key,p);const clear=()=>{if(pending.get(key)===p)pending.delete(key);};p.then(clear,clear);return p;}
function open(){return new Promise((ok,fail)=>{const r=indexedDB.open("imas-e2-mc-snapshots",1);r.onupgradeneeded=()=>r.result.createObjectStore("snapshots");r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);r.onblocked=()=>fail(Error("Хранилище MC заблокировано"));});}
async function tx(mode,fn){const db=await open();try{return await new Promise((ok,fail)=>{const t=db.transaction("snapshots",mode),s=t.objectStore("snapshots");let req;try{req=fn(s);}catch(e){t.abort();fail(e);return;}t.oncomplete=()=>ok(req.result);t.onerror=t.onabort=()=>fail(t.error||Error("Ошибка хранилища MC"));});}finally{db.close();}}
export const readMCSnapshot=key=>ordered(key,async()=>{const v=await tx("readonly",s=>s.get(key));if(!v)return null;if(await digest(v.payload)!==v.hash)throw Error("Нарушена целостность MC");return JSON.parse(v.payload);});
export const saveMCSnapshot=(key,record)=>ordered(key,async()=>{const payload=JSON.stringify(record),hash=await digest(payload);await tx("readwrite",s=>s.put({payload,hash},key));});
export const deleteMCSnapshot=key=>ordered(key,()=>tx("readwrite",s=>s.delete(key)));
