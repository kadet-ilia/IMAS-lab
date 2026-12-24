import fs from "node:fs";
import path from "node:path";
import {createGzip} from "node:zlib";
import {once} from "node:events";
import {pipeline} from "node:stream/promises";
import {selectedPlan,evaluateSelectedUnit,summarizeSelected} from "../../gui/src/automaticDecisions/queueSelectedConfirm.js";
import {SELECTED_PROTOCOL as P} from "../../gui/src/automaticDecisions/queueSelectedProtocol.js";
const out=process.argv[2]??"e2-queue-selected",reps=Number(process.argv[3]??P.reps),part=process.argv[4]===undefined?null:Number(process.argv[4]),plan=selectedPlan(reps);
if(part!==null&&(!Number.isInteger(part)||part<0||part>=12))throw Error("Expected cell shard 0–11");
fs.mkdirSync(out,{recursive:true});
const units=part===null?plan:plan.slice(part*reps,(part+1)*reps),records=[],audit={policies:0,events:0,bookings:0},gzip=createGzip({level:6}),done=pipeline(gzip,fs.createWriteStream(path.join(out,"ledgers.jsonl.gz")));
for(const u of units){const {fixture,policy,...r}=evaluateSelectedUnit(u,{raw:true});records.push(r);for(const k of Object.keys(audit))audit[k]+=r.audit[k];if(!gzip.write(JSON.stringify({...r,fixture,policy})+"\n"))await once(gzip,"drain");}
gzip.end();await done;fs.writeFileSync(path.join(out,"records.json"),JSON.stringify(records));fs.writeFileSync(path.join(out,"audit.json"),JSON.stringify(audit));
if(part===null){const summary=summarizeSelected(records,reps);if(!summary.complete)throw Error("Incomplete inference plan");fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary));}
console.log(JSON.stringify({part,reps,units:records.length,...audit}));
