import {DatabaseSync} from "node:sqlite";
import {createHmac,timingSafeEqual} from "node:crypto";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
// Durable CAS adapter. Rollback resistance REQUIRES independently protected
// storage and keys; HMAC alone does not detect restoration of an old database.
export function openT3RevisionAnchor({filename,key,scope}={}){
 ok(id(scope)&&typeof filename==="string"&&filename.length>0&&filename!==":memory:"&&key instanceof Uint8Array&&key.length>=32,"invalid durable anchor configuration");
 const secret=Buffer.from(key),db=new DatabaseSync(filename);
 let closed=false,busy=false;
 try{db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS t3_anchor(scope TEXT NOT NULL, run_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=0), tag TEXT NOT NULL, PRIMARY KEY(scope,run_id))");}catch(e){db.close();secret.fill(0);throw e;}
 const readRow=db.prepare("SELECT revision,tag FROM t3_anchor WHERE scope=? AND run_id=?"),insert=db.prepare("INSERT INTO t3_anchor(scope,run_id,revision,tag) VALUES(?,?,0,?)"),update=db.prepare("UPDATE t3_anchor SET revision=?,tag=? WHERE scope=? AND run_id=? AND revision=?");
 function tag(runId,revision){return createHmac("sha256",secret).update(JSON.stringify(["IMAS/T3/anchor/v1",scope,runId,revision])).digest("hex");}
 function current(runId){ok(id(runId),"invalid run identity");const r=readRow.get(scope,runId);if(!r)return undefined;ok(nat(r.revision)&&typeof r.tag==="string"&&/^[0-9a-f]{64}$/.test(r.tag)&&timingSafeEqual(Buffer.from(r.tag,"hex"),Buffer.from(tag(runId,r.revision),"hex")),"anchor authentication failed");return r.revision;}
 function tx(fn){ok(!closed&&!busy,"closed or reentrant anchor");busy=true;let started=false;try{db.exec("BEGIN IMMEDIATE");started=true;const x=fn();db.exec("COMMIT");started=false;return x;}catch(e){if(started)try{db.exec("ROLLBACK");}catch{}throw e;}finally{busy=false;}}
 return Object.freeze({
  enroll(runId){return tx(()=>{if(current(runId)!==undefined)return false;insert.run(scope,runId,tag(runId,0));return true;});},
  read(runId){return tx(()=>current(runId));},
  compareAndSet(runId,expected,next){ok(nat(expected)&&expected<Number.MAX_SAFE_INTEGER&&next===expected+1,"invalid anchor revision transition");return tx(()=>{if(current(runId)!==expected)return false;return update.run(next,tag(runId,next),scope,runId,expected).changes===1;});},
  close(){ok(!busy,"cannot close active anchor");if(!closed){db.close();closed=true;secret.fill(0);}}
 });
}
