// Node-only operator journal. One exclusive owner; no automatic stale lock removal.
import {mkdir,lstat,open,readFile,readdir,unlink,link} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {GatewayError} from "../../ai-gateway/core/gateway.mjs";
import {canonicalJSON,hashJSON} from "../../ai-gateway/analysis/canonical.mjs";
const fail=code=>{throw new GatewayError(code);};
const exists=async path=>{try{return await lstat(path);}catch(e){if(e.code==="ENOENT")return null;throw e;}};
async function read(path){
 const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>256*1024)fail("ISAP_CHECKPOINT_INVALID");
 try{return JSON.parse(await readFile(path,"utf8"));}catch{fail("ISAP_CHECKPOINT_INVALID");}
}
async function publish(dir,name,value){
 const tmp=join(dir,"pending-"+randomUUID()+".tmp"),target=join(dir,name);
 const file=await open(tmp,"wx",0o600);
 try{await file.writeFile(JSON.stringify(value)+"\n","utf8");await file.sync();}finally{await file.close();}
 // Hard link is exclusive and publishes a complete file, including on NTFS.
 // No overwrite of a committed stage. If interrupted before publication, temp is ignored.
 try{await link(tmp,target);}finally{await unlink(tmp);}
}
export async function openIsapJournal(dir){
 try{await mkdir(dir,{mode:0o700});}catch(e){if(e.code!=="EEXIST")throw e;}
 const info=await lstat(dir);if(!info.isDirectory()||info.isSymbolicLink())fail("ISAP_CHECKPOINT_INVALID");
 const lockPath=join(dir,"owner.lock");
 let lock;
 try{lock=await open(lockPath,"wx",0o600);}catch(e){if(e.code==="EEXIST")fail("ISAP_JOB_LOCKED");throw e;}
 let closed=false,jobHash=null,next=0;
 async function close(){if(closed)return;closed=true;try{await lock.close();}finally{await unlink(lockPath);}}
 try{await lock.writeFile(JSON.stringify({pid:process.pid,createdAt:new Date().toISOString()})+"\n");await lock.sync();}
 catch(e){await close();throw e;}
 const check=()=>{if(closed)fail("ISAP_JOB_LOCKED");};
 return {
  async load(hash,job){
   check();if(jobHash!==null)fail("ISAP_CHECKPOINT_INVALID");
   if(await hashJSON(job)!==hash)fail("ISAP_CHECKPOINT_INVALID");
   const path=join(dir,"job.json"),meta={jobSha256:hash,job};
   if(await exists(path)){
    if(canonicalJSON(await read(path))!==canonicalJSON(meta))fail("ISAP_CHECKPOINT_MISMATCH");
   }else{
    if((await readdir(dir)).some(x=>/^stage-/.test(x)))fail("ISAP_CHECKPOINT_INVALID");
    await publish(dir,"job.json",meta);
   }
   const names=(await readdir(dir)).filter(x=>/^stage-/.test(x)).sort();
   if(names.length>10000||names.some((x,i)=>x!=="stage-"+String(i).padStart(5,"0")+".json"))fail("ISAP_CHECKPOINT_INVALID");
   const entries=[];for(const name of names)entries.push(await read(join(dir,name)));
   jobHash=hash;next=entries.length;return entries;
  },
  async recordAttempt(event){
   check();
   if(jobHash===null||event.jobSha256!==jobHash||event.index!==next)fail("ISAP_CHECKPOINT_INVALID");
   const body={...event,recordedAt:new Date().toISOString()};
   await publish(dir,"attempt-"+String(next).padStart(5,"0")+"-"+randomUUID()+".json",{...body,attemptSha256:await hashJSON(body)});
  },
  async append(entry){
   check();if(jobHash===null||entry.jobSha256!==jobHash||entry.index!==next)fail("ISAP_CHECKPOINT_INVALID");
   const {entrySha256,...body}=entry;if(entrySha256!==await hashJSON(body))fail("ISAP_CHECKPOINT_INVALID");
   await publish(dir,"stage-"+String(next).padStart(5,"0")+".json",entry);
   next++;
  },
  close
 };
}
