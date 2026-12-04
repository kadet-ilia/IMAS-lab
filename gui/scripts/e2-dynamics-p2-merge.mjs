// Merge only a complete frozen confirmation plan. Global Holm across all cells.
// Compact files cannot establish independent event-level verification.
import fs from "node:fs";
import {DESIGN,DESIGN_ID,REPS,config} from "./e2-dynamics-p2-design.mjs";
import {dynamicsP2Plan,scientificProtocol,holm} from "../src/automaticDecisions/dynamicsP2.js";
import {buildDynamics} from "../src/automaticDecisions/dynamicsResults.js";
const [out,...inputs]=process.argv.slice(2);
if(!out||!inputs.length||fs.existsSync(out))throw Error("Usage: output input.jsonl ...; no overwrite");
const rows=inputs.flatMap(p=>fs.readFileSync(p,"utf8").trim().split(/\r?\n/).filter(Boolean).map(JSON.parse));
if(rows.length!==DESIGN.length||new Set(rows.map(r=>r.i)).size!==DESIGN.length)throw Error("Incomplete/duplicate confirmation design");
const hypotheses=[],detection=[],recoveries=[];
for(const r of rows.sort((a,b)=>a.i-b.i)){
 const c=config(r.i),plan=dynamicsP2Plan(c);
 if(r.design!==DESIGN_ID||r.detail!=="full"||r.config.dynP2Reps!==REPS||JSON.stringify(r.config)!==JSON.stringify(c)||JSON.stringify(r.plan)!==JSON.stringify(plan))throw Error("Configuration drift "+r.i);
 const d=buildDynamics(c,r.records,plan),p=scientificProtocol(r.records,plan,.05,d);
 if(!p.integrity||!p.hypotheses.every(h=>Number.isFinite(h.p)))throw Error("Integrity failure "+r.i);
 hypotheses.push(...p.hypotheses.map(h=>({...h,case:r.i,scenario:c.dynScenario})));
 detection.push(...p.detection.map(h=>({...h,case:r.i})));
 recoveries.push(...d.recoveries.map(h=>({...h,case:r.i})));
}
const report={design:DESIGN_ID,cases:rows.length,reps:REPS,hypotheses:holm(hypotheses,.05),detection,recoveries,independentReference:"requires_separate_python_evidence",scientificAcceptance:false,operationalApproval:false};
fs.writeFileSync(out,JSON.stringify(report,null,2),{flag:"wx"});
