// Merge only a complete frozen confirmation plan. Global Holm across all cells.
// Compact files cannot establish independent event-level verification.
import fs from "node:fs";
import readline from "node:readline";
import {DESIGN,DESIGN_ID,REPS,config} from "./e2-dynamics-p2-design.mjs";
import {dynamicsP2Plan,scientificProtocol,holm} from "../../gui/src/automaticDecisions/dynamicsP2.js";
import {buildDynamics} from "../../gui/src/automaticDecisions/dynamicsResults.js";
const [out,...inputs]=process.argv.slice(2);
if(!out||!inputs.length||fs.existsSync(out))throw Error("Usage: output input.jsonl ...; no overwrite");
const seen=new Set(),hypotheses=[],detection=[],recoveries=[];
for(const path of inputs){const reader=readline.createInterface({input:fs.createReadStream(path,{encoding:"utf8"}),crlfDelay:Infinity});
 for await(const line of reader){if(!line.trim())continue;const r=JSON.parse(line);
 if(!Number.isInteger(r.i)||r.i<0||r.i>=DESIGN.length||seen.has(r.i))throw Error("Invalid/duplicate confirmation cell: "+r.i);seen.add(r.i);
 const c=config(r.i),plan=dynamicsP2Plan(c);
 if(r.design!==DESIGN_ID||r.detail!=="full"||r.config.dynP2Reps!==REPS||JSON.stringify(r.config)!==JSON.stringify(c)||JSON.stringify(r.plan)!==JSON.stringify(plan))throw Error("Configuration drift "+r.i);
 const d=buildDynamics(c,r.records,plan),p=scientificProtocol(r.records,plan,.05,d);
 if(!p.integrity||!p.hypotheses.every(h=>Number.isFinite(h.p)))throw Error("Integrity failure "+r.i);
 hypotheses.push(...p.hypotheses.map(h=>({...h,case:r.i,scenario:c.dynScenario})));
 detection.push(...p.detection.map(h=>({...h,case:r.i})));
 for(const h of d.recoveries)recoveries.push({...h,case:r.i});
 }}
if(seen.size!==DESIGN.length)throw Error("Incomplete confirmation design");
for(const a of [hypotheses,detection,recoveries])a.sort((x,y)=>x.case-y.case);
const report={design:DESIGN_ID,cases:seen.size,reps:REPS,hypotheses:holm(hypotheses,.05),detection,recoveries,independentReference:"requires_separate_python_evidence",scientificAcceptance:false,operationalApproval:false};
fs.writeFileSync(out,JSON.stringify(report,null,2),{flag:"wx"});
