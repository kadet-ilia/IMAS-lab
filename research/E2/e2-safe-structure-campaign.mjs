// Frozen E2.45 campaign: common trajectories, no selection on confirmation outcomes.
import fs from "node:fs";
import path from "node:path";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {STRUCT_SAFE_DEFAULTS,safeStructureStudy} from "../../gui/src/automaticDecisions/safeStructure.js";
const ROOT=20261255;
export function campaignConfig(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),groups=i%4===0?[1,1]:i%4===1?[2,1]:[2,2];
 const c={...BASE,...SAFE_DEFAULTS,...STRUCT_SAFE_DEFAULTS,seed,experiment:"regroup",structGate:"pareto_safe",structTrigger:"periodic",groups,u:[groups.map(()=>.01+.12*r()),groups.map(()=>.87+.12*r())],rho:groups.map(()=>.1+.75*r()),prior:.35+.3*r(),drop:.02+.18*r(),b:6,f:2,d:.1,c:1.25,alpha:.05,steps:[3600,5200,7400,9800][i%4],structSearch:i%3===0?"exact":"graph",structMax:groups.reduce((a,b)=>a+b,0),structBlock:[300,500,700,900][i%4],structEvidenceMax:[600,900,1200,1600][i%4],structCheck:[150,300,300,400][i%4],structPeriod:200,structDwell:0,structPaybackHorizon:[600,1000,1200,1600][i%4],structEconomyStableHorizon:[600,1000,1200,1600][i%4],structSafeMaxCandidates:16,structAuditBase:i%2?.8:1,structAuditCost:.01,structEconomyGroupCost:[.02,.15,.5,1.5][i>>2&3],structSafeCommCost:.01,structSafeCompCost:.001,structEconomySearchCost:1,structEconomyFixedCost:1,structReconf:2,structEconomyDiscount:.999,structEconomyMinNPV:0,structEconomyRiskIncrease:.10,structEconomyDrift:0,structSafeTV:i%8===7?.01:0,safeFN:i%3===0?.01:.05,safeFP:i%3===0?.05:.10,safeCoverage:i%3===0?.85:.50,safeRiskCap:1.25,structSafeRiskLimit:1.25,safeMinDelivered:1,safeAction0:true,safeAction1:true,delay:[0,5,20,50][i%4],changeAt:.35,structReps:1,structRiskWeight:1,structCoverageWeight:.25,structDependenceWeight:.5,structCostWeight:.05,structReconfWeight:.05};
 if(!control)return c;
 return {...c,groups:[1,1],u:[[0,0],[1,1]],rho:[0,0],prior:.5,drop:0,structMax:2,structSearch:"exact",structSafeMaxCandidates:4,steps:6500,structBlock:1000,structCheck:200,structEvidenceMax:1200,structPaybackHorizon:1000,structEconomyStableHorizon:1000,structPeriod:200,delay:5,structAuditBase:1,structSafeTV:0,safeFN:.10,safeFP:.10,safeCoverage:.8,safeAction0:i!==1,safeAction1:i!==1,structSafeRiskLimit:1.25,structEconomyGroupCost:i===0?10:0,structSafeCommCost:0,structSafeCompCost:0,structEconomyFixedCost:i===2?1000:1,structEconomyRiskIncrease:.1,structReconf:0,structEconomySearchCost:0,structAuditCost:0};
}
export function runConfig(i,control=false){
 const c=campaignConfig(i,control),runs=[0,1].map(shift=>safeStructureStudy(c,{kind:"regroup",rep:0,shift}));
 if(control){
  if(i===0&&runs.some(r=>!r.commits.some(v=>v.policy===4&&v.comparison&&v.comparison.accepted)))throw Error("Positive economic control did not admit");
  if(i===1&&runs.some(r=>r.events.some(v=>v.actions.some(a=>a!==2))))throw Error("Technical prohibition bypassed");
  if(i===2&&runs.some(r=>r.commits.some(v=>v.policy===4&&v.comparison)))throw Error("Negative economic control admitted");
 }
 for(const r of runs){
  if(r.events.length!==c.steps||r.summary.length!==5)throw Error("Incomplete trajectory");
  if(r.commits.some(z=>z.endExclusive-z.start>Math.min(c.structPaybackHorizon,c.structEconomyStableHorizon)))throw Error("Lifetime exceeded");
  if(r.commits.some(z=>z.comparison&&(!z.comparison.accepted||z.comparison.lowerNPV<=c.structEconomyMinNPV)))throw Error("Economic gate bypassed");
 }
 return {i,control,runs};
}
export function summarizeCampaign(rows){
 const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>sum(a)/a.length;
 const perShift=shift=>{
  const runs=rows.map(v=>v.runs[shift]),summary=runs.map(r=>r.summary),paired=(a,b,k)=>{const v=summary.map(r=>r[a][k]-r[b][k]);return {mean:mean(v),sd:v.length>1?Math.sqrt(sum(v.map(x=>(x-mean(v))**2))/(v.length-1)):null,negative:v.filter(x=>x< -1e-10).length,positive:v.filter(x=>x>1e-10).length,zero:v.filter(x=>Math.abs(x)<=1e-10).length};};
  const economic=runs.flatMap(r=>r.commits.filter(z=>z.policy===4&&z.comparison));
  return {runs:runs.length,requests:sum(runs.map(r=>r.events.length)),policies:summary[0].map((p,j)=>({policy:p.policy,meanLoss:mean(summary.map(r=>r[j].loss)),meanCoverage:mean(summary.map(r=>r[j].coverage)),changes:sum(summary.map(r=>r[j].changes)),nominalRequests:sum(summary.map(r=>r[j].certifiedRequests)),applicableRequests:sum(summary.map(r=>r[j].applicableRequests)),violationRequests:sum(summary.map(r=>r[j].violationRequests))})),economicVsRefit:{loss:paired(4,1,"loss"),coverage:paired(4,1,"coverage")},paretoVsCMI:{loss:paired(3,2,"loss"),coverage:paired(3,2,"coverage")},economicVsPareto:{loss:paired(4,3,"loss")},economic:{proposals:sum(runs.map(r=>r.proposals.length)),admissions:economic.length,positiveRealized:economic.filter(z=>z.realizedNPV>0).length,applicable:economic.filter(z=>z.oracleApplicable).length,intervalViolations:economic.filter(z=>z.oracleIntervalViolation).length}};
 };
 return {configurations:rows.length,seed:ROOT,null:perShift(0),shift:perShift(1)};
}
if(process.argv[1]?.endsWith("e2-safe-structure-campaign.mjs")){
 const [out="safe-structure-results",first="0",last="128",mode="pilot"]=process.argv.slice(2),a=Number(first),b=Number(last),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?3:128)||!["pilot","controls"].includes(mode))throw Error("Invalid campaign bounds");
 fs.mkdirSync(out,{recursive:true});
 const rows=[];for(let i=a;i<b;i++){const r=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(r));rows.push(r);console.log("E2.45 CONFIG "+i);}
 const summary=summarizeCampaign(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary,null,2));console.log("E2.45 SUMMARY "+JSON.stringify(summary));
}
