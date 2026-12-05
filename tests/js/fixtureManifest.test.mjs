import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {ensureFixtureManifest} from "../../gui/scripts/fixtureManifest.mjs";
const hash="a".repeat(64);
test("Valid LF and CRLF fixture manifests are never rewritten",()=>{
 const dir=mkdtempSync(join(tmpdir(),"imas-manifest-"));try{
 const file=join(dir,"fixture.sha256");
 for(const eol of ["\n","\r\n"]){const bytes=hash+eol;writeFileSync(file,bytes);assert.equal(ensureFixtureManifest(file,hash,true),false);assert.equal(readFileSync(file,"utf8"),bytes);}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("Missing or incorrect manifest fails closed unless regeneration is requested",()=>{
 const dir=mkdtempSync(join(tmpdir(),"imas-manifest-"));try{
 const file=join(dir,"fixture.sha256");assert.throws(()=>ensureFixtureManifest(file,hash));
 assert.equal(ensureFixtureManifest(file,hash,true),true);assert.equal(readFileSync(file,"utf8"),hash+"\n");
 writeFileSync(file,"b".repeat(64)+"\n");assert.throws(()=>ensureFixtureManifest(file,hash));
 assert.equal(ensureFixtureManifest(file,hash,true),true);assert.equal(readFileSync(file,"utf8"),hash+"\n");
 assert.throws(()=>ensureFixtureManifest(file,"invalid",true));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
