// Prespecified fresh seeds; same inputs and test paths for three monitoring modes.
import fs from "node:fs";
import path from "node:path";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {monitorStudy} from "../../gui/src/automaticDecisions/adequacyMonitor.js";
const ROOT=20261130,N=128,modes=["paired","joint","contrast"],seq=n=>Array.from({length:n},(_,i)=>i),mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function config(i){
 const seed=seedFor(ROOT,910000+i),r=random(seedFor(seed,11)),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1));
 return {...EXTRA_DEFAULTS,seed,groups:[1,1,1],u:[seq(3).map(()=>u(.25,.55)),seq(3).map(()=>u(.45,.75))],rho:[0,0,0],prior:u(.35,.65),drop:u(.05,.25),m:n(1500,3000),c:u(.9,1.8),b:6,f:2,d:.6,reps:1,stress:"none",eta:0,family:"l1",monitorStress:"higherOrder",monitorRef:8000,steps:8000,window:500,shortWindow:100,monitorMin:100,delay:n(5,20),changeAt:.2,updateEvery:50,monitorReps:1,shift:u(.8,1)};
}
function evaluate(i){
 const c=config(i),rows=[];
 for(const shift of [0,c.shift]){
  const v=modes.map(m=>monitorStudy({...c,monitorDependence:m},{kind:"monitor",rep:0,shift}));
  if(v.some(r=>r.testSeed!==v[0].testSeed||r.events.some((e,j)=>e.x!==v[0].events[j].x||e.ix.some((z,k)=>z!==v[0].events[j].ix[k]))))throw Error("Test stream mismatch");
  rows.push({shift,policies:v.map((r,j)=>({mode:modes[j],...r.summary[2],feature:r.eFeature,seed:r.testSeed}))});
 }return {input:c,rows};
}
function stats(a){return modes.map(mode=>{const rows=a.flatMap(v=>v.rows).map(v=>({shift:v.shift,...v.policies.find(p=>p.mode===mode)})),nulls=rows.filter(v=>!v.shift),alts=rows.filter(v=>v.shift),hit=alts.filter(v=>v.detected);return {mode,N:alts.length,falseAlarms:nulls.filter(v=>v.preAlarm).length,detections:hit.length,delay:mean(hit.map(v=>v.alarmDelay)),loss:mean(alts.map(v=>v.loss)),paritySignals:hit.filter(v=>v.feature?.includes("parity")).length};});}
const dir=process.argv[2]||"triple-contrast-campaign";fs.mkdirSync(dir,{recursive:true});
const rows=seq(N).map(evaluate);if(new Set(rows.map(v=>v.input.seed)).size!==N)throw Error("Duplicate seeds");fs.writeFileSync(path.join(dir,"records.json"),JSON.stringify(rows));const report={seed:ROOT,configurations:N,all:stats(rows),confirmation:stats(rows.slice(64)),scope:"Synthetic iid audit streams; heterogeneous alternatives; no field certificate."};fs.writeFileSync(path.join(dir,"summary.json"),JSON.stringify(report,null,2));console.log("TRIPLE_CONTRAST "+JSON.stringify(report));
