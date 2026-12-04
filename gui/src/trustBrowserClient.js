import {makePlan,assembleResult,TRUST_MODEL_VERSION} from "./trustEngine.js";

/**
 * Browser-only execution with an exclusive job lease and strictly serialized
 * checkpoint writes. All scientific results remain local to this origin.
 */
const memory=new Map(),STORE="imas-lab-test-trust-v3-remediation";
// The same origin stores ALL trust experiments in a single IndexedDB database.
// Cross-tab lock covers reads, writes, checkpoints, and clearing as one atomic
// browser-facing job. Other tabs fail fast rather than running concurrently.
export const TRUST_ORIGIN_LOCK="imas-lab-test-trust-storage-exclusive-v1";
export async function withOriginStorageLock(task){
 const locks=globalThis.navigator?.locks;
 if(locks?.request){
  return locks.request(TRUST_ORIGIN_LOCK,{mode:"exclusive",ifAvailable:true},async lock=>{
   if(!lock)throw Error("Другое вычисление или очистка данных выполняется в другой вкладке. Завершите её перед повторным запуском.");
   return task();
  });
 }
 // A fallback process-local lease cannot protect IndexedDB against another tab.
 // Fail closed on browsers lacking Web Locks, but allow Node unit tests without
 // a browser DOM to exercise pure storage orchestration.
 if(typeof window!=="undefined")
  throw Error("Браузер не поддерживает Web Locks: безопасная межвкладочная запись недоступна.");
 return task();
}
let active=null;

function openStore(){
 if(typeof indexedDB==="undefined")return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
  let req;
  try{req=indexedDB.open(STORE,1);}
  catch(error){reject(Error("Невозможно открыть IndexedDB: "+String(error)));return;}
  req.onupgradeneeded=()=>{
   const db=req.result;
   if(!db.objectStoreNames.contains("entries"))db.createObjectStore("entries");
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(Error("Ошибка открытия IndexedDB: "+(req.error?.message||"неизвестная причина")));
  req.onblocked=()=>reject(Error("IndexedDB заблокирована другой вкладкой"));
 });
}
async function storage(key,value){
 const read=arguments.length===1;
 // Never trust a browser tab's in-memory cache: another tab may have cleared
 // or updated the persistent record while this tab was idle.
 if(read&&typeof indexedDB==="undefined"&&memory.has(key))return memory.get(key);
 const db=await openStore();
 // Memory-only operation is explicit only where the IndexedDB API is absent
 // (e.g. Node-based tests). If an existing browser IDB is unavailable or its
 // transaction aborts, reject instead of claiming that an unsaved checkpoint
 // or final result has been persisted.
 if(!db){
  if(!read)memory.set(key,value);
  return read?memory.get(key):undefined;
 }
 return new Promise((resolve,reject)=>{
  let tx,req,settled=false;
  const close=()=>{try{db.close();}catch{}};
  const success=v=>{
   if(settled)return;settled=true;
   if(read){
    if(v===undefined)memory.delete(key);
    else memory.set(key,v);
   }else memory.set(key,value);
   close();resolve(v);
  };
  const failure=error=>{
   if(settled)return;settled=true;close();
   reject(Error("Транзакция IndexedDB не завершена: "+(error?.message||"неизвестная причина")));
  };
  try{
   tx=db.transaction("entries",read?"readonly":"readwrite");
   req=read?tx.objectStore("entries").get(key):tx.objectStore("entries").put(value,key);
   // A write is considered saved only after readwrite transaction commit.
   if(read)req.onsuccess=()=>success(req.result);
   else tx.oncomplete=()=>success(undefined);
   tx.onerror=()=>failure(tx.error||req.error);
   tx.onabort=()=>failure(tx.error||req.error);
   req.onerror=()=>failure(req.error);
  }catch(error){failure(error);}
 });
}
export const cacheKeyForPayload=p=>JSON.stringify({
 modelVersion:TRUST_MODEL_VERSION,
 action:p.action||"trace",scenario:p.scenario||"collusion",config:p.config,
 sensitivity_mode:p.sensitivity_mode||"one_factor",f_values:p.f_values||null,
 factor_ranges:p.factor_ranges||null,sweep_factor:p.sweep_factor||null,sweep_values:p.sweep_values||null,p2:p.p2||null,run_index:p.run_index||0,protocol:p.action==="e1_campaign"?p.protocol:null,pilotRuns:p.action==="e1_pilot"?p.pilotRuns:null
});
export const isBrowserOnly=()=>true;
export const TRUST_CHECKPOINT_SCHEMA=2;
export const snapshotCheckpoint=(results,key,total)=>({
 schemaVersion:TRUST_CHECKPOINT_SCHEMA,modelVersion:TRUST_MODEL_VERSION,cacheKey:key,total,
 completed:results.map((result,index)=>result===null?null:{index,result}).filter(Boolean)
});
export function restoreCheckpoint(previous,key,plan){
 const fresh=()=>Array(plan.total).fill(null);
 if(previous===null||previous===undefined)return fresh();
 // Legacy checkpoints do not certify that their task indices and mathematical
 // version match today's plan. Recompute instead of trusting them silently.
 if(previous.schemaVersion===undefined)return fresh();
 if(previous.schemaVersion!==TRUST_CHECKPOINT_SCHEMA ||
    previous.modelVersion!==TRUST_MODEL_VERSION ||
    previous.cacheKey!==key ||
    previous.total!==plan.total ||
    !Array.isArray(previous.completed))
  throw Error("Несовместимая контрольная точка. Очистите старые локальные данные перед повторным запуском.");
 const restored=fresh(),seen=new Set();
 for(const entry of previous.completed){
  if(!entry||!Number.isInteger(entry.index)||entry.index<0||entry.index>=plan.total||
    seen.has(entry.index)||!entry.result||!Array.isArray(entry.result.rows)||
    (plan.action==="trace"&&!entry.result.detail))
   throw Error("Повреждённая контрольная точка: некорректный индекс, повтор или структура результата.");
  seen.add(entry.index);restored[entry.index]=entry.result;
 }
 return restored;
}
// Local seed-use ledger is under the same exclusive origin storage lease.
// Identical protocol may resume/replay, but a different protocol cannot claim
// an already-used control seed as fresh. Clear-storage/other origins cannot be
// audited here; the investigator's declaration remains necessary.
export async function registerSeedUse(plan,key,store=storage){
 const seedKey=seed=>"seed-use:"+seed;
 if(plan.action==="e1_campaign"){
  const p=plan.protocol,previous=await store(seedKey(p.confirmSeed));
  if(p.declaredFresh&&previous&&!(previous.kind==="confirmation"&&previous.key===key))
   throw Error("Контрольный seed уже использован в другом локальном протоколе; задайте новый seed или снимите декларацию для описательной серии.");
  if(!previous)await store(seedKey(p.confirmSeed),{kind:"confirmation",key});
 }
 const seed=plan.c.seed,previous=await store(seedKey(seed));
 if(plan.mode==="confirm_p2"&&previous&&!(previous.kind==="p2_confirmation"&&previous.key===key))throw Error("Контрольный seed P2 уже использован в другом локальном протоколе");
 if(!previous)await store(seedKey(seed),{kind:plan.mode==="confirm_p2"?"p2_confirmation":plan.action==="e1_campaign"||plan.action==="e1_pilot"?"pilot":"simulation",key});
}
const stoppedError=()=>Error("Расчет остановлен до получения результатов");

async function runBrowserExperimentUnlocked(payload,onProgress=()=>{},options={}){
 // Reserve the lease BEFORE the first asynchronous cache read. Otherwise two
 // near-simultaneous calls can both pass the old active check.
 if(active)throw Error("Другое вычисление ещё выполняется");
 const key=cacheKeyForPayload(payload);
 const job={key,phase:"initializing",stopRequested:false,done:false,finishing:false,
  workers:[],saveChain:Promise.resolve(),results:null,plan:null,count:0};
 active=job;
 const release=()=>{if(active===job)active=null;};
 try{
  const plan=makePlan(payload);
  await registerSeedUse(plan,key);
  const cached=await storage("complete:"+key);
  if(job.stopRequested)throw stoppedError();
  if(cached)return {result:cached,cache_hit:true,state:"completed"};
  job.plan=plan;
  const previous=await storage("checkpoint:"+key);
  if(job.stopRequested)throw stoppedError();
  const results=restoreCheckpoint(previous,key,plan);
  job.results=results;
  job.count=results.filter(v=>v!==null).length;
  const pending=results.map((v,i)=>v===null?i:null).filter(v=>v!==null);
  if(!pending.length){
   const result=assembleResult(plan,results);
   result.parallel_workers_used=0;
   await storage("complete:"+key,result);
   await storage("checkpoint:"+key,null);
   return {result,cache_hit:true,state:"completed"};
  }
  const requested=Number(payload.config?.parallel_workers)||0;
  const cores=Number(globalThis.navigator?.hardwareConcurrency)||2;
  const count=Math.max(1,Math.min(pending.length,4,requested>0?requested:Math.max(1,cores-1)));
  const shards=Array.from({length:count},()=>[]);
  pending.forEach((task,i)=>shards[i%count].push(task));
  const expected=shards.map(a=>new Set(a));
  const finished=new Set();
  let resolveJob,rejectJob;
  const completion=new Promise((resolve,reject)=>{resolveJob=resolve;rejectJob=reject;});
  job.phase="running";
  const terminate=()=>job.workers.forEach(w=>{try{w.terminate();}catch{}});
  const save=()=>{
   const state=snapshotCheckpoint(results,key,plan.total); // Immutable, versioned snapshot.
   job.saveChain=job.saveChain.then(()=>storage("checkpoint:"+key,state));
   return job.saveChain;
  };
  const progress=()=>onProgress({
   stage:plan.action,completed:job.count,total:plan.total,
   percent:Math.round(job.count*100/plan.total),
   message:"Параллельные вычисления в "+count+" браузерных потоках"
  });
  const fail=async reason=>{
   if(job.done||job.finishing||job.stopRequested)return;
   job.done=true;terminate();
   try{await job.saveChain;await save();}catch{}
   rejectJob(reason instanceof Error?reason:Error(String(reason)));
  };
  const finish=async()=>{
   if(job.done||job.finishing||job.stopRequested)return;
   job.finishing=true;terminate();
   try{
    if(job.count!==plan.total)throw Error("Неполный результат: Worker сообщил завершение до выполнения всех задач");
    await job.saveChain;
    const result=assembleResult(plan,results);
    if(plan.action!=="trace")result.parallel_workers_used=count;
    await storage("complete:"+key,result);
    await storage("checkpoint:"+key,null);
    job.done=true;
    resolveJob({result,cache_hit:false,state:"completed"});
   }catch(error){job.done=true;rejectJob(error);}
  };
  job.stop=async()=>{
   if(job.done||job.finishing||job.stopRequested)return false;
   job.stopRequested=true;terminate();
   try{
    await job.saveChain;
    await save(); // Flush all already accepted task messages in order.
    job.done=true;
    if(!job.count){rejectJob(stoppedError());return true;}
    const completed=results.filter(v=>v!==null),result=assembleResult(plan,completed);
    if(plan.action!=="trace")result.parallel_workers_used=count;
    result.partial=true;
    resolveJob({result,state:"stopped",cache_hit:false});
   }catch(error){job.done=true;rejectJob(error);}
   return true;
  };
  const makeWorker=options.workerFactory||(()=>new Worker(new URL("./trustWorker.js",import.meta.url),{type:"module"}));
  try{
   for(let j=0;j<count;j++){
    if(job.stopRequested)break;
    const worker=makeWorker(j);
    job.workers.push(worker);
    worker.onmessage=({data})=>{
     if(job.done||job.stopRequested||job.finishing)return;
     if(data?.id!==j){void fail(Error("Несовпадение идентификатора Worker"));return;}
     if(data.type==="failed"){void fail(data.error||"Ошибка вычислительного потока");return;}
     if(data.type==="task"){
      if(!expected[j].has(data.index)||!data.result){
       void fail(Error("Worker вернул неверный индекс или пустой результат"));return;
      }
      if(results[data.index]!==null){void fail(Error("Worker повторно вернул задачу "+data.index));return;}
      expected[j].delete(data.index);
      results[data.index]=data.result;job.count++;
      try{progress();}catch(error){void fail(error);return;}
      if(job.count===plan.total||job.count%Math.max(1,Math.floor(plan.total/30))===0)
       void save().catch(fail);
     }else if(data.type==="finished"){
      if(expected[j].size){void fail(Error("Worker завершён с "+expected[j].size+" невыполненными заданиями"));return;}
      if(finished.has(j)){void fail(Error("Повторное завершение Worker"));return;}
      finished.add(j);
      if(finished.size===count)void finish();
     }else void fail(Error("Неизвестный тип сообщения Worker"));
    };
    worker.onerror=event=>{void fail(event.message||"Поток завершился с ошибкой");};
    worker.postMessage({type:"run",id:j,payload,indices:shards[j]});
   }
   if(!job.stopRequested)progress();
  }catch(error){void fail(error);}
  return await completion;
 }finally{job.done=true;release();}
}

export async function runBrowserExperiment(payload,onProgress=()=>{},options={}){
 if(active)throw Error("Другое вычисление ещё выполняется");
 return withOriginStorageLock(()=>runBrowserExperimentUnlocked(payload,onProgress,options));
}
export async function stopBrowserExperiment(){
 const job=active;
 if(!job||job.done||job.finishing||job.stopRequested)return false;
 if(job.phase==="initializing"){
  job.stopRequested=true; // The owner observes the cancellation after cache I/O.
  return true;
 }
 return job.stop();
}
async function clearBrowserResultsUnlocked(){
 if(active)throw Error("Нельзя очищать результаты во время вычислений");
 // Never clear memory until persistent clearing has committed successfully.
 const db=await openStore();if(!db){memory.clear();return;}
 await new Promise((resolve,reject)=>{
  let tx,settled=false;
  const done=(error=null)=>{
   if(settled)return;settled=true;db.close();
   if(error)reject(Error("Не удалось очистить IndexedDB: "+(error.message||"транзакция отклонена")));
   else{memory.clear();resolve();}
  };
  try{
   tx=db.transaction("entries","readwrite");
   tx.objectStore("entries").clear();
   tx.oncomplete=()=>done();
   tx.onerror=()=>done(tx.error||Error("onerror"));
   tx.onabort=()=>done(tx.error||Error("onabort"));
  }catch(error){done(error);}
 });
}

export async function clearBrowserResults(){
 if(active)throw Error("Нельзя очищать результаты во время вычислений");
 return withOriginStorageLock(()=>clearBrowserResultsUnlocked());
}

/**
 * The Lyapunov experiment uses the same durable, transactional IndexedDB store
 * and origin-wide write lock as the five other trust experiment modes.
 * Cache keys are fully versioned in lyapunovCache.js.
 */
export async function loadLyapunovCacheRecord(key){
 return withOriginStorageLock(()=>storage("lyapunov:complete:"+key));
}
export async function saveLyapunovCacheRecord(key,record){
 return withOriginStorageLock(()=>storage("lyapunov:complete:"+key,record));
}
