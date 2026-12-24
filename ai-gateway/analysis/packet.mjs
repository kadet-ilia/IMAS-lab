import {executeStudy} from "../../gui/src/research2027.js";
import {comparisonEvidence} from "./e7Comparison.mjs";
import {buildExtractionInventory} from "./inventory.mjs";
import {extractExtendedE1} from "./nativeE1.mjs";
import {e1TraceSection,e1StabilityEvidence,e1MonteCarloSection} from "./e1Sections.mjs";
import {e2StabilityFacts} from "./e2Stability.mjs";
import {summarizeDynamics} from "./e2Dynamics.mjs";
import {LYAPUNOV_STUDY_VERSION} from "../../gui/src/lyapunovStudy.js";
import {STABILITY_VERSION} from "../../gui/src/automaticDecisions/lyapunov.js";
import {isNativeE2,extractNativeE2} from "./nativeE2.mjs";
import {GatewayError} from "../core/gateway.mjs";
import {canonicalSourceJSON,hashJSON,sha256} from "./canonical.mjs";
import {passportForStudy,auditResultMetrics,METRIC_PASSPORT_VERSION} from "../../gui/src/metricPassport.js";
import {auditResearchInference} from "../../gui/src/researchStatisticalAudit.js";
import {auditTrace} from "../../gui/src/trustTraceDiagnostics.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {createResearchResult,RESULT_SCHEMA} from "../../gui/src/automaticDecisions/resultContract.js";
export const PACKET_SCHEMA="imas-experiment-analysis-v1";
export const STUDIES=Object.freeze({E1:"trust",E2:"automatic-decisions",E3:"probgraph",E4:"petri",E5:"cascade",E6:"misinformation",E7:"mechanism"});
const fail=code=>{throw new GatewayError(code);};
const finite=Number.isFinite;
const text=x=>typeof x==="string"&&x.trim().length>0&&x.length<=1000;
const arr=x=>Array.isArray(x)&&x.length>0;
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
const point=(d,scope,value,path,kind="estimate",extra={})=>({metric:d.code,unit:d.unit,denominator:d.denominator,scope,kind,value,lower:null,upper:null,alpha:null,assumptions:[],sources:[path],...extra});
const descriptor=(code,unit,denominator)=>({code,unit,denominator});
const descriptors=id=>new Map(passportForStudy(id).map(m=>[m.code,m]));
const escaped=k=>String(k).replaceAll("~","~0").replaceAll("/","~1");
const scopeFor=(row,group="row")=>({group,scenario:typeof row.scenario==="string"?row.scenario:null,method:typeof row.method==="string"?row.method:null,baseline:typeof row.baseline==="string"?row.baseline:null,runs:Number.isSafeInteger(row.runs)?row.runs:null});
function putPoint(out,d,scope,row,key,path,kind="estimate"){
 if(!Object.hasOwn(row,key))return;
 const value=row[key];
 if(value!==null&&!finite(value)&&!(d.unit==="enum"&&text(value)))fail("INVALID_METRIC_VALUE");
 if(finite(value)&&["fraction","probability"].includes(d.unit)&&(value< -1e-10||value>1+1e-10)&&!/^reduction|^riskReduction/.test(d.code))fail("INVALID_METRIC_VALUE");
 out.push(point(d,scope,value,path+"/"+escaped(key),value===null?"undefined":kind));
}
function putCI(out,d,scope,row,lo,hi,path){
 if(!Object.hasOwn(row,lo)&&!Object.hasOwn(row,hi))return;
 const a=row[lo],b=row[hi];
 if(a===null&&b===null)return;
 if(!finite(a)||!finite(b)||a>b)fail("INVALID_INTERVAL");
 out.push(point(d,scope,null,path+"/"+escaped(lo),"confidence_interval",{lower:a,upper:b,alpha:.05,sources:[path+"/"+escaped(lo),path+"/"+escaped(hi)]}));
}
function auditOK(x){if(x?.valid!==true)fail("SOURCE_AUDIT_FAILED");}
function e1(result,out,limitations){
 const ds=descriptors("trust");
 const trace=arr(result.metrics)&&arr(result.series);
 const mc=arr(result.summary)&&arr(result.runs);
 if(result.partial!==false||(!trace&&!mc))fail("UNSUPPORTED_E1_RESULT");
 if(trace){
  if(!result.configuration||!arr(result.agents)||!result.trace_integrity?.valid||result.series.length!==result.configuration.n_steps)fail("INCOMPLETE_SOURCE");
  const methods=result.metrics.map(r=>r.method);
  if(methods.length!==TRUST_METHOD_IDS.length||new Set(methods).size!==methods.length||TRUST_METHOD_IDS.some(m=>!methods.includes(m)))fail("INVALID_SOURCE");
  auditOK(auditTrace(result,methods));
  result.metrics.forEach((row,i)=>{
   const scope={...scopeFor(row,"trace"),scenario:result.scenario,run:result.run_index,runs:1};
   for(const [code,d] of ds)if(d.scope==="method/run")putPoint(out,d,scope,row,code==="rmse_to_truth"?"rmse":code,"/metrics/"+i,"exact");
   for(const [key,unit] of [["step_count","count"],["accepted_steps","count"],["correct_steps","count"]])
    putPoint(out,descriptor(key,unit,"single trace"),scope,row,key,"/metrics/"+i,"exact");
  });
  const scope={group:"controller",scenario:result.scenario,method:null,baseline:null,runs:1,run:result.run_index};
  for(const [code,d] of ds)if(d.scope==="run")putPoint(out,d,scope,result.summary??{},code,"/summary","exact");
  limitations.push("Single trace: step fractions are descriptive, not independent trial probabilities or population estimates.");
 }else{
  if(!Number.isSafeInteger(result.completed_runs)||result.completed_runs<1||result.completed_runs!==result.requested_runs)fail("INCOMPLETE_SOURCE");
  const methods=new Set(result.summary.map(r=>r.method));
  if(methods.size!==TRUST_METHOD_IDS.length||TRUST_METHOD_IDS.some(m=>!methods.has(m))||methods.size!==result.summary.length||result.runs.length!==result.completed_runs*methods.size)fail("INCOMPLETE_SOURCE");
  for(const method of methods){
   const rows=result.runs.filter(r=>r.method===method);
   if(rows.length!==result.completed_runs||new Set(rows.map(r=>r.run)).size!==rows.length)fail("INCOMPLETE_SOURCE");
  }
  result.summary.forEach((row,i)=>{
   for(const [code,d] of ds)if(d.scope==="method/run"){
    const values=result.runs.filter(r=>r.method===row.method&&finite(r[code])).map(r=>r[code]);
    const expected=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
    const k=code+"_mean";if(!Object.hasOwn(row,k))continue;
    if(expected===null?row[k]!==null:!close(expected,row[k]))fail("SOURCE_AUDIT_FAILED");
    const scope={...scopeFor(row,"mc_method"),runs:values.length};
    putPoint(out,{...d,denominator:"mean of defined run-level estimators; "+d.denominator},scope,row,k,"/summary/"+i);
   }
  });
  limitations.push("Monte Carlo means are over defined per-run estimators; shared controller metrics are not independent method effects. No significance inference from point estimates.");
 }
 auditOK(auditResultMetrics("trust",result));
 return trace?"trace":"monte_carlo";
}
function e2(result,out,limitations){
 if(result.schemaVersion!==RESULT_SCHEMA||result.completeness?.status!=="complete")fail("UNSUPPORTED_E2_RESULT");
 let checked;try{checked=createResearchResult(result);}catch{fail("INVALID_SOURCE");}
 if(checked.completeness.status!=="complete"||!checked.metrics.length)fail("INCOMPLETE_SOURCE");
 checked.metrics.forEach((m,i)=>{
  if(finite(m.value)&&m.unit==="probability"&&(m.value< -1e-10||m.value>1+1e-10))fail("INVALID_METRIC_VALUE");
  out.push({metric:m.id,unit:m.unit,denominator:m.denominator,scope:{group:"e2_metric",area:checked.area,scenario:null,method:null,baseline:null,runs:null,detail:m.scope},kind:m.kind,value:m.value,lower:m.lower,upper:m.upper,alpha:m.alpha,assumptions:m.assumptions,sources:["/metrics/"+i]});
 });
 limitations.push("E2 native envelope: metric contract and completeness checked; no independent recomputation of every native sub-study. Scope and assumptions supplied by the source must be preserved.");
 return checked.area;
}
const rowCI={
 probgraph:{dangerProbability:["dangerCI95Low","dangerCI95High"],expectedFraction:["expectedFractionCI95Low","expectedFractionCI95High"]},
 cascade:{dangerProbability:["dangerCI95Low","dangerCI95High"],expectedDamage:["expectedDamageCI95Low","expectedDamageCI95High"],es95:["es95CI95Low","es95CI95High"]},
 misinformation:{wrongProbability:["wrongCI95Low","wrongCI95High"],correctProbability:["correctCI95Low","correctCI95High"],abstentionProbability:["abstentionCI95Low","abstentionCI95High"],risk:["riskCI95Low","riskCI95High"]}
};
const effects={
 probgraph:[["reductionDanger","dangerProbability","reductionCI95Low","reductionCI95High","pHolm","pRaw"]],
 cascade:[["reductionDamage","expectedDamage","reductionDamageCI95Low","reductionDamageCI95High","pHolmDamage","pRawDamage"],["reductionDanger","dangerProbability","reductionDangerCI95Low","reductionDangerCI95High","pHolmDanger","pRawDanger"]],
 misinformation:[["riskReduction","risk","riskReductionCI95Low","riskReductionCI95High","pHolm","pRaw"]]
};
function legacy(id,r,out,limitations){
 if(r.id!==id||r.model!=="synthetic-experimental"||!r.config||!arr(r.rows)||r.partial===true)fail("INVALID_SOURCE");
 if(r.metricPassportVersion!==METRIC_PASSPORT_VERSION)fail("UNSUPPORTED_METRIC_PASSPORT");
 auditOK(r.metricIntegrity);auditOK(r.statisticsAudit);auditOK(auditResultMetrics(id,r));const statistical=auditResearchInference(id,r.config,r);auditOK(statistical);
 if(text(r.limits))limitations.push(r.limits);
 limitations.push(...statistical.warnings);
 const ds=descriptors(id);
 if(id==="petri"){
  if(!["reachable","unreachable_within_bound","inconclusive"].includes(r.verdict))fail("INVALID_SOURCE");
  const replay=executeStudy("petri",{...r.config,record_marking_log:0});
  if(["verdict","processed","enqueued","isolationPolicy","witness"].some(k=>JSON.stringify(r[k])!==JSON.stringify(replay[k])))fail("SOURCE_AUDIT_FAILED");
  const scope={group:"formal_search",scenario:null,method:null,baseline:null,runs:null};
  for(const [k,d] of ds)putPoint(out,d,scope,r,k,"","exact");
  for(const [k,d] of [["steps",descriptor("horizon","ticks","bounded search")],["criticalCount",descriptor("criticalCount","count","compromise threshold")],["stateLimit",descriptor("stateLimit","count","search cap")]])
   putPoint(out,d,scope,r.config,k,"/config","exact");
  limitations.push("E4 is bounded logical reachability, not an estimated probability. Inconclusive is not a proof of safety.");
  return "bounded_reachability";
 }
 if(!Number.isSafeInteger(r.config.runs)||r.config.runs<1||r.rows.some(row=>row.runs!==r.config.runs||!text(row.scenario)||!text(row.method)))fail("INCOMPLETE_SOURCE");
 const expected={probgraph:r.config.riskLimit===undefined?[4,3,8]:[4,21,80],cascade:[8,2,8],misinformation:[4,3,8]}[id];
 const groups=new Map();for(const row of r.rows)groups.set(row.scenario,(groups.get(row.scenario)??0)+1);
 if(groups.size!==expected[0]||[...groups.values()].some(n=>n!==expected[1])||!Array.isArray(r.pairedEffects)||r.pairedEffects.length!==expected[2])fail("INCOMPLETE_SOURCE");
 const rowKey=(s,m)=>JSON.stringify([s,m]);
 const index=new Map();
 r.rows.forEach((row,i)=>{
  const k=rowKey(row.scenario,row.method);if(index.has(k))fail("INVALID_SOURCE");index.set(k,{row,i});
  const scope=scopeFor(row);
  for(const [code,d] of ds){
   if(d.source!=="rows")continue;
   putPoint(out,d,scope,row,code,"/rows/"+i);
   const ci=rowCI[id]?.[code];if(ci)putCI(out,d,scope,row,...ci,"/rows/"+i);
  }
  putPoint(out,descriptor("runs","count","scenario/method"),scope,row,"runs","/rows/"+i,"exact");
 });
 const effectKeys=new Set();
 for(const [i,row] of (r.pairedEffects??[]).entries()){
  const key=JSON.stringify([row.scenario,row.baseline,row.method]);if(effectKeys.has(key)||row.baseline===row.method)fail("INVALID_SOURCE");effectKeys.add(key);
  const scope=scopeFor(row,"paired_effect"),a=index.get(rowKey(row.scenario,row.baseline)),b=index.get(rowKey(row.scenario,row.method));
  if(!a||!b||row.paired!==true||row.runs!==r.config.runs)fail("INVALID_SOURCE");
  for(const [metric,source,lo,hi,adjusted,raw] of effects[id]){
   const d=ds.get(metric)??descriptor(metric,ds.get(source).unit,"paired runs");
   const value=row[metric];if(value!==null&&!close(value,a.row[source]-b.row[source]))fail("SOURCE_AUDIT_FAILED");
   putPoint(out,d,scope,row,metric,"/pairedEffects/"+i);
   if(value!==null&&finite(value))out.push(point(descriptor(metric+"_recomputed",d.unit,"same scenario; baseline minus method; aggregate point estimates"),scope,a.row[source]-b.row[source],"/rows/"+a.i+"/"+source,"derived",{sources:["/rows/"+a.i+"/"+source,"/rows/"+b.i+"/"+source],assumptions:["Subtraction of same-scenario point estimates; not a new significance test."]}));
   putCI(out,d,scope,row,lo,hi,"/pairedEffects/"+i);
   if(row[adjusted]!==null&&row[adjusted]!==undefined){
    if(!finite(row[adjusted])||row[adjusted]<0||row[adjusted]>1||!finite(row[raw])||row[raw]<0||row[raw]>row[adjusted]+1e-12||r.multipleTesting?.correction!=="Holm-FWER-0.05")fail("SOURCE_AUDIT_FAILED");
    out.push(point(descriptor(metric+"_pHolm","p_value","Holm family: "+r.multipleTesting.family),scope,row[adjusted],"/pairedEffects/"+i+"/"+adjusted,"adjusted_p",{alpha:.05,assumptions:["Paired sign-flip assumptions required; no external calibration." ]}));
   }
  }
 }
 if(id==="misinformation")for(const [i,row] of (r.scenarioMetrics??[]).entries())putPoint(out,ds.get("meanExposedFraction"),scopeFor(row,"scenario"),row,"meanExposedFraction","/scenarioMetrics/"+i);
 return "monte_carlo";
}
const gitCommit=x=>typeof x==="string"&&/^[a-f0-9]{40}$/i.test(x);
export async function buildExperimentPacket({experiment,runId,sourceCommit=null,result,section}){
 if(!Object.hasOwn(STUDIES,experiment)||!text(runId)||sourceCommit!==null&&!gitCommit(sourceCommit))fail("INVALID_SOURCE_IDENTITY");
 if(section!==undefined&&(!["E1","E2"].includes(experiment)||!section||typeof section!=="object"||Array.isArray(section)||
    typeof section.id!=="string"||Object.keys(section).some(key=>!["id","start","end","tick","relative","metric","method","shift"].includes(key))||
    ["metric","method"].some(key=>Object.hasOwn(section,key)&&(typeof section[key]!=="string"||!/^[a-z][a-z0-9_]{0,40}$/i.test(section[key])))))fail("BAD_ANALYSIS_SECTION");
 // Input must be an exported JSON object, not live mutable UI state.
 const source=canonicalSourceJSON(result),r=JSON.parse(source);
 const e2Stability=experiment==="E2"&&r?.version===STABILITY_VERSION;
 if(!r||experiment!=="E7"&&!text(r.modelVersion)&&!(experiment==="E1"&&text(r.runs?.[0]?.modelVersion))&&!(experiment==="E2"&&isNativeE2(r))&&!e2Stability)fail("INVALID_SOURCE");
 if(experiment==="E2"&&!isNativeE2(r)&&!e2Stability){
  const embeddedCommit=r.provenance?.commit;
  if(!gitCommit(embeddedCommit)||sourceCommit!==null&&embeddedCommit!==sourceCommit)fail("SOURCE_COMMIT_MISMATCH");
  sourceCommit=embeddedCommit;
 }
 let facts=[],mode,sectionTitle;
 const limitations=["Synthetic/model-bounded study; no operational certification or external scientific acceptance."];
 try{
  if(experiment==="E7"){
   if(section)fail("BAD_ANALYSIS_SECTION");
   facts=comparisonEvidence(r);
   mode="comparison";
   limitations.push("Парные разности проверены по числу исходов. Интервалы без поправки на множественные сравнения.");
  }else if(experiment==="E1"&&r.studyVersion===LYAPUNOV_STUDY_VERSION){
   ({facts,sectionTitle}=e1StabilityEvidence(r,section));
   mode="stability";
   limitations.push("Sampled scalar feedback study. Observed disturbance bounds do not prove stability of the full multi-agent system.");
  }else if(experiment==="E1"){
   mode=Array.isArray(r.raw_tasks)||Array.isArray(r.raw_runs)&&r.mode?extractExtendedE1(r,facts,limitations):e1(r,facts,limitations);
   if(section){
    if(mode==="trace")({facts,sectionTitle}=e1TraceSection(r,section));
    else if(mode==="monte_carlo")({facts,sectionTitle}=e1MonteCarloSection(r,section,facts));
    else fail("BAD_ANALYSIS_SECTION");
   }
  }else if(e2Stability){
   ({facts,sectionTitle}=e2StabilityFacts(r,section));
   mode="stability";
   limitations.push("The result describes the reference trajectory and its declared mathematical conditions. For P2 the packet includes deterministic certificates, with stochastic summaries outside this evidence scope.");
  }else{
   mode=experiment==="E2"?(isNativeE2(r)?extractNativeE2(r,facts,limitations):e2(r,facts,limitations)):legacy(STUDIES[experiment],r,facts,limitations);
   if(mode==="A5_dynamics"&&(section||r.analysisView==="dynamics_summary")){
    ({facts,sectionTitle}=summarizeDynamics(facts,section));
    limitations.push("Summary covers primary dynamics and policy metrics. Comparable rows are aggregated within the same policy and scenario.");
   }else if(section)fail("BAD_ANALYSIS_SECTION");
  }
 }catch(e){if(e instanceof GatewayError)throw e;fail("SOURCE_AUDIT_FAILED");}
 if(["trace_evidence","stability_metrics","monte_carlo_metrics"].includes(r.analysisProjection))
  limitations.push("The source digest identifies the exported evidence inputs for this view; the full raw archive is separate.");
 if(sectionTitle)limitations.push("Scoped analysis uses the selected subsection and displayed interval or saved tick only.");
 if(!facts.length||facts.length>10000)fail("INVALID_EVIDENCE_COUNT");
 const packet={schemaVersion:PACKET_SCHEMA,experiment,studyId:STUDIES[experiment],mode,runId,sourceCommit,sourceSha256:await sha256(source),...(sectionTitle?{section:{...section,title:sectionTitle}}:{}),
  modelVersion:r.modelVersion??r.version??r.runs[0].modelVersion,metricPassportVersion:r.metricPassportVersion??null,
  configuration:experiment==="E7"?{...r.config,beta:r.beta,runs:r.runs,warmup:r.warmup}:r.configuration??r.config??{},sourceAudit:mode==="stability"?(e2Stability?"trajectory_recomputed":"run_metrics_rechecked"):sectionTitle?"scoped_extraction":experiment==="E2"?(isNativeE2(r)?"native_reconstructed":"contract_only"):"internal_rechecked",
  scientificAcceptance:false,limitations:[...new Set(limitations)],sourceInventory:buildExtractionInventory(experiment,r,facts),
  facts:facts.map((f,i)=>({id:"F"+String(i+1).padStart(5,"0"),...f}))};
 return {...packet,packetSha256:await hashJSON(packet)};
}
export async function verifyPacketHash(packet){
 const {packetSha256,...body}=packet;
 if(body.schemaVersion!==PACKET_SCHEMA||typeof packetSha256!=="string"||await hashJSON(body)!==packetSha256)fail("PACKET_HASH_MISMATCH");
 return true;
}
