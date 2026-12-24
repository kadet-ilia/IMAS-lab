import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {sequentialAdmissionStudy,ADMISSION_DEFAULTS} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
const ROOT=20261246,r=random(ROOT),rows=[],evidence=[],round=v=>Math.round(v*100)/100;
for(let i=0;i<12;i++){
 const groups=[2,2],u0=groups.map(()=>round(.02+.06*r())),u1=groups.map(()=>round(.92+.06*r())),strict=i%3===0;
 const c={...BASE,...ADMISSION_DEFAULTS,groups,u:[u0,u1],rho:groups.map(()=>round(.02+.06*r())),prior:.5,drop:round(.02+.06*r()),b:6,f:2,d:.1,c:1.25,seed:seedFor(ROOT,i*1000),steps:10000,delay:[0,20,100][i%3],updateEvery:100,changeAt:.25,shift:1,admissionStress:["driftAll","mnar","cross"][Math.floor(i/4)],admissionSecond:false,admissionTrain:1000,admissionValidation:1600,admissionAttempts:3,admissionAudit:i%2?1:.8,admissionRegret:.05,safeFN:strict?.01:.05,safeFP:strict?.05:.1,safeCoverage:strict?.85:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05};
 for(const shift of [0,1]){
  const v=sequentialAdmissionStudy(c,{kind:"admission",rep:0,shift});
  for(const a of v.summary)rows.push({i,scenario:c.admissionStress,strict,...a});
  evidence.push({i,strict,...v});
 }
}
const controlConfig={...BASE,...ADMISSION_DEFAULTS,groups:[2,2],u:[[.04,.04],[.96,.96]],rho:[.04,.04],prior:.5,drop:.04,b:6,f:2,d:.1,c:1.25,seed:20261247,steps:20000,delay:20,updateEvery:100,changeAt:.15,admissionSecond:true,admissionStress:"mnar",admissionTrain:1000,admissionValidation:1600,admissionAttempts:4,admissionAudit:1,admissionRegret:.05,safeFN:.05,safeFP:.1,safeCoverage:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05};
const control=sequentialAdmissionStudy(controlConfig,{kind:"admission",rep:0,shift:1});
const returnControl={config:controlConfig,summary:control.summary,alarms:control.alarms,transitions:control.transitions,attempts:control.attempts.map(a=>({epoch:a.epoch,at:a.at,selected:a.selected})),switchAt:control.switchAt,secondAt:control.secondAt};
if(control.alarms.length!==2||control.summary[2].admissions!==3||control.summary[2].finalPhase!=="active")throw Error("Repeat recovery control failed");
evidence.push({i:"return_control",strict:false,...control});
const mean=(a,k)=>{const b=a.map(v=>v[k]).filter(Number.isFinite);return b.length?b.reduce((s,v)=>s+v,0)/b.length:null;};
const stats=a=>({n:a.length,initialAccepted:a.filter(v=>v.initialAccepted).length,detected:a.filter(v=>v.detected).length,falseAlarm:a.filter(v=>v.falseAlarm).length,readmitted:a.filter(v=>v.admissions>1).length,mean:Object.fromEntries(["coverage","loss","fn","fp","revoked","postLoss","alarmDelay","auditRate","admissions"].map(k=>[k,mean(a,k)]))});
const report={schema:"e2-admission-pilot-v1",seed:ROOT,configurations:12,units:evidence.length-1,controlUnits:1,returnControl,byShift:Object.fromEntries([0,1].map(s=>[s,Object.fromEntries([...new Set(rows.map(v=>v.policy))].map(p=>[p,stats(rows.filter(v=>v.shift===s&&v.policy===p))]))])),byStress:Object.fromEntries(["driftAll","mnar","cross"].map(s=>[s,stats(rows.filter(v=>v.shift===1&&v.policy==="Повторный допуск"&&v.scenario===s))])),rows};
const out=process.argv[2]||"admission-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));
