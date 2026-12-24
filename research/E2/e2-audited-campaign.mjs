// Independent configurations, common random streams across compared policies.
import fs from "node:fs";
import path from "node:path";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {monitorStudy} from "../../gui/src/automaticDecisions/adequacyMonitor.js";
import {dependenceStudy} from "../../gui/src/automaticDecisions/dependenceRobust.js";
import {dynamicStructure} from "../../gui/src/automaticDecisions/structureOptimization.js";
const ROOT=20261130,N=128,seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null;
function base(i,mode){
 const seed=seedFor(ROOT,400000+mode*10000+i),r=random(seedFor(seed,11)),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1)),groups=mode===3?[2,2,2]:seq(2+i%2).map(()=>n(2,3));
 return {u,n,c:{...EXTRA_DEFAULTS,seed,groups,u:[groups.map(()=>u(.15,.35)),groups.map(()=>u(.65,.85))],rho:groups.map(()=>u(.05,.4)),m:n(1500,4000),prior:u(.35,.65),drop:u(.05,.25),c:u(.9,1.5),reps:1,stress:"none",eta:0,family:"l1"}};
}
function monitor(i){
 const {c:b,u,n}=base(i,1),c={...b,monitorStress:"cross",monitorRef:n(4000,6000),steps:n(2600,4200),window:n(300,600),shortWindow:100,monitorMin:80,delay:n(5,30),changeAt:u(.25,.5),shift:u(.75,1),updateEvery:50,alarmAlpha:.05};
 const rows=[];
 for(const rep of [0,1,2])for(const shift of [0,c.shift]){
  const old=monitorStudy({...c,monitorDependence:"legacy"},{kind:"monitor",rep,shift}),v=monitorStudy({...c,monitorDependence:"paired"},{kind:"monitor",rep,shift});
  if(JSON.stringify(old.counts)!==JSON.stringify(v.counts)||old.testSeed!==v.testSeed)throw Error("Unpaired monitor");
  rows.push({rep,shift,old:old.summary[2],paired:v.summary[2],pairAudit:v.dependenceAudit,feature:v.eFeature,seed:v.testSeed});
 }
 return {input:c,rows};
}
function joint(i){
 const {c:b,u}=base(i,2),c={...b,depCalibration:"joint",depBound:.2,depN:5000},eta=u(0,1),rows=[];
 for(const rep of [0,1,2,3]){const v=dependenceStudy(c,{kind:"dependenceRobust",rep,x:eta});rows.push({rep,summary:v.summary,scope:v.scope,counts:v.counts,jointCounts:v.jointCounts,jointSeed:v.jointSeed});}
 return {input:c,eta,rows};
}
function structure(i){
 const {c:b,u,n}=base(i,3),c={...b,structSearch:"graph",structMax:4,structBlock:n(160,280),structPeriod:350,structDwell:350,structReconf:u(0,10),structHysteresis:.002,steps:n(1500,2200),delay:10,changeAt:.35},rows=[];
 for(const shift of [0,1]){
 const a=dynamicStructure({...c,structGate:"legacy"},{kind:"regroup",rep:0,shift}),g=dynamicStructure({...c,structGate:"holdout"},{kind:"regroup",rep:0,shift});
 // Same test seed, initial history differs in length; compare paired test paths,
 // not identical training histories. Explicitly record both.
 if(a.testSeed!==g.testSeed||a.events.some((r,i)=>r.x!==g.events[i].x))throw Error("Unpaired structure");
 rows.push({shift,legacy:a.summary,gated:g.summary,legacyUpdates:a.updates,gatedUpdates:g.updates,testSeed:g.testSeed});
 }return {input:c,rows};
}
function statsMonitor(a){const rows=a.flatMap(v=>v.rows),out={};for(const k of ["old","paired"]){const nulls=rows.filter(v=>!v.shift),alts=rows.filter(v=>v.shift),hit=alts.filter(v=>v[k].detected);out[k]={nullN:nulls.length,altN:alts.length,falseAlarms:sum(nulls.map(v=>v[k].preAlarm)),detections:hit.length,delay:mean(hit.map(v=>v[k].alarmDelay)),meanLoss:mean(alts.map(v=>v[k].loss))};}return out;}
function statsJoint(a){const rows=a.flatMap(v=>v.rows);return [0,1,2].map(j=>({policy:rows[0].summary[j].policy,N:rows.length,posteriorMass:mean(rows.map(v=>v.summary[j].posteriorMass)),fullCoverage:rows.filter(v=>v.summary[j].posteriorMass>=1-1e-9).length,loss:mean(rows.map(v=>v.summary[j].loss)),coverage:mean(rows.map(v=>v.summary[j].coverage)),violation:mean(rows.map(v=>v.summary[j].violation))}));}
function statsStruct(a){return [0,1].map(shift=>{const rows=a.map(v=>v.rows.find(r=>r.shift===shift)),diff=rows.map(v=>v.gated[2].loss-v.legacy[2].loss);return {shift,N:rows.length,meanDifference:mean(diff),improved:diff.filter(v=>v< -1e-10).length,worse:diff.filter(v=>v>1e-10).length,legacyChanges:sum(rows.map(v=>v.legacy[2].changes)),gatedChanges:sum(rows.map(v=>v.gated[2].changes)),accepted:sum(rows.map(v=>v.gatedUpdates.filter(u=>u.gate?.accepted).length)),proposed:sum(rows.map(v=>v.gatedUpdates.filter(u=>u.gate).length))};});}
const dir=process.argv[2]||"audited-campaign";fs.mkdirSync(dir,{recursive:true});
const summary={seed:ROOT,uniqueConfigurations:3*N,scope:"Synthetic; paired repetitions, heterogeneous alternatives are not a fixed-alternative power estimate."};
for(const [mode,fn,stats] of [["monitor",monitor,statsMonitor],["joint",joint,statsJoint],["structure",structure,statsStruct]]){
 const rows=seq(N).map(fn);if(new Set(rows.map(v=>JSON.stringify(v.input))).size!==N)throw Error("duplicate configurations");fs.writeFileSync(path.join(dir,mode+".json"),JSON.stringify(rows));summary[mode]={all:stats(rows),confirmation:stats(rows.slice(64))};console.log("AUDITED "+JSON.stringify({mode,...summary[mode]}));
}
fs.writeFileSync(path.join(dir,"summary.json"),JSON.stringify(summary,null,2));
