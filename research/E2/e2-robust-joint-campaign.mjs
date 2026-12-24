// Frozen E2.48 deterministic campaign: distinct configurations, common laws
// across every policy and both staffing designs. No duplicate Monte Carlo runs.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {JQ_DEFAULTS,robustJointQueue} from "../../gui/src/automaticDecisions/robustJointQueue.js";
export const ROOT=20261261;
const clip=(x,l,h)=>Math.min(h,Math.max(l,x));
const law=(u0,u1,drop0,drop1,operators)=>({u0,u1,drop0,drop1,operators});
const op=(fn=0,fp=0,success=1,cost=0)=>({fn,fp,success,cost});
export function config(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),H=[2,3,4,6][i%4],N=H<=3?2:3,shift=[0,.05,.15,.25][(i>>2)%4],strict=!!(i>>6&1);
 const jobs=Array.from({length:N},(_,j)=>{const a=j===0?0:Math.min(H-1,Math.floor(r()*Math.min(3,H))),p=.08+.84*r();return {arrival:a,deadline:Math.min(H,a+1+Math.floor(r()*(H-a))),p:[p,clip(p+(j%2?shift:-shift),.02,.98)]};});
 const u0=.015+.22*r(),u1=.77+.215*r(),d0=.02+.2*r(),d1=.02+.2*r(),fn=.005+.065*r(),fp=.005+.065*r(),success=.92+.08*r(),price=.05+.25*r();
 const A=law(u0,u1,d0,d1,[op(fn,fp,success,price),op(fn/2,fp/2,Math.min(1,success+.02),price+.08)]);
 const B=law(clip(u0+shift/2,0,1),clip(u1-shift/2,0,1),clip(d0+shift/2,0,1),clip(d1+shift,0,1),[op(clip(fn+shift/2,0,1),clip(fp+shift/2,0,1),clip(success-shift/2,0,1),price),op(clip(fn/2+shift/4,0,1),clip(fp/2+shift/4,0,1),clip(success-shift/4,0,1),price+.08)]);
 const calendar=Array.from({length:H},(_,t)=>[!(i>>4&1)||r()>.2,!(i>>5&1)||r()>.3,true]);
 let c={...BASE,...SAFE_DEFAULTS,...JQ_DEFAULTS,queueExperiment:"robustJoint",seed,jqHorizon:H,jqJobs:jobs,jqLaws:[A,B],jqCalendar:calendar,jqBudget:1+(i>>3)%3,jqQueue:(i>>4)%3,jqQueryCost:.01+.13*r(),jqStaffCost:[.03,.15,.4,.8][(i>>2)%4],queueWaitCost:.005+.08*r(),failureCost:.2+.8*r(),b:3+3*r(),f:1+2*r(),d:.03+.15*r(),c:1.25,safetyRisk:.9,safeRiskCap:.9,safeMinDelivered:i%3===0?1:0,safeAction0:true,safeAction1:true,safeFN:strict?.01:.25,safeFP:strict?.05:.3,jqEndFN:strict?.05:.35,jqEndFP:strict?.05:.35,failureLimit:strict?.03:.2,requiredCoverage:strict?.85:[0,.2,.4,.6][(i>>3)%4],riskLimit:strict?1:1.6,jqPenalty:4,jqMaxNodes:50000,jqExact:true};
 if(!control)return c;
 const perfect=law(0,1,0,0,[op(0,0,1,.3),op(0,0,1,.3)]);
 c={...c,jqHorizon:1,jqJobs:[{arrival:0,deadline:1,p:[.5,.5]}],jqLaws:[perfect,perfect],jqCalendar:[[true,true,true]],jqBudget:1,jqQueue:1,jqQueryCost:.02,jqStaffCost:1,queueWaitCost:0,failureCost:.1,b:1,f:1,d:0,c:.5,safetyRisk:.5,safeRiskCap:.5,safeMinDelivered:1,safeAction0:true,safeAction1:true,safeFN:0,safeFP:0,jqEndFN:0,jqEndFP:0,failureLimit:0,requiredCoverage:1,riskLimit:2,jqPenalty:4};
 if(i===1)c={...c,jqCalendar:[[false,false,false]],jqBudget:0,safeAction0:false,safeAction1:false};
 if(i===2){const z=law(0,1,0,0,[op(),op()]);c={...c,jqJobs:[{arrival:0,deadline:1,p:[.5,.5]},{arrival:0,deadline:1,p:[.5,.5]}],jqLaws:[z,z],jqCalendar:[[false,true,true]],jqBudget:0,safeAction0:false,safeAction1:false,requiredCoverage:0,jqStaffCost:.05};}
 if(i===3){const z=law(0,1,1,1,[op(),op()]);c={...c,jqJobs:[{arrival:0,deadline:1,p:[.8,.8]}],jqLaws:[z,z],jqCalendar:[[true,false,false]]};}
 if(i===4){const z=law(1,0,0,0,[op(),op()]);c={...c,jqLaws:[perfect,z],jqCalendar:[[true,false,false]]};}
 if(i===5)c={...c,jqHorizon:2,jqCalendar:[[false,false,false],[true,true,true]],jqBudget:0,safeAction0:false,safeAction1:false};
 if(i===6)c={...c,riskLimit:0};
 if(i===7){const z=law(0,1,0,0,[op(),op()]);c={...c,jqJobs:[{arrival:0,deadline:1,p:[.5,.5]},{arrival:0,deadline:1,p:[.5,.5]}],jqLaws:[z,z],jqCalendar:[[true,true,true]],jqQueue:0,requiredCoverage:.5,jqStaffCost:2};}
 if(i===8)c={...c,jqJobs:[{arrival:0,deadline:1,p:[.15,.15]}],jqBudget:0,requiredCoverage:0};
 if(i===9)c={...c,jqHorizon:3,jqJobs:[{arrival:1,deadline:2,p:[.5,.5]},{arrival:2,deadline:3,p:[.5,.5]}],jqCalendar:[[false,false,false],[true,false,false],[true,false,false]],jqBudget:2};
 return c;
}
export function runConfig(i,control=false){
 const c=config(i,control),r=robustJointQueue(c),s=r.summary,sel=s.find(v=>v.selected),best=s.find(v=>v.unconstrained);
 if(s.filter(v=>v.unconstrained).length!==1||s.filter(v=>v.selected).length!==+(r.selected!==null)||r.lowerBound>r.upperBound+1e-8||sel&&!sel.feasible)throw Error("Invalid selection");
 if(sel&&s.some(v=>v.feasible&&v.upperRisk<sel.upperRisk-1e-8))throw Error("Constrained candidate not optimal");
 if(s.some(v=>v.upperRisk<best.upperRisk-1e-8)||r.policies.some(p=>p.vertices.some(v=>Math.abs(v.completed-1)>1e-8||Math.abs(v.failed-v.rejected-v.deadlineFail-v.serviceFail)>1e-8)))throw Error("Accounting failure");
 if(control){
  const expected=[.02,.6,.025,.9,.6,.6,.02,.01,.15,.02][i];
  if(Math.abs(r.upperBound-expected)>1e-7)throw Error("Analytic optimum "+i+": "+r.upperBound+" expected "+expected);
  if([1,3,4,5,6].includes(i)&&r.status!=="proven_infeasible")throw Error("Expected exact infeasibility "+i);
  if([0,2,7,8,9].includes(i)&&!sel)throw Error("Expected feasible "+i);
  if(i===2&&!sel.reserve||i===7&&sel.reserve)throw Error("Staff selection");
  if(i===8&&Math.abs(sel.upperRisk-.3)>1e-7)throw Error("M15 must prevent automatic miss");
 }
 return {i,control,result:r};
}
export function compact(z){
 const r=z.result,s=r.summary,sel=s.find(v=>v.selected)??null,best=s.find(v=>v.unconstrained),edf=s.filter(v=>v.policy.endsWith("/EDF")).reduce((a,b)=>a.upperRisk<b.upperRisk?a:b),fe=s.filter(v=>v.policy.endsWith("/EDF")&&v.feasible);
 return {i:z.i,control:z.control,H:r.appliedModel.jqHorizon,N:r.appliedModel.jobs.length,strict:r.appliedModel.requiredCoverage===.85&&r.appliedModel.safeFN===.01,lower:r.lowerBound,upper:r.upperBound,gap:r.optimalityGap,constrainedLower:r.constrainedLower,constrainedUpper:r.constrainedUpper,constrainedGap:r.constrainedGap,status:r.status,selected:sel,best,edf,edfFeasible:fe.length>0,designs:r.designs,pareto:r.pareto,policies:s};
}
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null;
export function summarize(rows){
 const agg=a=>{const s=a.filter(v=>v.selected),e=a.filter(v=>v.designs.every(d=>d.exact.status==="exact")),eps=1e-7;
 return {configurations:a.length,designs:2*a.length,policies:sum(a.map(v=>v.policies.length)),feasible:s.length,provenInfeasible:a.filter(v=>v.status==="proven_infeasible").length,unresolved:a.filter(v=>v.status==="no_feasible_candidate").length,exact:e.length,meanGap:mean(a.map(v=>v.gap)),meanUpper:mean(a.map(v=>v.upper)),meanEDFRisk:mean(a.map(v=>v.edf.upperRisk)),improvedVsEDF:a.filter(v=>v.upper<v.edf.upperRisk-eps).length,worseVsEDF:a.filter(v=>v.upper>v.edf.upperRisk+eps).length,edfFeasible:a.filter(v=>v.edfFeasible).length,additionalFeasible:s.filter(v=>!v.edfFeasible).length,reserveSelected:s.filter(v=>v.selected.reserve).length,meanConstrainedGap:mean(s.map(v=>v.constrainedGap)),meanSelectedUpper:mean(s.map(v=>v.selected.upperRisk)),meanSelectedCoverage:mean(s.map(v=>v.selected.coverageLower)),meanSelectedFN:mean(s.map(v=>v.selected.fn)),meanSelectedFP:mean(s.map(v=>v.selected.fp)),meanSelectedFailed:mean(s.map(v=>v.selected.failed)),dualLift:sum(a.map(v=>v.designs.filter(d=>d.constrainedLower>d.lower+eps).length)),exactFeasible:e.filter(v=>v.selected).length,exactInfeasible:e.filter(v=>v.status==="proven_infeasible").length};};
 return {seed:ROOT,overall:agg(rows),byH:[...new Set(rows.map(v=>v.H))].sort((a,b)=>a-b).map(H=>({H,...agg(rows.filter(v=>v.H===H))})),byGate:[false,true].filter(k=>rows.some(v=>v.strict===k)).map(strict=>({strict,...agg(rows.filter(v=>v.strict===strict))}))};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out="e248-results",aa="0",bb="128",mode="campaign"]=process.argv.slice(2),a=Number(aa),b=Number(bb),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?10:128)||!["campaign","controls"].includes(mode))throw Error("Invalid campaign bounds");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const r=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(r));rows.push(compact(r));console.log("E2.48 CONFIG "+i);}
 fs.writeFileSync(path.join(out,"compact.json"),JSON.stringify(rows));const z=summarize(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(z,null,2));console.log("E2.48 SUMMARY "+JSON.stringify(z));
}
