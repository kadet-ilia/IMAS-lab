import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {runHeadless} from "../../../gui/scripts/run-e2-headless.mjs";
const c={groups:[1,1],u:[[.1,.2],[.8,.9]],rho:[0,0],m:200,reps:1,seed:123,batchTarget:"exact",factor:"prior",from:.2,to:.6,factor2:"drop",from2:0,to2:.4,levels:2,levels2:2};
test("Headless resumes, preserves completed files and detects tampering",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"e2-headless-"));
 try{
  const a=runHeadless(c,dir,2);assert.equal(a.completed,2);assert.equal(a.complete,false);
  const first=path.join(dir,"records","000001.json"),before=fs.readFileSync(first,"utf8");
  const b=runHeadless(c,dir);assert.equal(b.executed,2);assert.ok(b.complete);assert.equal(fs.readFileSync(first,"utf8"),before);
  assert.equal(fs.readFileSync(path.join(dir,"summary.jsonl"),"utf8").trim().split("\n").length,4);
  assert.throws(()=>runHeadless({...c,seed:124},dir));
  const v=JSON.parse(before);v.record.summary[0].loss+=1;fs.writeFileSync(first,JSON.stringify(v));
  assert.throws(()=>runHeadless(c,dir),/целостность/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
