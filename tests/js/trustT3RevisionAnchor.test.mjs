import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {openT3RevisionAnchor} from "../../gui/server/t3RevisionAnchor.mjs";
function fixture(t){const dir=mkdtempSync(join(tmpdir(),"imas-anchor-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));return {filename:join(dir,"anchor.sqlite"),scope:"deployment-a",key:Buffer.alloc(32,7)};}
test("explicit enrollment, durable reopen and monotonic CAS",t=>{const f=fixture(t),a=openT3RevisionAnchor(f);assert.equal(a.read("r"),undefined);assert.equal(a.compareAndSet("r",0,1),false);assert.equal(a.enroll("r"),true);assert.equal(a.enroll("r"),false);assert.equal(a.compareAndSet("r",0,1),true);a.close();const b=openT3RevisionAnchor(f);assert.equal(b.read("r"),1);assert.equal(b.compareAndSet("r",0,1),false);assert.throws(()=>b.compareAndSet("r",1,3));assert.equal(b.compareAndSet("r",1,2),true);b.close();});
test("two writers cannot overwrite newer anchor state",t=>{const f=fixture(t),a=openT3RevisionAnchor(f),b=openT3RevisionAnchor(f);a.enroll("r");assert.equal(a.compareAndSet("r",0,1),true);assert.equal(b.compareAndSet("r",0,1),false);assert.equal(b.read("r"),1);b.close();a.close();});
test("wrong key and modified revision reject rather than reset",t=>{const f=fixture(t),a=openT3RevisionAnchor(f);a.enroll("r");a.compareAndSet("r",0,1);a.close();const wrong=openT3RevisionAnchor({...f,key:Buffer.alloc(32,8)});assert.throws(()=>wrong.read("r"),/authentication/);assert.throws(()=>wrong.enroll("r"),/authentication/);wrong.close();const raw=new DatabaseSync(f.filename);raw.exec("UPDATE t3_anchor SET revision=0");raw.close();const b=openT3RevisionAnchor(f);assert.throws(()=>b.read("r"),/authentication/);b.close();});
test("scope separates runs, no memory-only anchor or short key",t=>{const f=fixture(t),a=openT3RevisionAnchor(f),b=openT3RevisionAnchor({...f,scope:"deployment-b"});a.enroll("r");a.compareAndSet("r",0,1);assert.equal(b.read("r"),undefined);assert.equal(b.enroll("r"),true);assert.equal(b.read("r"),0);assert.equal(a.read("r"),1);assert.throws(()=>openT3RevisionAnchor({...f,filename:":memory:"}));assert.throws(()=>openT3RevisionAnchor({...f,key:Buffer.alloc(8)}));a.close();b.close();});
