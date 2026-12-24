// E2.33 local parallel backend. No network listener, no external dependencies.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {fork,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {performance} from "node:perf_hooks";
import {numpyPath} from "./e2-numpy-bridge.mjs";
import {validateStudy,studyPlan,STUDY_VERSION} from "../../gui/src/automaticDecisions/extendedStudies.js";
const here=path.dirname(fileURLToPath(import.meta.url)),kernel=path.resolve(here,"../../gui/src/automaticDecisions");
const json=JSON.stringify,hash=s=>createHash("sha256").update(s).digest("hex"),int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b,read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
export function sourceDigest(){
 const h=createHash("sha256");
 for(const n of fs.readdirSync(kernel).filter(n=>/\.(js|mjs)$/.test(n)).sort())h.update(n+"\0").update(fs.readFileSync(path.join(kernel,n))).update("\0");
 for(const n of ["e2-local.mjs","e2-local-worker.mjs","e2-numpy-bridge.mjs","e2-numpy-kernel.py","e2-local-requirements.txt"])h.update(n+"\0").update(fs.readFileSync(path.join(here,n))).update("\0");
 return h.digest("hex");
}
function atomic(file,s){
 const temp=file+".tmp",fd=fs.openSync(temp,"w");
 try{fs.writeFileSync(fd,s,"utf8");fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(temp,file);
 // Directory sync is available on POSIX; Windows does not support it.
 if(process.platform!=="win32"){const d=fs.openSync(path.dirname(file),"r");try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}
}
function paths(dir){return {manifest:path.join(dir,"manifest.json"),status:path.join(dir,"status.json"),records:path.join(dir,"records"),lock:path.join(dir,"writer.lock"),profile:path.join(dir,"profile.jsonl"),summary:path.join(dir,"summary.jsonl")};}
const fileAt=(p,i)=>path.join(p.records,String(i+1).padStart(6,"0")+".json");
export function readRecord(p,i,m){
 const file=fileAt(p,i),v=read(file);
 if(v.identity!==m.identity||v.index!==i||v.sha256!==hash(json([v.record,v.profile]))||json(v.record?.unit)!==json(m.meta.plan[i])||!Array.isArray(v.record.summary)||!v.profile)throw Error("Invalid record integrity: "+file);
 return v;
}
function manifest(dir){
 const p=paths(dir),m=read(p.manifest);
 if(m.meta?.schema!=="imas-e2-local-v2"||hash(json(m.meta))!==m.identity||!Array.isArray(m.meta.plan)||m.meta.plan.length<1||m.meta.plan.length>2000)throw Error("Invalid manifest");
 return {p,m};
}
function scan(p,m){
 const done=[];
 for(let i=0;i<m.meta.plan.length;i++)if(fs.existsSync(fileAt(p,i))){readRecord(p,i,m);done.push(i);}
 const allowed=new Set(done.map(i=>path.basename(fileAt(p,i))));
 for(const n of fs.readdirSync(p.records))if(!allowed.has(n)&&!n.endsWith(".json.tmp"))throw Error("Unexpected record: "+n);
 return done;
}
function prefixLength(done){const s=new Set(done);let i=0;while(s.has(i))i++;return i;}
function streamFile(file,write){
 const tmp=file+".tmp",fd=fs.openSync(tmp,"w");
 try{write(s=>fs.writeSync(fd,s));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(tmp,file);
}
function report(p,m,done){
 let bytes=0,cpu=0,wall=0,maxPeak=0,pyCpu=0,pyPeak=0;const peaks=new Map(),pythonPeaks=new Map(),engines={};
 streamFile(p.profile,write=>{
  for(const i of done){const v=readRecord(p,i,m),r=v.profile;bytes+=r.bytes;cpu+=r.cpuMs;wall+=r.wallMs;maxPeak=Math.max(maxPeak,r.peakRssBytes);const key=r.session+":"+r.pid;peaks.set(key,Math.max(peaks.get(key)||0,r.peakRssBytes));pyCpu+=r.pythonCpuMs??0;pyPeak=Math.max(pyPeak,r.pythonPeakRssBytes??0);if(r.pythonPid){const k=r.session+":"+r.pythonPid;pythonPeaks.set(k,Math.max(pythonPeaks.get(k)||0,r.pythonPeakRssBytes));}engines[r.engineUsed]=(engines[r.engineUsed]??0)+1;write(json({index:i,...r})+"\n");}
 });
 streamFile(p.summary,write=>{
  for(const i of done){const {record:r}=readRecord(p,i,m);for(const v of r.summary)write(json({...v,...r.unit.values,case:r.unit.case,rep:r.unit.rep,seed:r.unit.seed,index:i})+"\n");}
 });
 return {payloadBytes:bytes,workerCpuMs:cpu,sumTaskWallMs:wall,maxWorkerPeakRssBytes:maxPeak,pythonCpuMs:pyCpu,maxPythonPeakRssBytes:pyPeak,engineCounts:engines,pythonProcessPeaks:[...pythonPeaks].map(([process,peakRssBytes])=>({process,peakRssBytes})),processPeaks:[...peaks].map(([process,peakRssBytes])=>({process,peakRssBytes}))};
}
export function localStatus(dir){
 const {p,m}=manifest(dir),done=scan(p,m);
 return {identity:m.identity,total:m.meta.plan.length,completed:done.length,prefix:prefixLength(done),complete:done.length===m.meta.plan.length,storedStatus:fs.existsSync(p.status)?read(p.status):null};
}
export function exportArchive(dir,output){
 const {p,m}=manifest(dir);if(fs.existsSync(p.lock))throw Error("Active writer: stop the run before exporting");if(fs.existsSync(output))throw Error("Archive destination exists");const done=scan(p,m),n=prefixLength(done);
 if(n!==done.length)throw Error("Noncontiguous results: resume to fill gaps before browser archive export");
 if(m.meta.version!==STUDY_VERSION||m.meta.source!==sourceDigest())throw Error("Archive export requires the original kernel version");
 const man={schema:"imas-e2-batch-archive-v1",version:m.meta.version,config:m.meta.config,draft:m.meta.draft,plan:m.meta.plan,complete:n===m.meta.plan.length,created:new Date().toISOString(),environment:{runtime:"node-local",node:m.meta.node,platform:m.meta.platform,arch:m.meta.arch,source:m.meta.source,identity:m.identity,engine:m.meta.engine,pythonVersion:m.meta.pythonVersion}};
 const manifestHash=hash(json(man));
 streamFile(output,write=>{
  write('{"manifest":'+json(man)+',"manifestHash":'+json(manifestHash)+',"items":[');
  for(let i=0;i<n;i++){const payload=json(readRecord(p,i,m).record);write((i?",":"")+json({index:i,payload,hash:hash(json([manifestHash,i,payload]))}));}
  write("]}");
 });
 return {records:n,bytes:fs.statSync(output).size,complete:man.complete};
}
function browserDraft(c){
 return {...c,groupsText:c.groups.join(", "),u0Text:c.u[0].join(", "),u1Text:c.u[1].join(", "),rhoText:c.rho.join(", "),classText:"",operatorText:json(c.operatorSpec),agentText:json(c.pomdpAgents),designText:json(c.designSpec),batchAxisText:c.batchAxes?json(c.batchAxes):"",batchOptionsText:json(c.batchOptions??{})};
}
export function makeLocalConfig(raw){
 const c=validateStudy("batch",{...(raw?.config??raw),classSpec:null}),plan=studyPlan("batch",c);
 return {config:c,plan,draft:browserDraft(c)};
}
export async function runLocal(raw,dir,options={}){
 const workers=options.workers??Math.min(4,os.availableParallelism()),heapMB=options.heapMB??512,maxUnits=options.maxUnits??Infinity,timeoutMs=options.timeoutMs??600000,maxRecordBytes=options.maxRecordBytes??64*1024*1024,engine=options.engine??"node",python=options.python??(process.platform==="win32"?"python":"python3");
 if(!int(workers,1,32)||!int(heapMB,128,8192)||maxUnits!==Infinity&&!int(maxUnits,0,2000)||!int(timeoutMs,100,86400000)||!int(maxRecordBytes,1024,256*1024*1024))throw Error("Invalid worker/resource settings");
 const {config,plan,draft}=makeLocalConfig(raw),p=paths(dir);
 if(!["node","numpy"].includes(engine)||typeof python!=="string"||!python)throw Error("Invalid engine");
 if(engine==="numpy"&&config.batchTarget!=="exact")throw Error("NumPy backend currently supports the exact nominal batch only");
 let pythonVersion=null;if(engine==="numpy"){const v=spawnSync(python,[numpyPath,"--version"],{encoding:"utf8",timeout:30000});if(v.status!==0)throw Error("Python/NumPy backend unavailable: "+(v.stderr??v.error?.message??""));pythonVersion=JSON.parse(v.stdout);}
 fs.mkdirSync(p.records,{recursive:true});
 const fd=fs.openSync(p.lock,"wx"),start=performance.now(),session=new Date().toISOString()+":"+process.pid;
 const children=new Set();let stopping=false,failure=null,executed=0;
 const terminate=child=>{if(child.exitCode!==null||child.signalCode!==null)return;child.kill();const timer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");},1500);timer.unref();child.once("exit",()=>clearTimeout(timer));};
 const stop=()=>{stopping=true;for(const child of children)terminate(child);};
 const onSignal=()=>{failure=Error("Interrupted; committed units remain resumable");stop();};
 process.once("SIGINT",onSignal);process.once("SIGTERM",onSignal);
 try{
  fs.writeFileSync(fd,json({pid:process.pid,host:os.hostname(),session}));fs.fsyncSync(fd);
  const meta={schema:"imas-e2-local-v2",version:STUDY_VERSION,source:sourceDigest(),node:process.version,platform:process.platform,arch:process.arch,engine,pythonVersion,config,plan,draft};
  const identity=hash(json(meta)),commit=spawnSync("git",["rev-parse","HEAD"],{cwd:kernel,encoding:"utf8"}),m={identity,meta,commit:commit.status===0?commit.stdout.trim():null};
  if(fs.existsSync(p.manifest)){const old=read(p.manifest);if(old.identity!==identity||hash(json(old.meta))!==identity)throw Error("Plan, kernel or environment changed; use a new directory");}
  else{if(fs.readdirSync(p.records).length)throw Error("Existing results without manifest");atomic(p.manifest,json(m));}
  const done=scan(p,m),s=new Set(done),pending=plan.map((_,i)=>i).filter(i=>!s.has(i)).slice(0,maxUnits);
  let cursor=0;
  const saveStatus=()=>atomic(p.status,json({identity,total:plan.length,completed:s.size,prefix:prefixLength([...s]),executed,complete:s.size===plan.length,workers,heapMB,engine,session,state:failure?"interrupted":"running"}));
  saveStatus();
  async function runner(){
   if(cursor>=pending.length||stopping)return;
   const child=fork(path.join(here,"e2-local-worker.mjs"),[],{execArgv:["--max-old-space-size="+heapMB],stdio:["ignore","ignore","inherit","ipc"]});children.add(child);
   try{
    while(!stopping&&cursor<pending.length){
     const i=pending[cursor++],v=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{clean();reject(Error("Worker timeout at unit "+i));terminate(child);},timeoutMs);
      const clean=()=>{clearTimeout(timer);child.off("message",msg);child.off("exit",exit);child.off("error",err);};
      const msg=v=>{clean();if(v.id!==i||v.error)reject(Error(v.error??"Unexpected worker response"));else resolve(v);};
      const exit=(code,signal)=>{clean();reject(Error("Worker exited at unit "+i+": "+code+"/"+signal));};
      const err=e=>{clean();reject(e);};
      child.once("message",msg);child.once("exit",exit);child.once("error",err);
      child.send({id:i,config,unit:plan[i],maxRecordBytes,engine,python},e=>{if(e){clean();reject(e);}});
     });
     if(stopping)break;
     const record=JSON.parse(v.payload),profile={...v.profile,session};
     if(json(record.unit)!==json(plan[i])||!Array.isArray(record.summary))throw Error("Wrong unit returned");
     atomic(fileAt(p,i),json({identity,index:i,record,profile,sha256:hash(json([record,profile]))}));
     s.add(i);executed++;saveStatus();
    }
   }catch(e){failure??=e;stop();}
   finally{children.delete(child);if(child.exitCode===null&&child.signalCode===null){await new Promise(resolve=>{child.once("exit",resolve);terminate(child);});}}
  }
  await Promise.all(Array.from({length:Math.min(workers,pending.length)},()=>runner()));
  const sorted=[...s].sort((a,b)=>a-b),stats=report(p,m,sorted);
  const result={identity,total:plan.length,completed:s.size,prefix:prefixLength(sorted),executed,complete:s.size===plan.length,workers,heapMB,engine,session,wallMs:performance.now()-start,parentPeakRssBytes:process.resourceUsage().maxRSS*1024,...stats,state:failure?"interrupted":s.size===plan.length?"complete":"partial",error:failure?.message??null};
  atomic(p.status,json(result));if(failure)throw failure;return result;
 }finally{stop();process.removeListener("SIGINT",onSignal);process.removeListener("SIGTERM",onSignal);fs.closeSync(fd);fs.unlinkSync(p.lock);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{
  const [cmd,a,b,...rest]=process.argv.slice(2);
  if(cmd==="run"){
   if(!a||!b||rest.length%2)throw Error("Usage: e2-local.mjs run config.json result-dir [--workers N --heap-mb N --limit N --timeout-ms N --max-record-bytes N --engine node|numpy --python PATH]");
   const keys={"--workers":"workers","--heap-mb":"heapMB","--limit":"maxUnits","--timeout-ms":"timeoutMs","--max-record-bytes":"maxRecordBytes","--engine":"engine","--python":"python"},opts={};
   for(let i=0;i<rest.length;i+=2){if(!Object.hasOwn(keys,rest[i]))throw Error("Unknown option "+rest[i]);opts[keys[rest[i]]]=["--engine","--python"].includes(rest[i])?rest[i+1]:Number(rest[i+1]);}
   console.log(json(await runLocal(read(a),b,opts)));
  }else if(cmd==="status"&&a&&!b)console.log(json(localStatus(a)));
  else if(cmd==="archive"&&a&&b)console.log(json(exportArchive(a,b)));
  else throw Error("Commands: run, status, archive");
 }catch(e){console.error(e.message);process.exitCode=1;}
}
