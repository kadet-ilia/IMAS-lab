import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {runLocal,localStatus,exportArchive,makeLocalConfig} from "../../../gui/scripts/e2-local.mjs";
import {batchEvaluate} from "../../../gui/src/automaticDecisions/batchStudy.js";
import {openBatchArchive} from "../../../gui/src/automaticDecisions/batchArchive.js";
const c={groups:[2,2],u:[[.15,.2],[.85,.8]],rho:[.2,.3],m:1000,reps:1,seed:197,batchTarget:"exact",factor:"prior",from:.1,to:.4,factor2:"drop",from2:0,to2:.4,levels:2,levels2:2};
const hash=s=>createHash("sha256").update(s).digest("hex"),read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const stable=({ms,...r})=>r;
const work=()=>fs.mkdtempSync(path.join(os.tmpdir(),"e2-local-"));
const file=(dir,i)=>path.join(dir,"records",String(i+1).padStart(6,"0")+".json");
test("Local isolated workers preserve unit seeds, math, CPU and real RSS",async()=>{
 const dir=work();
 try{
  const a=await runLocal(c,dir,{workers:2,maxUnits:2});assert.equal(a.completed,2);assert.equal(a.complete,false);
  const bytes=fs.readFileSync(file(dir,0),"utf8");
  const b=await runLocal(c,dir,{workers:1});assert.equal(b.executed,2);assert.ok(b.complete);assert.equal(fs.readFileSync(file(dir,0),"utf8"),bytes);
  const {config,plan}=makeLocalConfig(c);assert.equal(b.total,4);
  for(let i=0;i<4;i++){const v=read(file(dir,i));assert.deepEqual(stable(v.record),stable(batchEvaluate(config,plan[i])));assert.equal(v.sha256,hash(JSON.stringify([v.record,v.profile])));assert.ok(v.profile.peakRssBytes>0&&v.profile.rssBytes>0&&v.profile.cpuMs>=0);}
  assert.equal(fs.readFileSync(path.join(dir,"summary.jsonl"),"utf8").trim().split("\n").length,4);
  assert.ok(b.maxWorkerPeakRssBytes>0&&b.parentPeakRssBytes>0);
  assert.equal(localStatus(dir).completed,4);
  assert.equal((await runLocal(c,dir,{workers:2,maxUnits:0})).executed,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("Out-of-order checkpoint, browser archive and rejection of corruption or changes",async()=>{
 const dir=work();
 try{
  await runLocal(c,dir,{workers:2});const retained=fs.readFileSync(file(dir,2),"utf8");fs.unlinkSync(file(dir,1));
  assert.equal(localStatus(dir).prefix,1);assert.throws(()=>exportArchive(dir,path.join(dir,"incomplete.json")),/Noncontiguous/);
  const a=await runLocal(c,dir,{workers:2});assert.equal(a.executed,1);assert.equal(fs.readFileSync(file(dir,2),"utf8"),retained);
  const out=path.join(dir,"browser.json");assert.ok(exportArchive(dir,out).complete);const imported=await openBatchArchive(read(out));assert.equal(imported.records.length,4);assert.equal(imported.environment.runtime,"node-local");
  await assert.rejects(runLocal({...c,seed:198},dir),/changed/);
  const v=read(file(dir,0));v.record.summary[0].loss+=1;fs.writeFileSync(file(dir,0),JSON.stringify(v));
  assert.throws(()=>localStatus(dir),/integrity/);await assert.rejects(runLocal(c,dir),/integrity/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("Single writer, task failure without false completion, unsupported engine rejected",async()=>{
 const dir=work();
 try{
  await runLocal(c,dir,{workers:1,maxUnits:0});const lock=path.join(dir,"writer.lock");fs.writeFileSync(lock,"another writer");
  await assert.rejects(runLocal(c,dir),/EEXIST/);fs.unlinkSync(lock);
  const z={...c,groups:[2,2,2],u:[[.1,.2,.3],[.8,.9,.7]],rho:[.2,.3,.4],batchTarget:"equalWork",batchOptions:{mcN:1000,workParticles:8,workPilotBlocks:8,mcExact:true}};
  const target=path.join(dir,"large");await assert.rejects(runLocal(z,target,{workers:1,maxRecordBytes:1024}),/size limit/);
  assert.equal(localStatus(target).completed,0);assert.equal(fs.existsSync(path.join(target,"writer.lock")),false);
  await assert.rejects(runLocal({...c,batchTarget:"mc"},path.join(dir,"unsupported"),{engine:"numpy"}),/only/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("NumPy enumerates the same decisions and certificate, including zero support and fallback",{skip:!process.env.E2_PYTHON&&"Set E2_PYTHON to an interpreter with e2-local-requirements.txt"},async()=>{
 const dir=work();
 try{
  for(const [i,z] of [{...c,groups:[3,3,3],u:[[.12,.2,.3],[.88,.8,.7]],rho:[.1,.25,.5]},{...c,drop:1,c:0,u:[[0,0],[1,1]]},{...c,family:"box"}].entries()){
   const d=path.join(dir,String(i)),a=await runLocal(z,d,{workers:2,engine:"numpy",python:process.env.E2_PYTHON??(process.platform==="win32"?"python":"python3")});
   assert.ok(a.complete&&a.maxPythonPeakRssBytes>0);
   const {config,plan}=makeLocalConfig(z);
   for(let j=0;j<plan.length;j++){const v=read(file(d,j)),r=batchEvaluate(config,plan[j]);assert.deepEqual(v.record.primary,r.primary);
    for(const [key,val] of Object.entries(r.summary[0])){if(typeof val==="number")assert.ok(Math.abs(v.record.summary[0][key]-val)<2e-9,JSON.stringify([key,v.record.summary[0][key],val]));else assert.equal(v.record.summary[0][key],val);}
    assert.ok(["numpy","node-boundary-fallback"].includes(v.profile.engineUsed));assert.ok(v.profile.pythonRssBytes>0);
   }
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
