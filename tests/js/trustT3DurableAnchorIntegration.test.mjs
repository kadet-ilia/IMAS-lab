import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {openT3RevisionAnchor} from "../../gui/server/t3RevisionAnchor.mjs";
import {openT3JournalStore} from "../../gui/server/t3JournalStore.mjs";
test("journal and durable anchor reopen; one-sided rollback fails, coordinated rollback is outside contract",t=>{
 const dir=mkdtempSync(join(tmpdir(),"imas-anchor-journal-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const cfg={filename:join(dir,"anchor.sqlite"),scope:"deployment",key:Buffer.alloc(32,7)},filename=join(dir,"journal.sqlite"),key=Buffer.alloc(32,9);
 let a=openT3RevisionAnchor(cfg),j=openT3JournalStore({filename,key,anchor:a});
 assert.throws(()=>j.store.read("r"),/anchor/);a.enroll("r");
 const next=revision=>{const payload=JSON.stringify({version:1,runId:"r",revision,frames:[]});return {revision,record:{payload,tag:j.seal(payload)}};};
 assert.equal(j.store.commit("r",0,next(1)),true);j.close();a.close();
 const rawA=new DatabaseSync(cfg.filename),oldA=rawA.prepare("SELECT revision,tag FROM t3_anchor WHERE run_id='r'").get();rawA.close();
 const rawJ=new DatabaseSync(filename),oldJ=rawJ.prepare("SELECT revision,payload,tag FROM t3_journal WHERE run_id='r'").get();rawJ.close();
 a=openT3RevisionAnchor(cfg);j=openT3JournalStore({filename,key,anchor:a});assert.equal(j.store.read("r").revision,1);assert.equal(j.store.commit("r",1,next(2)),true);j.close();a.close();
 const rollbackJ=new DatabaseSync(filename);rollbackJ.prepare("UPDATE t3_journal SET revision=?,payload=?,tag=? WHERE run_id='r'").run(oldJ.revision,oldJ.payload,oldJ.tag);rollbackJ.close();
 a=openT3RevisionAnchor(cfg);j=openT3JournalStore({filename,key,anchor:a});assert.throws(()=>j.store.read("r"),/anchor/);j.close();a.close();
 // Negative control: two valid old authenticated snapshots are indistinguishable
 // without an independent anti-rollback root. Do not claim this is prevented.
 const rollbackA=new DatabaseSync(cfg.filename);rollbackA.prepare("UPDATE t3_anchor SET revision=?,tag=? WHERE run_id='r'").run(oldA.revision,oldA.tag);rollbackA.close();
 a=openT3RevisionAnchor(cfg);j=openT3JournalStore({filename,key,anchor:a});assert.equal(j.store.read("r").revision,1);j.close();a.close();
});
