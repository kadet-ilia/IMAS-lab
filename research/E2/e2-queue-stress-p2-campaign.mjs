import fs from "node:fs";import path from "node:path";import {createGzip} from "node:zlib";import {once} from "node:events";import {pipeline} from "node:stream/promises";
import {stressPlan,evaluateStressUnit,summarizeStress} from "../../gui/src/automaticDecisions/queueStressP2.js";
const out=process.argv[2]??"e2-queue-stress",reps=Number(process.argv[3]??64),plan=stressPlan(reps),records=[];
fs.mkdirSync(out,{recursive:true});const gzip=createGzip({level:6}),done=pipeline(gzip,fs.createWriteStream(path.join(out,"ledgers.jsonl.gz")));
for(const u of plan){const {ledgers,...r}=evaluateStressUnit(u,{raw:true});records.push(r);for(const l of ledgers)if(!gzip.write(JSON.stringify({unit:u,...l})+"\n"))await once(gzip,"drain");}
gzip.end();await done;const summary=summarizeStress(records,reps);if(!summary.complete)throw Error("Incomplete stress plan");
fs.writeFileSync(path.join(out,"records.json"),JSON.stringify(records));fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary));console.log(JSON.stringify({units:summary.completed,groups:summary.groups.length,contrasts:summary.contrasts.length}));
