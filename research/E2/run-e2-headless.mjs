// Local, single-writer, restartable experiment runner. Same JS kernels as UI.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {validateStudy,STUDY_VERSION} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {batchPlan,batchEvaluate} from "../../gui/src/automaticDecisions/batchStudy.js";
const hash=s=>createHash("sha256").update(s).digest("hex"),json=v=>JSON.stringify(v);
const kernelDir=fileURLToPath(new URL("../../gui/src/automaticDecisions/",import.meta.url));
function sourceDigest(){
 const names=fs.readdirSync(kernelDir).filter(v=>v.endsWith(".js")||v.endsWith(".mjs")).sort();
 const h=createHash("sha256");
 for(const n of names)h.update(n+"\0").update(fs.readFileSync(path.join(kernelDir,n))).update("\0");
 return h.update(fs.readFileSync(fileURLToPath(import.meta.url))).digest("hex");
}
function atomic(file,text){
 const tmp=file+".tmp";fs.writeFileSync(tmp,text,{encoding:"utf8"});fs.renameSync(tmp,file);
}
function getRecord(file,unit,identity){
 const v=JSON.parse(fs.readFileSync(file,"utf8"));
 if(v.identity!==identity||json(v.record?.unit)!==json(unit)||v.sha256!==hash(json(v.record)))throw Error("Нарушена целостность: "+file);
 return v.record;
}
export function runHeadless(raw,dir,maxUnits=Infinity){
 if(maxUnits!==Infinity&&(!Number.isSafeInteger(maxUnits)||maxUnits<0))throw Error("Некорректный лимит");
 const config=validateStudy("batch",raw),plan=batchPlan(config);
 fs.mkdirSync(dir,{recursive:true});const lock=path.join(dir,"writer.lock"),fd=fs.openSync(lock,"wx");
 try{
  fs.writeFileSync(fd,String(process.pid));
  const records=path.join(dir,"records");fs.mkdirSync(records,{recursive:true});
  const commit=spawnSync("git",["rev-parse","HEAD"],{cwd:kernelDir,encoding:"utf8"});
  const meta={schema:"imas-e2-headless-v1",version:STUDY_VERSION,source:sourceDigest(),node:process.version,platform:process.platform,arch:process.arch,config,plan};
  const identity=hash(json(meta)),manifest=path.join(dir,"manifest.json");
  if(fs.existsSync(manifest)){
   const old=JSON.parse(fs.readFileSync(manifest,"utf8"));
   if(old.identity!==identity||hash(json(old.meta))!==identity)throw Error("Изменены план, ядро или среда; используйте другой каталог");
  }else{
   if(fs.readdirSync(records).length)throw Error("Нет манифеста для существующих результатов");
   atomic(manifest,json({identity,meta,commit:commit.status===0?commit.stdout.trim():null}));
  }
  let completed=0,executed=0;
  const fileAt=i=>path.join(records,String(i+1).padStart(6,"0")+".json");
  for(let i=0;i<plan.length;i++){
   const file=fileAt(i),u=plan[i];
   if(fs.existsSync(file)){getRecord(file,u,identity);completed++;continue;}
   if(executed>=maxUnits)continue;
   const record=JSON.parse(json(batchEvaluate(config,u)));
   if(json(record.unit)!==json(u))throw Error("Несовпадение расчётной единицы");
   atomic(file,json({identity,sha256:hash(json(record)),record}));executed++;completed++;
  }
  if(completed===plan.length){
   // Stream compact summaries; primary evidence remains in separate records.
   const output=path.join(dir,"summary.jsonl"),tmp=output+".tmp",out=fs.openSync(tmp,"w");
   try{for(let i=0;i<plan.length;i++){
    const r=getRecord(fileAt(i),plan[i],identity);
    for(const v of r.summary)fs.writeSync(out,json({case:r.unit.case,rep:r.unit.rep,seed:r.unit.seed,...r.unit.values,...v})+"\n");
   }}finally{fs.closeSync(out);}
   fs.renameSync(tmp,output);
  }
  const status={identity,total:plan.length,completed,executed,complete:completed===plan.length};
  atomic(path.join(dir,"status.json"),json(status));return status;
 }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{
  const [config,dir,limit]=process.argv.slice(2);
  if(!config||!dir)throw Error("Usage: node ../research/E2/run-e2-headless.mjs config.json result-dir [max-new-units]");
  console.log(json(runHeadless(JSON.parse(fs.readFileSync(config,"utf8")),dir,limit===undefined?Infinity:Number(limit))));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
