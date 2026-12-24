import fs from "node:fs";
import path from "node:path";
import {createGzip} from "node:zlib";
import {once} from "node:events";
import {pipeline} from "node:stream/promises";
import {capacityPlan,evaluateCapacityUnit,summarizeCapacity} from "../../gui/src/automaticDecisions/queueCapacityP2.js";
const out=process.argv[2]??"e2-queue-capacity",pilot=Number(process.argv[3]??12),confirm=Number(process.argv[4]??64);
const plan=capacityPlan(pilot,confirm);fs.mkdirSync(out,{recursive:true});
const records=[],audit={policies:0,events:0,bookings:0},gzip=createGzip({level:6}),done=pipeline(gzip,fs.createWriteStream(path.join(out,"ledgers.jsonl.gz")));
for(const u of plan){
 const {ledgers,...r}=evaluateCapacityUnit(u,{raw:true});records.push(r);
 for(const k of Object.keys(audit))audit[k]+=r.audit[k];
 for(const ledger of ledgers)if(!gzip.write(JSON.stringify({unit:u,...ledger})+"\n"))await once(gzip,"drain");
}
gzip.end();await done;
const summary=summarizeCapacity(records,pilot,confirm);if(!summary.complete)throw Error("Incomplete capacity plan");
fs.writeFileSync(path.join(out,"records.json"),JSON.stringify(records));fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary));fs.writeFileSync(path.join(out,"audit.json"),JSON.stringify(audit));console.log(JSON.stringify({schema:summary.schema,completed:summary.completed,...audit,decisions:summary.decisions.map(v=>({load:v.load,sla:v.sla,selected:v.selected,status:v.confirmation?.status??null}))}));
