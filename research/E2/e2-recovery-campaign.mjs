// Prespecified synthetic campaign, disjoint configuration seeds.
import fs from "node:fs";
import path from "node:path";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {monitorStudy} from "../../gui/src/automaticDecisions/adequacyMonitor.js";
import {dynamicStructure} from "../../gui/src/automaticDecisions/structureOptimization.js";
const ROOT=20261130,N=128,seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null;
function base(i,kind){
 const seed=seedFor(ROOT,700000+kind*10000+i),r=random(seedFor(seed,11)),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1)),groups=kind===2?[2,2,2]:[2,2];
 return {u,n,c:{...EXTRA_DEFAULTS,seed,groups,u:[groups.map(()=>u(.08,.25)),groups.map(()=>u(.75,.92))],rho:groups.map(()=>u(.1,.45)),m:n(1500,3500),prior:u(.35,.65),drop:u(.05,.25),c:u(.9,1.8),b:6,f:2,d:.6,reps:1,stress:"none",eta:0,family:"l1"}};
}
function recovery(i){
 const {c:b,u,n}=base(i,1),c={...b,monitorStress:i%2?"mnar":"cross",monitorRef:4000,steps:6000,window:500,shortWindow:100,monitorMin:100,delay:n(5,25),changeAt:.25,shift:u(.75,1),updateEvery:50,alarmAlpha:.05,recoveryTrain:1200,recoveryValidation:800};
 const rows=[];
 for(const rep of [0,1])for(const shift of [0,c.shift]){
  const mode=c.monitorStress==="cross"?"latent":"observed",v=monitorStudy({...c,monitorRecovery:mode},{kind:"monitor",rep,shift}),e=v.recovery;
  if(e.trainFirst!==null&&e.trainFirst<=v.eAlarm||e.validationFirst!==null&&e.validationFirst<=e.trainLast)throw Error("Temporal leakage");
  for(const z of v.events)if(z.eAlarm!==null&&z.recoveryPhase!=="admitted"&&z.actions[4]!==2)throw Error("Unauthorized recovery");
  rows.push({rep,shift,mode,summary:v.summary,recovery:e,alarm:v.eAlarm,testSeed:v.testSeed});
 }
 return {input:c,rows};
}
function structure(i){
 const {c:b,u,n}=base(i,2),c={...b,structSearch:"graph",structMax:4,structBlock:n(160,280),structPeriod:350,structDwell:350,structReconf:u(0,10),structHysteresis:.002,steps:n(1500,2200),delay:10,changeAt:.35},rows=[];
 for(const shift of [0,1]){
 const a=dynamicStructure({...c,structGate:"holdout"},{kind:"regroup",rep:0,shift}),g=dynamicStructure({...c,structGate:"variance"},{kind:"regroup",rep:0,shift});
 if(a.initialPartition!==g.initialPartition||a.testSeed!==g.testSeed||a.events.some((r,i)=>r.x!==g.events[i].x))throw Error("Unpaired structure");
 rows.push({shift,hoeffding:a.summary,bernstein:g.summary,hoeffdingUpdates:a.updates,bernsteinUpdates:g.updates,testSeed:g.testSeed});
 }return {input:c,rows};
}
function recoveryStats(a){
 const all=a.flatMap(v=>v.rows),alts=all.filter(v=>v.shift>0),nulls=all.filter(v=>!v.shift),diff=j=>alts.map(v=>v.summary[4].loss-v.summary[j].loss);
 return {configs:a.length,nullN:nulls.length,altN:alts.length,falseAlarms:nulls.filter(v=>v.alarm!==null).length,detected:alts.filter(v=>v.alarm!==null).length,admitted:alts.filter(v=>v.recovery.phase==="admitted").length,rejected:alts.filter(v=>v.recovery.phase==="rejected").length,meanLoss:mean(alts.map(v=>v.summary[4].loss)),deltaVsWithdrawal:mean(diff(2)),deltaVsRefit:mean(diff(3)),improvedVsWithdrawal:diff(2).filter(v=>v< -1e-10).length,improvedVsRefit:diff(3).filter(v=>v< -1e-10).length};
}
function structureStats(a){return [0,1].map(shift=>{const rows=a.map(v=>v.rows.find(r=>r.shift===shift)),diff=rows.map(v=>v.bernstein[2].loss-v.hoeffding[2].loss);return {shift,N:rows.length,meanDifference:mean(diff),improved:diff.filter(v=>v< -1e-10).length,worse:diff.filter(v=>v>1e-10).length,hoeffdingChanges:sum(rows.map(v=>v.hoeffding[2].changes)),bernsteinChanges:sum(rows.map(v=>v.bernstein[2].changes)),proposed:sum(rows.map(v=>v.bernsteinUpdates.filter(u=>u.gate).length))};});}
const dir=process.argv[2]||"recovery-campaign";fs.mkdirSync(dir,{recursive:true});
const summary={seed:ROOT,uniqueConfigurations:2*N,scope:"Synthetic, separate post-alarm calibration and validation; no field certificate."};
for(const [mode,fn,stats] of [["recovery",recovery,recoveryStats],["structure",structure,structureStats]]){
 const rows=seq(N).map(fn);if(new Set(rows.map(v=>JSON.stringify(v.input))).size!==N)throw Error("duplicate configurations");fs.writeFileSync(path.join(dir,mode+".json"),JSON.stringify(rows));summary[mode]={all:stats(rows),confirmation:stats(rows.slice(64)),...(mode==="recovery"?{cross:stats(rows.filter(v=>v.input.monitorStress==="cross")),mnar:stats(rows.filter(v=>v.input.monitorStress==="mnar"))}:{})};console.log("RECOVERY_CAMPAIGN "+JSON.stringify({mode,...summary[mode]}));
}
fs.writeFileSync(path.join(dir,"summary.json"),JSON.stringify(summary,null,2));
