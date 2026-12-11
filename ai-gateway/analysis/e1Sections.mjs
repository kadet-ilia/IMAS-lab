import {GatewayError} from "../core/gateway.mjs";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {trustSeparation} from "../../gui/src/trustAnalytics.js";
import {LYAPUNOV_STUDY_VERSION} from "../../gui/src/lyapunovStudy.js";

const fail = code => { throw new GatewayError(code); };
const close = (a,b) => a===b || Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
const definitions = {
 error: ["Погрешность коллективных оценок"],
 decomposition: ["Декомпозиция робастного агрегирования"],
 residual: ["Остаточное влияние нарушителей"],
 robustness: ["Выполнение достаточных условий робастности"],
 paired: ["Дополнительный вклад доверия"],
 attack: ["Профиль деструктивного воздействия"],
 detection: ["Динамика обнаружения и ложных изоляций"],
 confusion: ["Матрица ошибок обнаружения"],
 network: ["Сетевая и функциональная диагностика"],
 weights: ["Концентрация доверительных весов"],
 availability: ["Доступность свидетельств и корректных агентов"],
 separation: ["Разделимость доверия"],
 matrix: ["Матрица прямого доверия"],
 states: ["Состояния агентов"],
 admission: ["Накопительный критерий и пороговый допуск T2"],
 stabilityAccuracy: ["Точность и отклонения в исследовании устойчивости"],
 stabilityBounds: ["Диагностика устойчивости и ограниченности отклонений"],
 stabilityEffects: ["Парные эффекты исследования устойчивости"],
 stabilityDecisionCurve: ["Точность коллективных решений в динамике"],
 stabilityVCurve: ["Функция Ляпунова по методам"],
 stabilityDeviation: ["Отклонение состояния от целевого равновесия"],
 stabilityChange: ["Одношаговое изменение функции Ляпунова"],
};

const stabilityMetrics = {
 stabilityAccuracy: {
  correct_probability:"fraction", attack_on_correct:"fraction", attack_off_correct:"fraction",
  decision_rmse:"native_action", state_rmse:"native_action", final_abs_error:"native_action",
  missing_decisions:"count",
 },
 stabilityBounds: {
  positive_delta_v_fraction:"fraction", max_delta_v:"native", max_observed_disturbance:"native_action",
  sampled_input_ultimate_radius:"native_action", sampled_iss_bound_final:"native_action", settling_step:"ticks",
 },
};

function fact(scope,metric,value,unit,sources,denominator){
 if(value!==null&&!Number.isFinite(value))fail("SOURCE_AUDIT_FAILED");
 return {metric,value,unit,sources,scope,denominator,kind:value===null?"undefined":"estimate",
  lower:null,upper:null,alpha:null,assumptions:[]};
}

export function compactE1Result(result, section){
 if(result?.studyVersion===LYAPUNOV_STUDY_VERSION){
  const {modelVersion,studyVersion,object,configuration,options,summary,comparison,runs,limits}=result;
  return {modelVersion,studyVersion,object,configuration,options,summary,comparison,
   runs:runs.map(({run,metrics})=>({run,metrics})),limits,analysisProjection:"stability_metrics",
   ...(["stabilityDecisionCurve","stabilityVCurve"].includes(section?.id)?{series:result.series}:{}),
   ...(["stabilityDeviation","stabilityChange"].includes(section?.id)?{trace:result.trace}:{})};
 }
 if(result?.partial===false&&Number.isInteger(result.completed_runs)&&
    Array.isArray(result.summary)&&Array.isArray(result.runs)){
  const {modelVersion,metricPassportVersion,configuration,scenario,summary,runs,requested_runs,completed_runs}=result;
  const contextual=section?.id==="mcTick"||section?.id==="mcTrajectory"||section?.id==="mcIsolation"||section?.id==="mcGroups";
  return {modelVersion,metricPassportVersion,configuration,scenario,summary,runs,requested_runs,completed_runs,
   partial:false,analysisProjection:"monte_carlo_metrics",
   ...(contextual?{analytical_panel:{ticks:result.analytical_panel?.ticks},
    trajectory_statistics:result.trajectory_statistics}:{})};
 }
 if(!Array.isArray(result?.metrics)||!Array.isArray(result?.series)||result.partial!==false)return result;
 const {modelVersion,metricPassportVersion,configuration,scenario,run_index,series,summary,metrics,agents,
  trace_integrity,isolation_audit,network_series,message_ledger,analytics}=result;
 const snapshots=section?.id==="decomposition"||section?.id==="matrix"
  ? analytics?.snapshots?.filter(s=>s.step===section.tick):undefined;
 return {modelVersion,metricPassportVersion,configuration,scenario,run_index,series,summary,metrics,agents,
  trace_integrity,isolation_audit,network_series,message_ledger,partial:false,
  ...(section&&analytics?{analytics:{aggregation_series:analytics.aggregation_series,
   detection_timeline:analytics.detection_timeline,
   ...(section.id==="decomposition"&&snapshots?{snapshots:snapshots.map(({step,aggregation})=>({step,aggregation}))}:{}),
   ...(section.id==="matrix"&&snapshots?{snapshots:snapshots.map(({step,n,direct,evidence_counts})=>({step,n,direct,evidence_counts}))}:{})}}:{}),
  ...(["separation","admission"].includes(section?.id)?{reputation:result.reputation?.filter(row=>row.step===section.tick)}:{}),
  ...(section?.id==="states"?{states:result.states?.filter(row=>row.step===section.tick)}:{}),
  analysisProjection:"trace_evidence"};
}

const interval = (rows, first,last) => rows.flatMap((row,index)=>
  row.step>=first&&row.step<=last?[[row,index]]:[]);
const mean = rows => rows.length?rows.reduce((sum,value)=>sum+value,0)/rows.length:null;
const mcTitles={
 mcSummary:"Статистические результаты",mcComparison:"Сравнительная результативность методов",
 mcOutcomes:"Исходы коллективного оценивания",mcDistribution:"Распределение результатов прогонов",
 mcPaired:"Парная разность ошибок методов",mcTick:"Данные выбранного такта",
 mcTrajectory:"Межпрогонная динамика коллективной оценки",
 mcIsolation:"Качество изоляции",mcGroups:"Состав активного контура",
};
const tickFields={rmse:"native_action",bias:"native_action",coverage:"fraction",correct:"fraction",incorrect:"fraction",abstention:"fraction"};
const mcFields={rmse_to_truth:"native_action",mae_to_truth:"native_action",bias:"native_action",
 probability_correct:"fraction",probability_incorrect:"fraction",abstention_probability:"fraction",
 decision_coverage:"fraction",accuracy_accepted:"fraction",consensus_error:"native_action",
 p95_abs_error:"native_action",es95_abs_error:"native_action"};

export function e1MonteCarloSection(result,section,summary){
 const {id,metric,method,start,end,tick}=section;
 if(!Object.hasOwn(mcTitles,id))fail("BAD_ANALYSIS_SECTION");
 let facts=[];
 const add=(metric,value,unit,source,detail={})=>facts.push(
  fact({group:id,...detail},metric,value,unit,[source],"defined observations in the selected Monte Carlo view"));
 if(id==="mcSummary")facts=summary;
 if(id==="mcComparison"||id==="mcOutcomes"){
  if(id==="mcComparison"&&!Object.hasOwn(mcFields,metric))fail("BAD_ANALYSIS_SECTION");
  const outcomes=["probability_correct","probability_incorrect","abstention_probability","decision_coverage"];
  facts=summary.filter(f=>id==="mcOutcomes"?outcomes.includes(f.metric):f.metric===metric);
 }
 if(id==="mcDistribution"){
  if(!Object.hasOwn(mcFields,metric))fail("BAD_ANALYSIS_SECTION");
  for(const methodId of TRUST_METHOD_IDS){
   const values=result.runs.filter(row=>row.method===methodId).map(row=>row[metric]).filter(Number.isFinite);
   const detail={method:methodId,runs:values.length};
   add(metric+"_mean",mean(values),mcFields[metric],"/runs",detail);
   add(metric+"_minimum",values.length?Math.min(...values):null,mcFields[metric],"/runs",detail);
   add(metric+"_maximum",values.length?Math.max(...values):null,mcFields[metric],"/runs",detail);
  }
 }
 if(id==="mcPaired"){
  const key=metric??"rmse_to_truth";
  if(!Object.hasOwn(mcFields,key))fail("BAD_ANALYSIS_SECTION");
  const m3=new Map(result.runs.filter(r=>r.method==="trimmed_unweighted").map(r=>[r.run,r[key]]));
  const deltas=result.runs.flatMap(r=>{
   const baseline=m3.get(r.run);
   return r.method==="proposed_robust"&&Number.isFinite(baseline)&&Number.isFinite(r[key])?
    [key==="probability_correct"?r[key]-baseline:baseline-r[key]]:[];
  });
  add(key+"_m4_gain",mean(deltas),mcFields[key],"/runs",{method:"proposed_robust",baseline:"trimmed_unweighted",runs:deltas.length});
  add("favourable_pairs",deltas.filter(x=>x>0).length,"count","/runs");
  add("unfavourable_pairs",deltas.filter(x=>x<0).length,"count","/runs");
 }
 if(["mcTick","mcTrajectory","mcIsolation","mcGroups"].includes(id)){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
     !Number.isSafeInteger(tick)||start<1||start>tick||tick>end||end>result.configuration.n_steps)fail("BAD_ANALYSIS_SECTION");
  const range={start,end,tick};
  if(id==="mcTrajectory"){
   if(!TRUST_METHOD_IDS.includes(method))fail("BAD_ANALYSIS_SECTION");
   const rows=interval(result.trajectory_statistics??[],start,end);
   const selected=rows.find(([row])=>row.step===tick);
   if(!selected)fail("ANALYSIS_SECTION_EMPTY");
   const [row,index]=selected;
   for(const name of ["mean","median","n"]){
    const field=method+"_"+name;
    if(Object.hasOwn(row,field))add(field,row[field],name==="n"?"count":"native_action","/trajectory_statistics/"+index+"/"+field,{...range,method});
   }
  }else{
   const rows=interval(result.analytical_panel?.ticks??[],start,end);
   if(!rows.length)fail("ANALYSIS_SECTION_EMPTY");
   if(id==="mcTick"){
    const fields=metric?{[metric]:tickFields[metric]}:tickFields;
    if(metric&&!Object.hasOwn(tickFields,metric))fail("BAD_ANALYSIS_SECTION");
    for(const methodId of TRUST_METHOD_IDS){
     for(const [field,unit] of Object.entries(fields)){
      const selected=metric?rows:rows.filter(([row])=>row.step===tick);
      if(!selected.length)continue;
      const values=selected.map(([row])=>row.methods?.[methodId]?.[field]).filter(Number.isFinite);
      add(field,mean(values),unit,"/analytical_panel/ticks",{...range,method:methodId});
     }
    }
   }else{
    const key=id==="mcIsolation"?"isolation":"groups";
    const fields=id==="mcIsolation"?["tpr","fpr","honest_retained"]:["active_honest","active_bad","honest_available","bad_available"];
    for(const field of fields){
     const values=rows.map(([row])=>row[key]?.[field]?.mean).filter(Number.isFinite);
     add(field,mean(values),id==="mcIsolation"?"fraction":"count","/analytical_panel/ticks",{...range});
    }
   }
  }
 }
 if(!facts.length)fail("ANALYSIS_SECTION_EMPTY");
 return {facts,sectionTitle:mcTitles[id]};
}
const traceDefinitions = {
 residual:["/analytics/aggregation_series",{bad_before:"count",bad_after:"count",honest_removed:"count"}],
 weights:["/analytics/aggregation_series",{weight_bad_before:"fraction",weight_bad_after:"fraction",effective_n:"count",retained:"count"}],
 attack:["/series",{attack_intensity:"fraction",available_agents:"count"}],
 detection:["/analytics/detection_timeline",{tpr:"fraction",fpr:"fraction"}],
 network:["/network_series",{component_count:"count",largest_component:"count",available_agents:"count"}],
 availability:["/network_series",{delivery_ratio:"fraction",honest_active_after_isolation:"count",proposal_queue:"count",messages_lost:"count",messages_bandwidth_dropped:"count",messages_expired:"count"}],
};

export function e1TraceSection(result,section){
 const {id,start,end,tick,relative=false}=section;
 if(!Object.hasOwn(definitions,id)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
    !Number.isSafeInteger(tick)||start<1||start>tick||tick>end||end>result.series.length||typeof relative!=="boolean"||
    result.series.some((row,i)=>row.step!==i+1))fail("BAD_ANALYSIS_SECTION");
 const scope={group:id,start,end,scenario:result.scenario,run:result.run_index};
 const series=interval(result.series,start,end);
 const facts=[];
 const add=(metric,value,unit,paths,denominator,extra={})=>facts.push(fact({...scope,...extra},metric,value,unit,paths,denominator));
 if(id==="error"){
  for(const method of TRUST_METHOD_IDS){
   const errors=series.flatMap(([row])=>!Number.isFinite(row[method])||relative&&row.truth===0?[]:[
    relative?Math.abs((row[method]-row.truth)/row.truth):Math.abs(row[method]-row.truth)]);
   const sources=["/series"];
   const detail={method,scale:relative?"relative":"absolute"};
   add("mean_absolute_error",mean(errors),relative?"fraction":"native_action",sources,"defined decisions in visible interval",detail);
   add("maximum_absolute_error",errors.length?Math.max(...errors):null,relative?"fraction":"native_action",sources,"defined decisions in visible interval",detail);
   add("defined_error_steps",errors.length,"ticks",sources,"visible interval",detail);
  }
 }else if(id==="paired"){
  const a="trimmed_unweighted", b="proposed_robust";
  const pairs=series.flatMap(([row])=>Number.isFinite(row[a])&&Number.isFinite(row[b])?[
   Math.abs(row[a]-row.truth)-Math.abs(row[b]-row.truth)]:[]);
  const sources=["/series"];
  add("paired_absolute_error_gain",mean(pairs),"native_action",sources,"ticks with both decisions; M3 minus M4");
  add("improved_ticks",pairs.filter(x=>x>0).length,"ticks",sources,"ticks with both decisions");
  add("worsened_ticks",pairs.filter(x=>x<0).length,"ticks",sources,"ticks with both decisions");
 }else if(id==="robustness"){
  for(const condition of ["honest_majority","sufficient_trim","nonempty_remainder","conditional_trim_guarantee"]){
   const values=series.map(([row])=>row.robustness[condition]);
   const sources=["/series"];
   for(const [suffix,expected] of [["met",true],["unmet",false],["undefined",null]]){
    add(condition+"_"+suffix,values.filter(x=>x===expected).length,"ticks",sources,"visible interval");
   }
  }
 }else if(id==="decomposition"||id==="confusion"){
  const decompose=id==="decomposition";
  const rows=decompose?result.analytics?.snapshots:result.analytics?.detection_timeline;
  const i=rows?.findIndex(row=>row.step===tick)??-1;
  const value=decompose?rows?.[i]?.aggregation:rows?.[i];
  if(!value)fail("ANALYSIS_SECTION_EMPTY");
  const fields=decompose?{center:"native_action",clip_low:"native_action",clip_high:"native_action",k:"count",
   m3_before_projection:"native_action",m3:"native_action",m4_before_projection:"native_action",m4:"native_action"}:
   {tp:"count",fp:"count",tn:"count",fn:"count"};
  const base=(decompose?"/analytics/snapshots/":"/analytics/detection_timeline/")+i+(decompose?"/aggregation":"");
  for(const [metric,unit] of Object.entries(fields)){
   if(Object.hasOwn(value,metric))add(metric,value[metric],unit,[base+"/"+metric],"selected tick",{tick});
  }
 }else if(id==="separation"||id==="admission"){
  const rows=result.reputation?.filter(row=>row.step===tick&&row.active_before)??[];
  if(!rows.length)fail("ANALYSIS_SECTION_EMPTY");
  if(id==="separation"){
   const field=section.metric;
   if(!["isolationScore","reputation","localTrust","eigenReputation","weightedRecommendation"].includes(field))fail("BAD_ANALYSIS_SECTION");
   const scores=trustSeparation(rows,field);
   for(const metric of ["mean_gap","strict_gap","auc","misrank","honest_n","bad_n"]){
    add(metric,scores[metric],metric.endsWith("_n")?"count":"fraction",["/reputation"],"active agents on the selected tick",{tick,field});
   }
  }else{
   const row=result.series[tick-1],values=rows.filter(r=>Number.isFinite(r.cusum));
   for(const bad of [false,true]){
    const group=values.filter(r=>r.byzantine===bad);
    add("max_cusum",group.length?Math.max(...group.map(r=>r.cusum)):null,"native",["/reputation"],"active agents on the selected tick",{tick,byzantine:bad});
   }
   add("admission_excluded",row.admission_excluded,"count",["/series/"+(tick-1)+"/admission_excluded"],"selected tick",{tick});
  }
 }else if(id==="matrix"){
  const i=result.analytics?.snapshots?.findIndex(row=>row.step===tick)??-1;
  const saved=result.analytics?.snapshots?.[i];
  if(!saved||!Number.isSafeInteger(saved.n)||!Array.isArray(saved.direct)||!Array.isArray(saved.evidence_counts)||
     saved.direct.length!==saved.n**2||saved.evidence_counts.length!==saved.direct.length)fail("ANALYSIS_SECTION_EMPTY");
  const observed=saved.direct.filter((value,index)=>index%saved.n!==Math.floor(index/saved.n)&&saved.evidence_counts[index]>0&&Number.isFinite(value));
  const base="/analytics/snapshots/"+i;
  add("mean_observed_direct_trust",mean(observed),"fraction",[base+"/direct",base+"/evidence_counts"],"non-diagonal pairs with recorded evidence",{tick});
  add("observed_direct_pairs",observed.length,"count",[base+"/evidence_counts"],"non-diagonal pairs",{tick});
 }else if(id==="states"){
  const rows=result.states?.filter(row=>row.step===tick)??[];
  if(!rows.length)fail("ANALYSIS_SECTION_EMPTY");
  for(const state of new Set(rows.map(row=>row.state))){
   if(!["dormant","isolated","honest","byzantine","sybil"].includes(state))fail("SOURCE_AUDIT_FAILED");
   for(const bad of [false,true]){
    add("agent_count",rows.filter(row=>row.state===state&&row.byzantine===bad).length,"count",["/states"],"agents on the selected tick",{tick,state,byzantine:bad});
   }
  }
 }else{
  const spec=Object.hasOwn(traceDefinitions,id)?traceDefinitions[id]:null;
  if(!spec)fail("BAD_ANALYSIS_SECTION");
  const [path,fields]=spec;
  const rows=path.split("/").slice(1).reduce((object,key)=>object?.[key],result);
  if(!Array.isArray(rows))fail("ANALYSIS_SECTION_EMPTY");
  const selected=interval(rows,start,end);
  for(const [metric,unit] of Object.entries(fields)){
   if(!selected.some(([row])=>Object.hasOwn(row,metric)))continue;
   const measured=selected.map(([row])=>row[metric]).filter(Number.isFinite);
   const sources=[path];
   add(metric+"_mean",mean(measured),unit,sources,"defined values in visible interval");
   add(metric+"_max",measured.length?Math.max(...measured):null,unit,sources,"defined values in visible interval");
  }
 }
 if(!facts.length)fail("ANALYSIS_SECTION_EMPTY");
 return {facts,sectionTitle:definitions[id][0]};
}

export function e1StabilityEvidence(result,section){
 const {runs,summary,comparison,options}=result;
 if(result.object!=="scalar_feedback_driven_by_trust_decision_errors"||
    !Array.isArray(runs)||!runs.length||runs.length!==options?.runs||
    runs.some((run,i)=>run.run!==i)||!Array.isArray(summary)||summary.length!==TRUST_METHOD_IDS.length||
    !Array.isArray(comparison))fail("INCOMPLETE_SOURCE");
 const id=section?.id;
 const seriesKeys={stabilityDecisionCurve:"_decision_rmse",stabilityVCurve:"_V_mean",stabilityDeviation:"e",stabilityChange:"deltaV"};
 const curve=id&&Object.hasOwn(seriesKeys,id);
 if(section&&(!["stabilityAccuracy","stabilityBounds","stabilityEffects"].includes(id)&&!curve||
    Object.keys(section).length!==1))fail("BAD_ANALYSIS_SECTION");
 if(curve){
  const field=seriesKeys[id],facts=[];
  for(const method of TRUST_METHOD_IDS){
   const ensemble=field.startsWith("_");
   const rows=ensemble?result.series:result.trace?.[method]?.points;
   if(!Array.isArray(rows)||rows.length!==result.configuration.n_steps+1)fail("INCOMPLETE_SOURCE");
   const key=ensemble?method+field:field;
   const values=rows.slice(field==="_decision_rmse"||field==="deltaV"?1:0).map(row=>row[key]).filter(Number.isFinite);
   const scope={group:id,method,...(!ensemble?{run:0}:{})};
   const sources=[ensemble?"/series":"/trace/"+method+"/points"];
   for(const [name,value] of [["initial",values[0]??null],["final",values.at(-1)??null],
    ["minimum",values.length?Math.min(...values):null],["maximum",values.length?Math.max(...values):null]]){
    facts.push(fact(scope,key.replace(method+"_","")+"_"+name,value,"native",sources,"defined trajectory values"));
   }
  }
  return {facts,sectionTitle:definitions[id][0]};
 }
 const facts=[];
 const add=(scope,metric,unit,values,declared,sources)=>{
  const observed=values.filter(Number.isFinite),value=mean(observed);
  if(values.some(x=>x!==null&&!Number.isFinite(x))||observed.length!==declared?.n||!close(value,declared.mean))fail("SOURCE_AUDIT_FAILED");
  facts.push(fact({...scope,runs:observed.length},metric,value,unit,sources,"mean of defined run estimates"));
 };
 if(id!=="stabilityEffects"){
  const fields=id?stabilityMetrics[id]:{...stabilityMetrics.stabilityAccuracy,...stabilityMetrics.stabilityBounds};
  for(const method of TRUST_METHOD_IDS){
   const row=summary.find(x=>x.method===method);
   for(const [metric,unit] of Object.entries(fields)){
    add({group:"stability",method},metric,unit,runs.map(run=>run.metrics?.[method]?.[metric]),row?.[metric],
     ["/runs"]);
   }
  }
 }
 if(!id||id==="stabilityEffects"){
  const proposed="proposed_robust", metrics=["decision_rmse","state_rmse","final_abs_error","correct_probability"];
  for(const baseline of TRUST_METHOD_IDS.filter(method=>method!==proposed)){
   for(const metric of metrics){
    const row=comparison.find(x=>x.baseline===baseline&&x.proposed===proposed&&x.metric===metric&&x.paired===true);
    const scope={group:"stability_paired",method:proposed,baseline};
    add(scope,metric+"_gain",metric==="correct_probability"?"fraction_difference":"native_action",
     runs.map(({metrics})=>{
      const a=metrics?.[baseline]?.[metric],b=metrics?.[proposed]?.[metric];
      return Number.isFinite(a)&&Number.isFinite(b)?metric==="correct_probability"?b-a:a-b:null;
     }),row?.benefit,["/runs"]);
   }
  }
 }
 return {facts,sectionTitle:id?definitions[id][0]:null};
}
