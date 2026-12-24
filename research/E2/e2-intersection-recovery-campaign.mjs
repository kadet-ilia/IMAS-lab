// Prespecified independent synthetic configuration seeds; paired policy comparisons.
import fs from "node:fs";
import path from "node:path";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {dependenceStudy} from "../../gui/src/automaticDecisions/dependenceRobust.js";
import {monitorStudy} from "../../gui/src/automaticDecisions/adequacyMonitor.js";
const ROOT=20261130,N=128,seq=n=>Array.from({length:n},(_,i)=>i),mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function config(i,k){
 const seed=seedFor(ROOT,960000+k*10000+i),r=random(seedFor(seed,11)),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1));
 return {u,n,c:{...EXTRA_DEFAULTS,seed,groups:[2,2],u:[seq(2).map(()=>u(.08,.25)),seq(2).map(()=>u(.75,.92))],rho:seq(2).map(()=>u(.1,.45)),m:n(1500,3500),prior:u(.35,.65),drop:u(.05,.25),c:u(.9,1.8),b:6,f:2,d:.6,reps:1,stress:"none",eta:0,family:"l1"}};
}
function intersection(i){
 const {c:b,u,n}=config(i,1),c={...b,groups:[n(1,3),n(1,3)],depCalibration:"intersection",depBound:.2,depN:5000},eta=u(0,1),r=dependenceStudy(c,{kind:"dependenceRobust",rep:0,x:eta});
 if(r.summary.length!==4||!Number.isFinite(r.scope.maxDualGap))throw Error("Missing dual evidence");
 return {input:c,eta,old:r.summary[2],next:r.summary[3],scope:r.scope,jointCounts:r.jointCounts};
}
function recovery(i){
 const {c:b,u,n}=config(i,2),c={...b,monitorStress:"mnar",monitorRef:4000,steps:6000,window:500,shortWindow:100,monitorMin:100,delay:n(5,25),changeAt:.25,updateEvery:50,alarmAlpha:.05,recoveryTrain:1200,recoveryValidation:800,shift:u(.75,1),monitorReps:1},rows=[];
 for(const shift of [0,c.shift]){
  const unit={kind:"monitor",rep:0,shift},a=monitorStudy({...c,monitorRecovery:"observed"},unit),v=monitorStudy({...c,monitorRecovery:"observedKL"},unit);
  if(a.testSeed!==v.testSeed||a.eAlarm!==v.eAlarm||a.events.some((e,j)=>e.x!==v.events[j].x||e.ix.some((z,k)=>z!==v.events[j].ix[k])))throw Error("Unpaired monitor stream");
  if(a.recovery.trainLast!==v.recovery.trainLast||a.recovery.validationLast!==v.recovery.validationLast)throw Error("Unpaired recovery blocks");
  rows.push({shift,old:a.summary[4],next:v.summary[4],oldPhase:a.recovery.phase,nextPhase:v.recovery.phase,oldGate:a.recovery.gate,nextGate:v.recovery.gate,alarm:v.eAlarm,seed:v.testSeed});
 }
 return {input:c,rows};
}
function stats(k,a){
 if(k==="intersection")return {N:a.length,...Object.fromEntries(["coverage","loss","posteriorMass","width","violation"].map(m=>[m,{old:mean(a.map(v=>v.old[m])),next:mean(a.map(v=>v.next[m]))}])),meanWeightedDualGap:mean(a.map(v=>v.scope.weightedDualGap)),maxDualGap:Math.max(...a.map(v=>v.scope.maxDualGap)),improvedLoss:a.filter(v=>v.next.loss<v.old.loss-1e-10).length,worseLoss:a.filter(v=>v.next.loss>v.old.loss+1e-10).length};
 return [0,1].map(alt=>{const r=a.flatMap(v=>v.rows).filter(v=>+(v.shift>0)===alt);return {alt,N:r.length,alarms:r.filter(v=>v.alarm!==null).length,admittedOld:r.filter(v=>v.oldPhase==="admitted").length,admittedNext:r.filter(v=>v.nextPhase==="admitted").length,lossOld:mean(r.map(v=>v.old.loss)),lossNext:mean(r.map(v=>v.next.loss)),coverageOld:mean(r.map(v=>v.old.coverage)),coverageNext:mean(r.map(v=>v.next.coverage))};});
}
const dir=process.argv[2]||"intersection-recovery-campaign";fs.mkdirSync(dir,{recursive:true});
const report={seed:ROOT,configurations:2*N,scope:"Synthetic iid regimes, not external scientific acceptance."};
for(const [k,fn] of [["intersection",intersection],["recovery",recovery]]){
 const a=seq(N).map(fn);if(new Set(a.map(v=>v.input.seed)).size!==N)throw Error("Duplicate seeds");fs.writeFileSync(path.join(dir,k+".json"),JSON.stringify(a));report[k]={all:stats(k,a),confirmation:stats(k,a.slice(64))};console.log("INTERSECTION_RECOVERY "+JSON.stringify({mode:k,...report[k]}));
}
fs.writeFileSync(path.join(dir,"summary.json"),JSON.stringify(report,null,2));
