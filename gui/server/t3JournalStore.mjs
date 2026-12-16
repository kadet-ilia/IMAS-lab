import {DatabaseSync} from "node:sqlite";
import {createHmac,timingSafeEqual} from "node:crypto";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
// The independent anchor must be provisioned outside this database and must
// not roll back with it. Anchor advancement precedes COMMIT: a crash in the
// gap deliberately makes the run unavailable rather than accepting rollback.
export function openT3JournalStore({filename,key,anchor}={}){
 ok(typeof filename==="string"&&filename.length>0&&filename!==":memory:"&&key instanceof Uint8Array&&key.length>=32&&typeof anchor?.read==="function"&&typeof anchor?.compareAndSet==="function","durable database, key and independent anchor required");
 const secret=Buffer.from(key),db=new DatabaseSync(filename);
 let closed=false,busy=false;
 try{db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS t3_journal(run_id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>0), payload TEXT NOT NULL, tag TEXT NOT NULL)");}catch(e){db.close();secret.fill(0);throw e;}
 const readRow=db.prepare("SELECT revision,payload,tag FROM t3_journal WHERE run_id=?"),writeRow=db.prepare("INSERT INTO t3_journal(run_id,revision,payload,tag) VALUES(?,?,?,?) ON CONFLICT(run_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,tag=excluded.tag");
 function seal(payload){ok(!closed&&typeof payload==="string","invalid journal payload");return createHmac("sha256",secret).update("IMAS/T3/journal/v1\0").update(payload).digest("hex");}
 function verify(payload,tag){return !closed&&typeof payload==="string"&&typeof tag==="string"&&/^[0-9a-f]{64}$/.test(tag)&&timingSafeEqual(Buffer.from(tag,"hex"),Buffer.from(seal(payload),"hex"));}
 function tx(fn){ok(!closed&&!busy,"closed or reentrant journal store");busy=true;let begun=false;try{db.exec("BEGIN IMMEDIATE");begun=true;const v=fn();db.exec("COMMIT");begun=false;return v;}catch(e){if(begun)try{db.exec("ROLLBACK");}catch{}throw e;}finally{busy=false;}}
 function current(runId){ok(id(runId),"invalid run identity");const row=readRow.get(runId),rev=row?.revision??0,anchored=anchor.read(runId);ok(nat(anchored)&&anchored===rev,"independent anchor mismatch or unavailable");if(row)ok(verify(row.payload,row.tag),"stored journal authentication failed");return {revision:rev,record:row?{payload:row.payload,tag:row.tag}:null};}
 const store=Object.freeze({read:runId=>tx(()=>current(runId)),commit(runId,expected,next){
  ok(id(runId)&&nat(expected)&&expected<Number.MAX_SAFE_INTEGER&&next?.revision===expected+1&&verify(next.record?.payload,next.record?.tag),"invalid authenticated journal commit");
  const envelope=JSON.parse(next.record.payload);ok(envelope.version===1&&envelope.runId===runId&&envelope.revision===next.revision,"journal identity or revision mismatch");
  return tx(()=>{const old=current(runId);if(old.revision!==expected)return false;writeRow.run(runId,next.revision,next.record.payload,next.record.tag);ok(anchor.compareAndSet(runId,expected,next.revision)===true,"anchor compare-and-set failed");return true;});
 }});
 return Object.freeze({store,seal,verify,close(){ok(!busy,"cannot close active transaction");if(!closed){db.close();closed=true;secret.fill(0);}}});
}
