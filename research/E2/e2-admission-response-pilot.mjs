import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {sequentialAdmissionStudy,ADMISSION_DEFAULTS} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
// Reuse exactly the 12 original configurations for a paired comparison.
const ROOT=20261246,r=random(ROOT),rows=[],evidence=[],round=v=>Math.round(v*100)/100;
for(let i=0;i<12;i++){
 const groups=[2,2],u0=groups.map(()=>round(.02+.06*r())),u1=groups.map(()=>round(.92+.06*r())),strict=i%3===0;
 const base={...BASE,...ADMISSION_DEFAULTS,groups,u:[u0,u1],rho:groups.map(()=>round(.02+.06*r())),prior:.5,drop:round(.02+.06*r()),b:6,f:2,d:.1,c:1.25,seed:seedFor(ROOT,i*1000),steps:10000,delay:[0,20,100][i%3],updateEvery:100,changeAt:.25,shift:1,admissionStress:["driftAll","mnar","cross"][Math.floor(i/4)],admissionSecond:false,admissionTrain:1000,admissionValidation:1600,admissionAttempts:3,admissionAudit:i%2?1:.8,admissionRegret:.05,safeFN:strict?.01:.05,safeFP:strict?.05:.1,safeCoverage:strict?.85:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05};
 for(const shift of [0,1]){
  let reference=null;
  for(const [mode,source] of [["legacy","full"],["enhanced","full"],["tiered","full"],...(i>=8?[["enhanced","observed"]]:[])]){
   const c={...base,admissionResponse:mode,admissionDependence:source};
   const v=sequentialAdmissionStudy(c,{kind:"admission",rep:0,shift});
   const data=v.events.map(z=>[z.x,z.i,z.audited,z.reveal]);
   if(reference&&JSON.stringify(data)!==reference)throw Error("Paired input mismatch");
   reference=JSON.stringify(data);
   for(const z of v.events){
    if(z.phase!=="active"&&z.actions[2]!==2)throw Error("Fail closed violated");
    if(z.limited&&(z.actions[2]===0||z.certificateStatus!=="withdrawn"))throw Error("Invalid limited action");
   }
   const a=v.summary[2];
   rows.push({i,scenario:base.admissionStress,strict,mode,source,...a,diagnostics:v.diagnostics,alarms:v.alarms,selected:v.attempts.map(a=>a.selected),extra:v.guardEvidence[0]});
   // Keep complete event provenance for an independent replay when run via Node.
   evidence.push({i,strict,mode,source,...v});
  }
 }
}
const mean=(a,k)=>{const b=a.map(v=>v[k]).filter(Number.isFinite);return b.length?b.reduce((s,v)=>s+v,0)/b.length:null;};
const stats=a=>({n:a.length,diagnosed:a.filter(v=>v.diagnosticDetected).length,revoked:a.filter(v=>v.detected).length,falseDiagnostic:a.filter(v=>v.diagnosticFalseAlarm).length,falseRevoke:a.filter(v=>v.falseAlarm).length,readmitted:a.filter(v=>v.admissions>1).length,mean:Object.fromEntries(["coverage","loss","fn","fp","limited","revoked","diagnosticDelay","alarmDelay","postLoss"].map(k=>[k,mean(a,k)]))});
const keys=[["legacy","full"],["enhanced","full"],["tiered","full"],["enhanced","observed"]];
const report={schema:"e2-admission-response-v1",seed:ROOT,configurations:12,units:rows.length,matched:true,byMode:Object.fromEntries(keys.map(([m,d])=>[m+"_"+d,Object.fromEntries([0,1].map(s=>[s,stats(rows.filter(v=>v.shift===s&&v.mode===m&&v.source===d))]))])),byStress:Object.fromEntries(["driftAll","mnar","cross"].map(s=>[s,Object.fromEntries(keys.filter(([m,d])=>s==="cross"||d==="full").map(([m,d])=>[m+"_"+d,stats(rows.filter(v=>v.shift===1&&v.scenario===s&&v.mode===m&&v.source===d))]))])),rows};
const out=process.argv[2]||"admission-response-results";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,"primary.json"),JSON.stringify(evidence));console.log(JSON.stringify({...report,rows:undefined},null,2));
