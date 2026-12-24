import fs from "node:fs";
import path from "node:path";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {sequentialAdmissionStudy,ADMISSION_DEFAULTS} from "../../gui/src/automaticDecisions/sequentialAdmission.js";
const ROOT=20261246,CONFIRM=20261248,r=random(ROOT),r2=random(CONFIRM),rows=[],seeds=new Set(),round=v=>Math.round(v*100)/100;
const out=process.argv[2]||"partial-admission-results";fs.mkdirSync(out,{recursive:true});
for(let i=0;i<24;i++){
 const fresh=i>=12,R=fresh?r2:r,j=i%12,groups=[2,2],u0=groups.map(()=>round(.02+.06*R())),u1=groups.map(()=>round(.92+.06*R())),strict=j%3===0;
 const base={...BASE,...ADMISSION_DEFAULTS,groups,u:[u0,u1],rho:groups.map(()=>round(.02+.06*R())),prior:.5,drop:round(.02+.06*R()),b:6,f:2,d:.1,c:1.25,seed:seedFor(fresh?CONFIRM:ROOT,j*1000),steps:10000,delay:[0,20,100][j%3],updateEvery:100,changeAt:.25,admissionStress:["driftAll","mnar","cross"][Math.floor(j/4)],admissionSecond:false,admissionTrain:1000,admissionValidation:1600,admissionAttempts:3,admissionAudit:j%2?1:.8,admissionRegret:.05,safeFN:strict?.01:.05,safeFP:strict?.05:.1,safeCoverage:strict?.85:.6,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,alpha:.05,alarmAlpha:.05,admissionPartialN:400,admissionPartialCoverage:.10,admissionPartialTTL:4000,admissionDependence:"full"};
 const rep=fresh?1:0,shift=fresh?[.5,.75,1,1][j%4]:1;
 for(const intensity of [0,shift]){
  let reference=null;
  for(const [mode,method] of [["enhanced","cells"],["staged","cells"],["staged","events"]]){
   const c={...base,admissionResponse:mode,admissionPartialMethod:method},v=sequentialAdmissionStudy(c,{kind:"admission",rep,shift:intensity});
   const data=JSON.stringify(v.events.map(z=>[z.x,z.i,z.audited,z.reveal]));
   if(reference!==null&&data!==reference)throw Error("Paired input mismatch");reference=data;
   if(intensity===0&&mode==="enhanced"){for(const k of v.seeds){if(seeds.has(k))throw Error("Seed identifier collision");seeds.add(k);}}
   let certified=0;
   for(const z of v.events){
    if(z.partialActive){const g=v.partialGates.find(a=>a.epoch===z.epoch&&a.feasible);if(!g?.feasible||g.actions[z.i]!==z.actions[2]||z.actions[2]===0||z.t<g.at||z.t>=g.at+g.ttl||z.certificateStatus!=="partial")throw Error("Invalid partial admission");certified++;}
    else if(z.phase!=="active"&&z.actions[2]!==2)throw Error("Fail closed violated");
   }
   if(certified/c.steps!==v.summary[2].partialCertified)throw Error("Partial fraction mismatch");
   const row={i,fresh,scenario:base.admissionStress,strict,mode,method,...v.summary[2],gates:v.partialGates.map(({epoch,at,N,K,feasible,fpUpper,coverageLower,selected,options,ttl,look,certifiedVolume,driftBudget})=>({epoch,at,N,K,feasible,fpUpper,coverageLower,selected,ttl,look,certifiedVolume,driftBudget,cellCoverage:options.find(z=>z.ids.join(",")===selected.join(","))?.cellCoverage??null})),ends:v.partialEnds.map(({guard,...a})=>a),selected:v.attempts.map(a=>a.selected)};
   rows.push(row);
   fs.writeFileSync(path.join(out,"run-"+i+"-"+intensity+"-"+mode+"-"+method+".json"),JSON.stringify({i,fresh,strict,mode,method,...v}));
  }
 }
}
const mean=(a,k)=>{const b=a.map(v=>v[k]).filter(Number.isFinite);return b.length?b.reduce((s,v)=>s+v,0)/b.length:null;};
const stats=a=>({n:a.length,diagnosed:a.filter(v=>v.diagnosticDetected).length,falseDiagnostic:a.filter(v=>v.diagnosticFalseAlarm).length,fullReadmitted:a.filter(v=>v.admissions>1).length,partialAdmitted:a.filter(v=>v.partialAdmissions>0).length,gates:a.reduce((s,v)=>s+v.gates.length,0),successfulGates:a.reduce((s,v)=>s+v.gates.filter(g=>g.feasible).length,0),strictReadmitted:a.filter(v=>v.strict&&v.admissions>1).length,mean:Object.fromEntries(["coverage","loss","fn","fp","partialCertified","revoked","diagnosticDelay","postLoss"].map(k=>[k,mean(a,k)]))});
const keys=[["enhanced","cells"],["staged","cells"],["staged","events"]];
const strata=Object.fromEntries(["original","fresh"].map(k=>[k,Object.fromEntries(keys.map(([m,d])=>[m+"_"+d,Object.fromEntries(["null","shift"].map(s=>[s,stats(rows.filter(v=>v.fresh===(k==="fresh")&&v.mode===m&&v.method===d&&(s==="null"?v.shift===0:v.shift>0)))]))]))]));
const byStress=Object.fromEntries(["driftAll","mnar","cross"].map(k=>[k,Object.fromEntries(keys.map(([m,d])=>[m+"_"+d,stats(rows.filter(v=>v.scenario===k&&v.mode===m&&v.method===d&&v.shift>0))]))]));
const report={schema:"e2-partial-admission-v1",seed:ROOT,confirmationSeed:CONFIRM,configurations:24,distinctStreams:seeds.size,units:rows.length,strata,byStress,rows};
fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,rows:undefined},null,2));
