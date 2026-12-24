import fs from "node:fs";
import path from "node:path";
import {createGzip} from "node:zlib";
import {once} from "node:events";
import {pipeline} from "node:stream/promises";
import {fullP2Plan,evaluateFullP2,summarizeFullP2} from "../../gui/src/automaticDecisions/queueFullP2.js";
import {auditCoupledRecord} from "../../gui/src/automaticDecisions/queueP2Audit.js";
import {p2aConfirm} from "../../gui/src/automaticDecisions/queueP2Confirm.js";
import {runReserveP2,runReserveHysteresisP2} from "../../gui/src/automaticDecisions/queueReserveP2.js";
const out=process.argv[2]??"e2-queue-p2bc",c={q2PilotReps:12,q2ConfirmReps:64};fs.mkdirSync(out,{recursive:true});
const save=(name,v)=>fs.writeFileSync(path.join(out,name),JSON.stringify(v));
const records=[],audit={policies:0,events:0,bookings:0},plan=fullP2Plan(c),gzip=createGzip({level:6}),done=pipeline(gzip,fs.createWriteStream(path.join(out,"records.jsonl.gz")));
for(const u of plan){const r=evaluateFullP2(c,u,{audit:true});if(r.fixture){const a=auditCoupledRecord(r);for(const k of Object.keys(audit))audit[k]+=a[k];records.push({unit:r.unit,N:r.N,seed:r.seed,policies:r.policies.map(p=>({id:p.id,metrics:p.metrics}))});}else{const {jobs,events,...compact}=r;records.push(compact);}if(!gzip.write(JSON.stringify(r)+"\n"))await once(gzip,"drain");}
gzip.end();await done;
const summary=summarizeFullP2(c,records,plan);if(!summary.complete)throw Error("Incomplete full P2");save("summary.json",summary);save("audit.json",audit);
const a=p2aConfirm();save("p2a-confirm-records.json",a.records);save("p2a-confirm.json",{...a,records:undefined});
async function grid(name,run){const raw=path.join(out,name+".jsonl"),fd=fs.openSync(raw,"w");let z;try{z=run(v=>fs.writeSync(fd,JSON.stringify(v)+"\n"));}finally{fs.closeSync(fd);}await pipeline(fs.createReadStream(raw),createGzip({level:6}),fs.createWriteStream(raw+".gz"));fs.unlinkSync(raw);save(name+".json",z);return z;}
const r=await grid("reserve",runReserveP2),h=await grid("reserve-hysteresis",runReserveHysteresisP2);console.log(JSON.stringify({schema:summary.schema,units:summary.completed,audit,confirm:a.tests,reserve:r.selected,hysteresis:h.selected}));
