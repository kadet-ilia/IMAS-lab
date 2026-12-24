// Run from IMAS-lab root. Only add telemetry to the wrapper in memory.
import {readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const src=readFileSync("gui/src/trustT3/t3-final-study.mjs","utf8")
.replace("../trustEngine.js",pathToFileURL("gui/src/trustEngine.js").href)
.replace("detailTick:120","detailTick:121")
.replace("r.trajectory[119].post.filter(x=>x.qualificationWaitingRestart||x.qualificationExhausted||x.status===\"QUARANTINED\")","r.trajectory[120].post.filter(x=>x.qualificationWaitingRestart)")
.replace("rows.push({blocked,","rows.push({waiting121:blocked,");
const {runFinalStudyT3}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
const [type]=process.argv.slice(2);
const [seed,runs,scenario,horizon,g,advisory]={
 main:[202612181,120,"correlated",160,3,true],long:[202612184,60,"loss10",240,3,false],
 losses1:[202612186,40,"loss10",160,1,false],losses3:[202612186,40,"loss10",160,3,false],
 checks1:[202612185,80,"loss10",160,1,false],checks3:[202612185,80,"loss10",160,3,false]
}[type];
const values=[];
for(let i=0;i<runs;i++){
 const [r]=runFinalStudyT3({runs:1,runOffset:i,seed,cases:[scenario],horizon,arms:["variable-guard"],restartTicks:g,advisory}).rows;
 values.push({run:i,coverage:r.metrics.decision_coverage,correct:r.metrics.probability_correct,recovery:r.phases[2].coverage,waiting:r.waiting121,advice:r.advisorySummary?.offered,first40:r.trace.slice(120,160).filter(t=>t.accepted).length/40,sizes:[120,121,125].map(i=>r.trace[i].sizeMean)});
}
writeFileSync(new URL(type+".json",import.meta.url),JSON.stringify(values));
