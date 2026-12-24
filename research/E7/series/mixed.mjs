import {readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const src=readFileSync("gui/src/trustT3/t3-final-study.mjs","utf8")
.replace("../trustEngine.js",pathToFileURL("gui/src/trustEngine.js").href)
.replace("detailTick:120","detail:true")
.replace("rows.push({blocked,","rows.push({tau:Array.from({length:21},(_,j)=>{const first=r.trajectory.slice(119,159).findIndex(t=>t.post[j].eligible);return first<0?40:first}),blocked,");
const {runFinalStudyT3}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
const rows=readFileSync(new URL("runs.jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
const out=[];
for(const x of rows.filter(x=>x.key==="checks"&&x.blocked<13)){
const [r]=runFinalStudyT3({runs:1,runOffset:x.run,seed:202612185,cases:[x.scenario],arms:["variable-guard"],restartTicks:x.arm}).rows;
const bound=1-r.tau.slice().sort((a,b)=>a-b)[8]/40;
if(r.blocked!==x.blocked||r.phases[2].coverage!==x.recovery||x.recovery>bound+1e-12||Math.abs(r.metrics.probability_correct-x.correct)>1e-12)throw Error("replay mismatch");
out.push({...x,tauObserved:r.tau,bound});
}
writeFileSync(new URL("mixed.json",import.meta.url),JSON.stringify(out));
console.log(out.length,Math.max(...out.map(x=>x.bound)),Math.max(...out.map(x=>x.recovery)));
