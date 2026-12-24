// Frozen E2.46 confirmation design, 256 configurations x 20 independent calibrations.
import fs from "node:fs";
import path from "node:path";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {VOI_DEFAULTS,robustVOIStudy} from "../../gui/src/automaticDecisions/robustInformation.js";
export const ROOT=20261257;
export function config(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),N=i%4<2?2:i%4===2?3:4,groups=N===2?(i%2?[2]:[1,1]):N===3?[2,1]:[2,2];
 const c={...BASE,...SAFE_DEFAULTS,...VOI_DEFAULTS,experiment:"robustVOI",seed,groups,u:[groups.map(()=>.03+.29*r()),groups.map(()=>.68+.30*r())],rho:groups.map(()=>.1+.8*r()),prior:.08+.84*r(),drop:.15,m:[500,2000,10000,50000][(i>>2)%4],alpha:.05,b:6,f:2,d:.1,c:1.25,safetyRisk:1.25,safeRiskCap:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,queryBudget:Math.min(N,1+(i>>4)%N),voiTime:1+(i>>1)%7,voiUnits:1+(i>>3)%7,queryCost:.05,waitCost:[0,.01,.04,.12][(i>>3)%4],voiTV:[0,.005,.02,.08][(i>>4)%4],voiShift:[0,.005,.05,.2][(i>>6)%4],voiGlobal:i%8===7?"class_errors":"pointwise",safeFN:.05,safeFP:.1,steps:100,voiSources:Array.from({length:N},(_,j)=>({name:"A"+(j+1),cost:.005+.18*r(),delay:1+Math.floor(3*r()),units:1+Math.floor(2*r()),drop0:.02+.28*r(),drop1:.02+.28*r()}))};
 if(!control)return c;
 const n=i===5?6:2;
 return {...c,groups:Array(n).fill(1),u:[Array(n).fill(0),Array(n).fill(1)],rho:Array(n).fill(0),m:50000,prior:.5,queryBudget:i===1?0:n,voiTime:i===2?0:n,voiUnits:i===3?0:n,voiTV:i===4?1:0,voiShift:0,waitCost:0,safeAction0:i!==6,safeAction1:i!==6,voiGlobal:"pointwise",voiSources:Array.from({length:n},(_,j)=>({name:"A"+(j+1),cost:j===0?.3:.001,delay:1,units:1,drop0:0,drop1:0}))};
}
export function runConfig(i,reps=20,control=false){
 const c=config(i,control),runs=[];
 for(let rep=0;rep<reps;rep++){
  const r=robustVOIStudy(c,rep);
  const a=r.summary.find(v=>v.policy==="active_robust"),b=r.summary.find(v=>v.policy==="cyclic_robust"),selected=r.summary.find(v=>v.selected);
  if(a.rectangularUpper>b.rectangularUpper+1e-8||r.summary.some(v=>v.eligible&&selected.fixedUpper>v.fixedUpper+1e-8))throw Error("Robust criterion dominance failed");
  for(const p of r.summary){
   if(r.nominalAudit.eventContained&&(p.violation>1e-9||p.loss>p.rectangularUpper+1e-8))throw Error("Nominal rectangular premise violation");
   if(r.nominalAudit.tvContained&&p.loss>p.fixedUpper+1e-8)throw Error("Nominal fixed TV premise violation");
   if(r.stressAudit.eventContained&&(p.stressViolation>1e-9||p.stressLoss>p.rectangularUpper+1e-8))throw Error("Stress rectangular premise violation");
   if(r.stressAudit.tvContained&&p.stressLoss>p.fixedUpper+1e-8)throw Error("Stress fixed TV premise violation");
  }
  if(control){
   if(i===0&&r.policies.find(v=>v.mode==="active_robust").root.query!==1)throw Error("Cheap informative source not selected");
   if([1,2,3].includes(i)&&r.policies.some(v=>v.root.query!==null))throw Error("Resource gate bypassed");
   if(i===4&&r.summary.some(v=>v.coverage>1e-9))throw Error("Full TV uncertainty should force escalation");
   if(i===5&&r.states.length!==4**6)throw Error("Six-source enumeration incomplete");
   if(i===6&&r.summary.some(v=>v.coverage>1e-9))throw Error("Technical prohibition bypassed");
  }
  runs.push(r);
 }
 return {i,control,runs};
}
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>sum(a)/a.length;
export function compactConfig(row){
 return {i:row.i,control:row.control,runs:row.runs.map(r=>({rep:r.rep,summary:r.summary,selected:r.selected,nominalAudit:r.nominalAudit,stressAudit:r.stressAudit,externalTVValid:r.externalTVValid,shiftTV:r.shiftTV,root:r.policies.find(p=>p.mode==="active_robust").rootOptions.map(o=>({query:o.query,minimaxVOI:o.minimaxVOI,uniformVOILower:o.uniformVOILower}))}))};
}
export function summarizeCampaign(rows){
 const all=rows.flatMap(r=>r.runs),metric=(p,k)=>mean(all.map(r=>r.summary.find(v=>v.policy===p)[k])),modes=all[0].summary.map(v=>v.policy);
 const compare=(a,b,k)=>{const d=all.map(r=>r.summary.find(v=>v.policy===a)[k]-r.summary.find(v=>v.policy===b)[k]);return {mean:mean(d),improved:d.filter(v=>v< -1e-8).length,worse:d.filter(v=>v>1e-8).length,tied:d.filter(v=>Math.abs(v)<=1e-8).length};};
 const selected=all.map(r=>r.summary.find(v=>v.selected)),base=all.map(r=>r.summary.find(v=>v.policy==="cyclic_nominal")),diff=selected.map((r,i)=>r.loss-base[i].loss);
 // Independent configuration is the unit for cross-design contrasts, not each
 // of the 20 calibrations. No population inference from a deterministic grid.
 const byConfig=rows.map(r=>mean(r.runs.map(v=>v.summary.find(p=>p.selected).loss-v.summary.find(p=>p.policy==="cyclic_nominal").loss)));
 return {configurations:rows.length,runs:all.length,seed:ROOT,policies:modes.map(policy=>({policy,...Object.fromEntries(["loss","stressLoss","coverage","stressCoverage","queries","delay","fixedUpper","rectangularUpper","fn","fp"].map(k=>[k,metric(policy,k)]))})),selected:{counts:Object.fromEntries(modes.map(p=>[p,all.filter(r=>r.selected===p).length])),meanLoss:mean(selected.map(v=>v.loss)),meanStressLoss:mean(selected.map(v=>v.stressLoss)),meanCoverage:mean(selected.map(v=>v.coverage)),meanQueries:mean(selected.map(v=>v.queries)),meanFixedUpper:mean(selected.map(v=>v.fixedUpper)),vsCyclicNominal:{mean:mean(diff),improved:diff.filter(v=>v< -1e-8).length,worse:diff.filter(v=>v>1e-8).length,tied:diff.filter(v=>Math.abs(v)<=1e-8).length,configurationMeanImproved:byConfig.filter(v=>v< -1e-8).length,configurationMeanWorse:byConfig.filter(v=>v>1e-8).length}},activeVsCyclicRobust:compare("active_robust","cyclic_robust","rectangularUpper"),activeVsNominal:compare("active_robust","active_nominal","loss"),positiveUniformRoot:all.filter(r=>r.root.some(v=>v.uniformVOILower>1e-8)).length,positiveMinimaxRoot:all.filter(r=>r.root.some(v=>v.minimaxVOI>1e-8)).length,nominalEventContained:all.filter(r=>r.nominalAudit.eventContained).length,nominalTVContained:all.filter(r=>r.nominalAudit.tvContained).length,stressEventContained:all.filter(r=>r.stressAudit.eventContained).length,stressTVContained:all.filter(r=>r.stressAudit.tvContained).length,externalTVValid:all.filter(r=>r.externalTVValid).length,nominalViolationRuns:selected.filter(v=>v.violation>1e-9).length,stressViolationRuns:selected.filter(v=>v.stressViolation>1e-9).length};
}
if(process.argv[1]?.endsWith("e2-robust-voi-campaign.mjs")){
 const [out="e246-results",first="0",last="256",reps="20",mode="confirm"]=process.argv.slice(2),a=Number(first),b=Number(last),R=Number(reps),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?7:256)||!Number.isInteger(R)||R<1||R>20||!["confirm","controls"].includes(mode))throw Error("Invalid campaign bounds");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const r=runConfig(i,R,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(r));rows.push(compactConfig(r));console.log("E2.46 CONFIG "+i);}
 const summary=summarizeCampaign(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary,null,2));fs.writeFileSync(path.join(out,"compact.json"),JSON.stringify(rows));console.log("E2.46 SUMMARY "+JSON.stringify(summary));
}
