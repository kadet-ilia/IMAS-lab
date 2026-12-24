// Frozen integrated E2.37–42 experiment: 128 different configurations,
// three epochs, independent calibration, prior audit and target validation.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {SOURCE_DEFAULTS} from "../../gui/src/automaticDecisions/robustSources.js";
import {JC_DEFAULTS,jointSafeStudy} from "../../gui/src/automaticDecisions/jointSafeCertificate.js";
export const ROOT=20261267;
export function config(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),groups=i%2?[2,2]:[2,3],strict=i>>6===1,stratum=(i>>1)%4;
 const c={...BASE,...SAFE_DEFAULTS,...SOURCE_DEFAULTS,...JC_DEFAULTS,seed,reps:1,groups,u:[groups.map(()=>.01+.12*r()),groups.map(()=>.87+.12*r())],rho:groups.map(()=>.005+.08*r()),prior:.15+.65*r(),drop:.02+.15*r(),m:[10000,30000,60000,100000][(i>>3)%4],jcAudit:[2000,8000,20000][i%3],safeValidationN:[2000,8000,20000][(i>>2)%3],jcEpochs:3,jcHidden:[0,.015,.05,.12][(i>>3)%4],jcMask:[0,.01,.03,.10][(i>>4)%4],jcDrift:.015,jcActualDrift:stratum===2?.18:.008,jcPriorChange:.05,jcActualPriorChange:stratum===3?.25:.035,sourceCount:3,sourceBadBudget:1,sourceBadActual:stratum===1?2:1,sourceSeverity:.8,sourceLabelBound:.002,sourceHuberBound:.002,b:6,f:2,d:.1,c:1.25,safeRiskCap:1.25,safeMinDelivered:1,safeLevels:4,safeFN:strict?.01:.10,safeFP:strict?.05:.20,safeCoverage:strict?.85:.30,jcEndFN:strict?.05:.2,jcEndFP:strict?.05:.2,jcFail:.05,jcRisk:2,jcOperatorFN:.02,jcOperatorFP:.02,jcOperatorFailure:.01};
 if(!control)return c;
 const a={...c,groups:[1],u:[[0],[1]],rho:[0],prior:.5,drop:0,m:100000,jcAudit:100000,safeValidationN:100000,jcEpochs:1,jcHidden:0,jcMask:0,jcDrift:0,jcActualDrift:0,jcPriorChange:0,jcActualPriorChange:0,sourceBadActual:0,sourceLabelBound:0,sourceHuberBound:0,safeFN:.01,safeFP:.05,safeCoverage:.85,jcEndFN:.1,jcEndFP:.1,jcFail:.1,jcRisk:2};
 if(i===1)return {...a,safeAction0:false,safeAction1:false};
 if(i===2)return {...a,jcHidden:1,jcMask:1,drop:1};
 if(i===3)return {...a,sourceBadActual:2,sourceSeverity:1};
 if(i===4)return {...a,jcActualPriorChange:.2};
 if(i===5)return {...a,jcActualDrift:.3};
 if(i===6)return {...a,jcRisk:0};
 if(i===7)return {...a,jcEpochs:2,groups:[1,1],u:[[0,0],[1,1]],rho:[0,0],jcMask:.05,jcDrift:.01,jcActualDrift:.005};
 return a;
}
export function runConfig(i,control=false){
 const c=config(i,control),r=jointSafeStudy(c),eps=1e-8;
 if(r.epochs.length!==c.jcEpochs||r.epochs.some(e=>e.fit.candidates.some(v=>v.actions.some((a,j)=>a!==2&&a!==e.fit.decision[j].safe))))throw Error("Policy violates technical predicate");
 for(const e of r.epochs){
  const a=e.fit.candidates.find(v=>v.id===e.fit.selected);
  if(a&&(!a.feasible||!e.fit.compatible)||!a&&e.fit.candidates.some(v=>v.feasible))throw Error("Selection inconsistent");
  if(e.scope&&e.covered&&e.violation!==null&&e.violation>eps)throw Error("Bound violation on covered calibration: "+i+" "+e.violation);
 }
 if(control){
  if(i===0&&r.epochs[0].fit.selected===null)throw Error("Perfect source should certify");
  if([1,2,6].includes(i)&&r.epochs.some(e=>e.fit.selected!==null))throw Error("Expected no candidate "+i);
  if([3,4,5].includes(i)&&r.epochs.some(e=>e.scope))throw Error("Scope stress missed "+i);
 }
 return {i,control,result:r};
}
export function summarize(rows){
 const a=rows.flatMap(v=>v.result.summary.map(s=>({...s,strict:v.result.appliedModel.safeCoverage===.85}))),sum=(z,k)=>z.reduce((s,v)=>s+(v[k]??0),0);
 const agg=z=>({epochs:z.length,inScope:z.filter(v=>v.scope).length,covered:z.filter(v=>v.covered).length,selected:z.filter(v=>v.selected!==null).length,selectedInScope:z.filter(v=>v.scope&&v.selected!==null).length,selectedOutside:z.filter(v=>!v.scope&&v.selected!==null).length,violations:z.filter(v=>v.violation!==null&&v.violation>1e-8).length,violationsInScope:z.filter(v=>v.scope&&v.violation!==null&&v.violation>1e-8).length,compatible:z.filter(v=>v.compatible).length,candidates:sum(z,"eligible")});
 return {seed:ROOT,configurations:rows.length,overall:agg(a),strict:agg(a.filter(v=>v.strict)),relaxed:agg(a.filter(v=>!v.strict))};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out="e2-joint-safe",aa="0",bb="128",mode="campaign"]=process.argv.slice(2),a=Number(aa),b=Number(bb),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?8:128))throw Error("Invalid range");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const z=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(z));rows.push({i,result:{summary:z.result.summary,appliedModel:z.result.appliedModel}});console.log("JOINT_SAFE_CONFIG "+i);}
 const s=summarize(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(s,null,2));console.log("JOINT_SAFE_SUMMARY "+JSON.stringify(s));
}
