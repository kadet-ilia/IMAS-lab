import {GatewayError} from "../core/gateway.mjs";
import {canonicalJSON} from "./canonical.mjs";
import {VERSION as GENERAL_VERSION} from "../../gui/src/automaticDecisions/kernel.js";
import {runEvidence,presentationResults} from "../../gui/src/automaticDecisions/generalAcceptance.js";
import {MC_VERSION,validateMC,checkpointPlan} from "../../gui/src/automaticDecisions/monteCarlo.js";
import {requireMCCompletion} from "../../gui/src/automaticDecisions/p2SeriesEvidence.js";
import {STUDY_VERSION,studyPlan,summarizeStudy} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {normalizeMCRow} from "../../gui/src/automaticDecisions/mcResults.js";
import {METRIC_CATALOG,METRIC_ALIASES} from "../../gui/src/automaticDecisions/metricCatalog.js";
const fail=code=>{throw new GatewayError(code);};
const finite=Number.isFinite,near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
const same=(a,b)=>canonicalJSON(a)===canonicalJSON(b);
const esc=k=>String(k).replaceAll("~","~0").replaceAll("/","~1");
const modes={mcExtended:"A1",sensitivity:"A2",robustness:"A3",optimization:"A4",dynamics:"A5",queue:"A6"};
const probabilities=new Set(["coverage","miss","false","fn","fp","correctAuto","autoError","violation","escalation","correct_auto","error_given_auto","miss_given_threat","false_given_no_threat","true_positive","true_negative","detectionRate","falseAlarm","failureAll","failureOperator","rejectOperator","timeoutOperator","slaSuccess","timelyCorrect","operatorRate","servedRate","autoFN","autoFP","endFN","endFP"]);
const nativeFields=["coverage","loss","miss","false","fn","fp","correctAuto","autoError","violation","escalation","correct_auto","error_given_auto","miss_given_threat","false_given_no_threat","true_positive","true_negative","detectionRate","falseAlarm","alarmDelay","failureAll","failureOperator","rejectOperator","timeoutOperator","slaSuccess","timelyCorrect","operatorRate","servedRate","autoFN","autoFP","endFN","endFP","Lq","Wq","W","meanWait","meanQueue","wait","delay","expectedLoss","stressLoss","stressCoverage"];
function emit(out,{metric,scope,value,source,kind="reported_value",unit,denominator,lower=null,upper=null,alpha=null,assumptions=[]}){
 if(value!==null&&!finite(value))fail("INVALID_METRIC_VALUE");
 if(lower!==null&&!finite(lower)||upper!==null&&!finite(upper)||lower!==null&&upper!==null&&lower>upper)fail("INVALID_INTERVAL");
 out.push({metric,scope,unit,denominator,kind:value===null&&lower===null&&upper===null?"undefined":kind,value,lower,upper,alpha,assumptions,sources:Array.isArray(source)?source:[source]});
}
function scopeOf(row,area,group,i){
 const coords={};
 for(const k of ["x","y","B","n","N","rep","reps","cost","family","stress","shift","phase","policy","algorithm","decisionMethod","load","sla","roster","status","assumptionsValid","certificateScope","complete","kind","factor","metric"])if(Object.hasOwn(row,k)&&(row[k]===null||["string","number","boolean"].includes(typeof row[k])))coords[k]=row[k];
 return {group,area,scenario:row.scenario===undefined?area+":"+group:String(row.scenario),method:row.method===undefined?typeof row.policy==="string"?row.policy:null:String(row.method),baseline:row.baseline===undefined?null:String(row.baseline),runs:Number.isSafeInteger(row.reps)?row.reps:null,row:i,coordinates:coords};
}
function rows(out,table,area,group,path,{general=false}={}){
 if(!Array.isArray(table))fail("INVALID_SOURCE");
 table.forEach((row,i)=>{
  if(!row||typeof row!=="object"||Array.isArray(row))fail("INVALID_SOURCE");
  const scope=scopeOf(row,area,group,i);
  for(const k of nativeFields){
   if(!Object.hasOwn(row,k)||!(row[k]===null||finite(row[k])))continue;
   const descriptor=METRIC_CATALOG[METRIC_ALIASES[k]??k];
   const unit=general?descriptor?.unit??"native":probabilities.has(k)||k==="stressCoverage"?"fraction":"native";
   const denominator=general?descriptor?.denominator??"native table row":"native row and configured sub-study; no cross-mode equivalence";
   if((unit==="fraction"||unit==="probability")&&finite(row[k])&&(row[k]<-1e-8||row[k]>1+1e-8))fail("INVALID_METRIC_VALUE");
   emit(out,{metric:k,scope,value:row[k],source:path+"/"+i+"/"+esc(k),unit,denominator,kind:general?"estimate":"reported_value",assumptions:general?["Synthetic test law; no operational certificate."]:["Native table value, no independent estimator or confidence interpretation assigned."]});
  }
 });
}
export function isNativeE2(r){return r.modelVersion===GENERAL_VERSION&&r.id==="uncertainty"||r.version===MC_VERSION||r.version===STUDY_VERSION;}
export function extractNativeE2(r,out,limitations){
 if(r.modelVersion===GENERAL_VERSION&&r.id==="uncertainty"){
  if(r.complete!==true||r.runEvidence?.complete!==true||r.metricIntegrity?.valid!==true||!Array.isArray(r.records))fail("INCOMPLETE_SOURCE");
  const audit=runEvidence(r.config,r.records,"complete");
  if(!audit.complete||audit.completed!==r.runEvidence.completed||audit.total!==r.runEvidence.total)fail("SOURCE_AUDIT_FAILED");
  const rebuilt=presentationResults(r.records,r.config.alpha,audit);
  if(!same(rebuilt.tables,r.tables)||!same(rebuilt.raw,r.raw))fail("SOURCE_AUDIT_FAILED");
  for(const [key,table] of Object.entries(r.tables)){
   if(key==="paired"){
    table.forEach((row,i)=>{
     const scope=scopeOf({...row,method:6},"A1","paired",i),source="/tables/paired/"+i,assumptions=["Baseline minus M6 matched loss; Bonferroni Student approximation over native family of "+row.family+" comparisons."];
     emit(out,{metric:"loss_difference",scope,value:row.difference,unit:"cost/request",denominator:"matched calibration pairs",source:source+"/difference",kind:"estimate",assumptions});
     if(finite(row.lower)&&finite(row.upper))emit(out,{metric:"loss_difference",scope,value:null,lower:row.lower,upper:row.upper,alpha:r.config.alpha,unit:"cost/request",denominator:"matched calibration pairs",source:[source+"/lower",source+"/upper"],kind:"confidence_interval",assumptions});
    });
   }else if(["fixed","matched","validity","sensitivity","cost","validation"].includes(key))rows(out,table,"A1",key,"/tables/"+key,{general:true});
  }
  limitations.push("E2 A1: original general export, complete plan and arithmetic audit repeated, tables reconstructed. Paired loss intervals use native Bonferroni family; field validity not established.");
  return "A1_general";
 }
 if(r.version===MC_VERSION){
  const c=validateMC(r.config);requireMCCompletion(r,checkpointPlan(c.samples),c.samples);
  if(!near(r.confidence,1-c.mcAlpha))fail("SOURCE_AUDIT_FAILED");
  const cap=Math.max(c.b,c.f,c.d,c.c),half=Math.sqrt(Math.log(16*r.plannedLooks.length/c.mcAlpha)/(2*r.n));
  for(const method of [6,7]){
   const h=r.hist?.[method];
   if(!Array.isArray(h)||h.length!==2||h.some(a=>!Array.isArray(a)||a.length!==3||a.some(v=>!Number.isSafeInteger(v)||v<0))||h.flat().reduce((a,b)=>a+b,0)!==r.n)fail("SOURCE_AUDIT_FAILED");
   const coverage=(h[0][0]+h[0][1]+h[1][0]+h[1][1])/r.n,miss=h[1][0]/r.n,fp=h[0][1]/r.n;
   const values={coverage,miss,false:fp,loss:c.b*miss+c.f*fp+c.d*h[1][1]/r.n+c.c*(1-coverage)};
   r.checkpoints.forEach((row,i)=>{
    if(row.n!==r.n||row.method!==method)return;
    const value=values[row.metric],scale=row.metric==="loss"?cap:1;
    if(!near(value,row.estimate)||!near(Math.max(0,value-scale*half),row.lower)||!near(Math.min(scale,value+scale*half),row.upper))fail("SOURCE_AUDIT_FAILED");
    const scope={group:"classic_mc_final",area:"A1",scenario:String(c.scenario),method:String(method),baseline:null,runs:r.n};
    const source="/checkpoints/"+i,unit=row.metric==="loss"?"cost/request":"fraction",assumptions=["Fixed planned looks, Hoeffding family; conditional on calibration."];
    emit(out,{metric:row.metric,scope,value:row.estimate,source:source+"/estimate",kind:"estimate",unit,denominator:"test requests",assumptions});
    emit(out,{metric:row.metric,scope,value:null,lower:row.lower,upper:row.upper,alpha:c.mcAlpha,source:[source+"/lower",source+"/upper"],kind:"confidence_interval",unit,denominator:"test requests",assumptions});
   });
  }
  limitations.push("E2 A1 classic MC: final histogram estimates and simultaneous planned-look intervals rechecked. Earlier checkpoint histograms not available; only final look is included.");
  return "A1_classic_mc";
 }
 const area=modes[r.mode];
 if(r.version!==STUDY_VERSION||!area||r.complete!==true||r.seriesProtocol?.complete!==true||r.seriesProtocol.mode!==r.mode||!Array.isArray(r.records))fail("UNSUPPORTED_E2_RESULT");
 const plan=studyPlan(r.mode,r.config);
 if(!plan.length||r.records.length!==plan.length||r.seriesProtocol.planned!==plan.length||r.seriesProtocol.completed!==plan.length||r.records.some((rec,i)=>!same(rec.unit,plan[i])))fail("INCOMPLETE_SOURCE");
 // Canonical identity was checked; restore native key ordering for legacy summarizers.
 const records=r.records.map((rec,i)=>({...rec,unit:plan[i]}));
 const rebuilt=summarizeStudy(r.mode,r.config,records);
 let table=rebuilt.rows;
 if(r.mode==="mcExtended")table=table.map(v=>normalizeMCRow(r.config.mcVariant==="standard"?{...v,policy:r.config.mcImportance?"Выборка по значимости по классу":"Прямой MC"}:v,r.config.prior,r.config.mcVariant??"standard"));
 if(!same(table,r.tables?.rows))fail("SOURCE_AUDIT_FAILED");
 rows(out,table,area,r.mode,"/tables/rows");
 // Explicit P2/auxiliary field coverage is not implied by accepting a primary table.
 limitations.push("E2 "+area+" "+r.mode+": native planned records and primary table reconstruction checked; only registered primary row fields included. No claim of independent simulation replay, universal bound, or complete coverage of specialized auxiliary reports.");
 return area+"_"+r.mode;
}
